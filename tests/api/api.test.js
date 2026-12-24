/*
 * tests/api/api.test.js  (run with `npm test`; needs the local MongoDB)
 * Integration tests: the real Express app on a random port, a separate test
 * database, real HTTP requests. Covers authentication, authorisation, the
 * user and admin actions, and the security rules.
 */
import { after, before, describe, it as test } from 'node:test';
import assert from 'node:assert/strict';

process.env.MONGODB_URI = process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/courtline_test';

const mongoose = (await import('mongoose')).default;
const { connectDb } = await import('../../server/db.js');
const { importDataset } = await import('../../server/services/importer.js');
const { createApp } = await import('../../server/app.js');

let server;
let base;

/** Minimal cookie-aware client. */
function client() {
  let cookie = '';
  const call = async (method, path, body, { header = true } = {}) => {
    const headers = { Accept: 'application/json' };
    if (header) headers['X-Requested-With'] = 'Courtline';
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (cookie) headers.Cookie = cookie;
    const res = await fetch(`${base}/api${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null, headers: res.headers };
  };
  return {
    get: (p) => call('GET', p),
    post: (p, b, o) => call('POST', p, b ?? {}, o),
    put: (p, b) => call('PUT', p, b ?? {}),
    del: (p) => call('DELETE', p),
    login: (username, password, mode = 'user') => call('POST', '/auth/login', { username, password, mode }),
    getText: async (p) => {
      const res = await fetch(`${base}/api${p}`, { headers: { 'X-Requested-With': 'Courtline', Cookie: cookie } });
      return { status: res.status, text: await res.text() };
    },
  };
}

// Hooks inside a suite run right after its tests (a top-level after() would
// wait for the event loop to empty, which never happens while the server runs).
describe('Courtline API', () => {
  before(async () => {
    await connectDb();
    await importDataset({ fresh: true, log: () => {} });
    const app = createApp({ sessionSecret: 'test-secret-only-for-tests' });
    await new Promise((resolve) => { server = app.listen(0, resolve); });
    base = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    server.closeAllConnections(); // fetch keeps sockets alive; close them so the server can stop
    await new Promise((resolve) => server.close(resolve));
    await mongoose.connection.db.dropDatabase();
    await mongoose.disconnect();
  });

  test('authentication: wrong password, CSRF header, injection, success', async () => {
    const c = client();
    assert.equal((await c.get('/venues')).status, 401);
    assert.equal((await c.login('user1', 'nope')).status, 401);
    assert.equal((await c.post('/auth/login', { username: 'user1', password: 'demo-user' }, { header: false })).status, 403);
    const inj = await c.post('/auth/login', { username: { $ne: null }, password: { $ne: null } });
    assert.equal(inj.status, 400);
    assert.equal((await c.login('user1', 'demo-user', 'admin')).status, 403);
    const ok = await c.login('USER1', 'demo-user');
    assert.equal(ok.status, 200);
    assert.equal(ok.body.user.username, 'user1');
    assert.equal(ok.body.user.passwordHash, undefined);
    const me = await c.get('/auth/me');
    assert.equal(me.body.user.role, 'user');
  });

  test('security headers: CSP, no X-Powered-By, httpOnly SameSite cookie', async () => {
    const res = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'Courtline' },
      body: JSON.stringify({ username: 'user2', password: 'demo-user' }),
    });
    const cookie = res.headers.get('set-cookie');
    assert.match(cookie, /HttpOnly/i);
    assert.match(cookie, /SameSite=Lax/i);
    assert.match(res.headers.get('content-security-policy'), /script-src 'self'/);
    assert.equal(res.headers.get('x-powered-by'), null);
    assert.equal(res.headers.get('referrer-policy'), 'strict-origin-when-cross-origin'); // map tiles need our origin as Referer
  });

  test('venues with counts, one venue with events, comments', async () => {
    const c = client();
    await c.login('user1', 'demo-user');
    const list = await c.get('/venues');
    assert.equal(list.body.venues.length, 10);
    for (const v of list.body.venues) {
      assert.ok(v.name && v.district && Number.isFinite(v.latitude) && Number.isFinite(v.longitude));
      assert.ok(v.eventCount >= 3);
    }
    const one = await c.get('/venues/hong-kong-velodrome');
    assert.equal(one.status, 200);
    assert.equal(one.body.events.length, one.body.venue.eventCount);
    const ev = one.body.events[0];
    for (const field of ['title', 'venue', 'startDate', 'endDate', 'startTime', 'endTime', 'description', 'presenter']) {
      assert.ok(ev[field], `event.${field}`);
    }
    assert.equal((await c.get('/venues/no-such-place')).status, 404);

    const posted = await c.post('/venues/hong-kong-velodrome/comments', { body: '  Great track <script>x</script>  ' });
    assert.equal(posted.status, 201);
    assert.equal(posted.body.comment.body, 'Great track <script>x</script>');
    assert.equal((await c.post('/venues/hong-kong-velodrome/comments', { body: '   ' })).status, 400);
    assert.equal((await c.post('/venues/hong-kong-velodrome/comments', { body: 'x'.repeat(501) })).status, 400);

    const other = client();
    await other.login('user2', 'demo-user');
    const seen = await other.get('/venues/hong-kong-velodrome/comments');
    assert.equal(seen.body.comments[0].author.username, 'user1');
    assert.equal((await other.del(`/comments/${posted.body.comment.id}`)).status, 403);
    assert.equal((await c.del(`/comments/${posted.body.comment.id}`)).status, 204);
  });

  test('favourites', async () => {
    const c = client();
    await c.login('user2', 'demo-user');
    const venues = (await c.get('/venues')).body.venues;
    const id = venues[3].id;
    assert.deepEqual((await c.put(`/me/favourites/${id}`)).body.favourites, [id]);
    assert.deepEqual((await c.put(`/me/favourites/${id}`)).body.favourites, [id]); // idempotent
    const favs = await c.get('/me/favourites');
    assert.equal(favs.body.venues[0].id, id);
    assert.deepEqual((await c.del(`/me/favourites/${id}`)).body.favourites, []);
  });

  test('likes are one per user and counted atomically', async () => {
    const a = client();
    const b = client();
    await a.login('user1', 'demo-user');
    await b.login('user2', 'demo-user');
    const events = (await a.get('/venues/tai-po-hui-sports-centre')).body.events;
    const ev = events.find((x) => x.placesLeft > 0 && x.status !== 'ended');
    assert.ok(ev, 'expected an active bookable event at Tai Po Hui');
    await a.post(`/events/${ev.id}/like`);
    await a.post(`/events/${ev.id}/like`);
    const r = await b.post(`/events/${ev.id}/like`);
    assert.equal(r.body.likeCount, 2);
    assert.equal((await a.post(`/events/${ev.id}/booking`)).status, 201);
    const trendingA = (await a.get('/events/trending')).body.items.find((x) => x.id === ev.id);
    const trendingB = (await b.get('/events/trending')).body.items.find((x) => x.id === ev.id);
    assert.equal(trendingA.booked, true);
    assert.equal(trendingB.booked, false);
    assert.equal((await a.del(`/events/${ev.id}/booking`)).status, 200);
    assert.equal((await a.del(`/events/${ev.id}/like`)).body.likeCount, 1);
  });

  test('bookings never exceed the places left, even under concurrent requests', async () => {
    const admin = client();
    await admin.login('admin', 'demo-admin', 'admin');
    const venue = (await admin.get('/admin/venues')).body.venues[0];
    const created = await admin.post('/admin/events', {
      title: 'Concurrency test session', venue: venue.id, activityType: 'Badminton', startDate: '2030-01-05', endDate: '2030-01-26',
      startTime: '19:00', endTime: '21:00', days: ['Sat'], description: 'Three places only.', presenter: 'LCSD', quota: 3, placesLeft: 3, fee: 0,
    });
    assert.equal(created.status, 201);
    const eventId = created.body.event.id;
    const users = [];
    for (let i = 0; i < 8; i += 1) {
      const name = `racer${i}`;
      assert.equal((await admin.post('/admin/users', { username: name, password: 'racer-pass' })).status, 201);
      const c = client();
      await c.login(name, 'racer-pass');
      users.push(c);
    }
    const results = await Promise.all(users.map((c) => c.post(`/events/${eventId}/booking`)));
    assert.equal(results.filter((r) => r.status === 201).length, 3);
    assert.equal(results.filter((r) => r.status === 409).length, 5);
    const after = await users[0].get(`/events/${eventId}`);
    assert.equal(after.body.event.placesLeft, 0);
    const winner = users[results.findIndex((r) => r.status === 201)];
    assert.equal((await winner.post(`/events/${eventId}/booking`)).body.error.code, 'already_booked');
    const ics = await fetch(`${base}/api/me/bookings.ics`, { headers: {} });
    assert.equal(ics.status, 401);
    assert.equal((await winner.del(`/events/${eventId}/booking`)).body.placesLeft, 1);
  });

  test('admin: event CRUD with validation, and last-updated time', async () => {
    const admin = client();
    await admin.login('admin', 'demo-admin', 'admin');
    const user = client();
    await user.login('user1', 'demo-user');
    assert.equal((await user.get('/admin/events')).status, 403);

    const before = (await admin.get('/meta')).body.lastUpdated;
    const venue = (await admin.get('/admin/venues')).body.venues[1];
    const bad = await admin.post('/admin/events', { title: 'X', venue: venue.id, startDate: '2027-02-01', endDate: '2027-01-01', startTime: '21:00', endTime: '19:00', description: 'd' });
    assert.equal(bad.status, 400);
    assert.ok(bad.body.error.details.some((d) => d.field === 'endDate'));
    const unknown = await admin.post('/admin/events', { title: 'Hello', venue: venue.id, startDate: '2027-01-01', endDate: '2027-01-02', startTime: '09:00', endTime: '10:00', description: 'd', isAdmin: true });
    assert.equal(unknown.status, 400); // strict schema rejects unknown fields

    const body = { title: 'Admin test event', venue: venue.id, activityType: 'Yoga', startDate: '2027-01-02', endDate: '2027-01-30', startTime: '09:00', endTime: '10:30', days: ['Sat'], description: 'Created in a test.', presenter: 'LCSD' };
    const created = await admin.post('/admin/events', body);
    assert.equal(created.status, 201);
    assert.equal(created.body.event.category, 'mindbody');
    const after = (await admin.get('/meta')).body;
    assert.ok(new Date(after.lastUpdated) > new Date(before));
    assert.equal(after.lastModifiedBy, 'admin');

    const id = created.body.event.id;
    const updated = await admin.put(`/admin/events/${id}`, { ...body, title: 'Admin test event (moved)' });
    assert.equal(updated.body.event.title, 'Admin test event (moved)');
    const seen = (await user.get(`/events/${id}`)).body.event;
    assert.equal(seen.title, 'Admin test event (moved)');
    assert.equal((await admin.del(`/admin/events/${id}`)).status, 204);
    assert.equal((await user.get(`/events/${id}`)).status, 404);
  });

  test('admin: changing only the title keeps every other field, including no-class dates', async () => {
    const admin = client();
    await admin.login('admin', 'demo-admin', 'admin');
    const user = client();
    await user.login('user1', 'demo-user');
    const id = (await admin.get('/admin/events?q=CW260925TCS')).body.items[0].id;
    const before = (await admin.get(`/admin/events/${id}`)).body.event;
    const noClass = ['2026-12-25', '2027-01-01', '2027-02-05', '2027-03-26'];
    assert.deepEqual(before.excludedDates, noClass);

    // The editor sends only the fields that changed: here, just the title.
    const res = await admin.put(`/admin/events/${id}`, { title: `${before.title} (edited)` });
    assert.equal(res.status, 200);
    const after = (await admin.get(`/admin/events/${id}`)).body.event;
    const rest = ({ title, updatedAt, ...others }) => others;
    assert.equal(after.title, `${before.title} (edited)`);
    assert.deepEqual(rest(after), rest(before));
    // The request the old editor sent (every field except excludedDates) must not wipe them either.
    const oldEditorBody = {
      title: after.title, venue: after.venue.id, activityType: after.activityType, description: after.description,
      presenter: after.presenter, startDate: after.startDate, endDate: after.endDate, startTime: after.startTime,
      endTime: after.endTime, days: after.days, targetGroup: after.targetGroup, minAge: after.minAge, maxAge: after.maxAge,
      fee: after.fee, quota: after.quota, placesLeft: after.placesLeft, enrolMethod: after.enrolMethod, url: after.url,
    };
    assert.equal((await admin.put(`/admin/events/${id}`, oldEditorBody)).status, 200);
    assert.deepEqual((await admin.get(`/admin/events/${id}`)).body.event.excludedDates, noClass);

    // Users still see the four dates, and the calendar export still skips them.
    assert.deepEqual((await user.get(`/events/${id}`)).body.event.excludedDates, noClass);
    assert.equal((await admin.put(`/admin/events/${id}`, { placesLeft: 5 })).status, 200); // the class is full; open places so it can be booked
    assert.equal((await user.post(`/events/${id}/booking`)).status, 201);
    const ics = (await user.getText('/me/bookings.ics')).text;
    for (const d of noClass) assert.match(ics, new RegExp(`EXDATE;TZID=Asia/Hong_Kong:${d.replace(/-/g, '')}T090000`));

    // A field that is left out is kept; an empty list clears the dates on purpose.
    assert.equal((await admin.put(`/admin/events/${id}`, {})).status, 400);
    const outside = await admin.put(`/admin/events/${id}`, { excludedDates: ['2030-01-01'] });
    assert.equal(outside.status, 400);
    assert.ok(outside.body.error.details.some((d) => d.field === 'excludedDates'));
    const cleared = await admin.put(`/admin/events/${id}`, { excludedDates: [] });
    assert.equal(cleared.status, 200);
    assert.deepEqual(cleared.body.event.excludedDates, []);
    assert.equal(cleared.body.event.title, `${before.title} (edited)`);
  });

  test('admin: a description built from the fields follows fee and no-class date changes', async () => {
    const admin = client();
    await admin.login('admin', 'demo-admin', 'admin');
    const id = (await admin.get('/admin/events?q=CW261204BMS')).body.items[0].id;
    const before = (await admin.get(`/admin/events/${id}`)).body.event;
    assert.equal(before.descriptionSource, 'constructed');
    assert.match(before.description, /Fee: HK\$85\./);

    const fee = (await admin.put(`/admin/events/${id}`, { fee: 100 })).body.event;
    assert.equal(fee.fee, 100);
    assert.match(fee.description, /Fee: HK\$100\./);
    assert.doesNotMatch(fee.description, /HK\$85/);
    assert.equal(fee.descriptionSource, 'constructed');

    const days = (await admin.put(`/admin/events/${id}`, { excludedDates: ['2026-12-25'] })).body.event;
    assert.match(days.description, /\(except 25 Dec 2026\)\./);
    assert.doesNotMatch(days.description, /1 Jan 2027/);
    assert.match(days.description, /Fee: HK\$100\./);
    const renamed = (await admin.put(`/admin/events/${id}`, { title: 'Body-Mind Stretch (renamed)' })).body.event;
    assert.equal(renamed.description, days.description); // a title change leaves the text alone

    // An admin's own text, and the feed's notes, are never rewritten.
    assert.equal((await admin.put(`/admin/events/${id}`, { description: 'Written by the admin.' })).body.event.descriptionSource, 'admin');
    assert.equal((await admin.put(`/admin/events/${id}`, { fee: 90 })).body.event.description, 'Written by the admin.');
    const fromNotes = (await admin.get('/admin/events')).body.items.find((e) => e.descriptionSource === 'notes');
    const notesAfter = (await admin.put(`/admin/events/${fromNotes.id}`, { fee: fromNotes.fee + 1 })).body.event;
    assert.equal(notesAfter.description, fromNotes.description);
  });

  test('recommendations show the user\'s own bookings and the shared places left', async () => {
    const a = client();
    await a.login('user1', 'demo-user');
    const b = client();
    await b.login('user2', 'demo-user');
    const prefs = { interests: [], budget: 'any', days: [], times: [], audience: 'any' };
    const pick = (await a.post('/recommendations', prefs)).body.results.find((r) => r.event.placesLeft > 1 && !r.event.booked).event;
    assert.equal((await a.post(`/events/${pick.id}/booking`)).status, 201);
    const forA = (await a.post('/recommendations', prefs)).body.results.find((r) => r.event.id === pick.id);
    assert.ok(forA, 'the booked programme is still recommended');
    assert.equal(forA.event.booked, true);
    assert.equal(forA.event.placesLeft, pick.placesLeft - 1);
    const forB = (await b.post('/recommendations', prefs)).body.results.find((r) => r.event.id === pick.id);
    assert.equal(forB.event.booked, false);
    assert.equal(forB.event.placesLeft, pick.placesLeft - 1);
    assert.equal((await a.del(`/events/${pick.id}/booking`)).status, 200);
    const restored = (await b.post('/recommendations', prefs)).body.results.find((r) => r.event.id === pick.id);
    assert.equal(restored.event.placesLeft, pick.placesLeft);
  });

  test('admin: user CRUD, deleted users lose their session', async () => {
    const admin = client();
    await admin.login('admin', 'demo-admin', 'admin');
    assert.equal((await admin.post('/admin/users', { username: 'no', password: 'whatever1' })).status, 400);
    assert.equal((await admin.post('/admin/users', { username: 'user1', password: 'whatever1' })).status, 409);
    const created = await admin.post('/admin/users', { username: 'temp_user', password: 'temp-pass' });
    assert.equal(created.status, 201);
    const id = created.body.user.id;
    const temp = client();
    assert.equal((await temp.login('temp_user', 'temp-pass')).status, 200);
    assert.equal((await admin.put(`/admin/users/${id}`, { username: 'temp_user2', password: 'other-pass' })).status, 200);
    assert.equal((await client().login('temp_user2', 'other-pass')).status, 200);
    assert.equal((await admin.del(`/admin/users/${id}`)).status, 204);
    assert.equal((await temp.get('/venues')).status, 401);
    const self = (await admin.get('/auth/me')).body.user.id;
    assert.equal((await admin.del(`/admin/users/${self}`)).status, 409);
  });

  test('admin: deleting a venue cascades to its events, comments and favourites', async () => {
    const admin = client();
    await admin.login('admin', 'demo-admin', 'admin');
    const created = await admin.post('/admin/venues', { name: 'Test Arena', district: 'Sha Tin', latitude: 22.38, longitude: 114.19 });
    assert.equal(created.status, 201);
    const v = created.body.venue;
    assert.equal(v.region, 'New Territories');
    assert.equal((await admin.post('/admin/venues', { name: 'Off Map', district: 'Sha Tin', latitude: 40, longitude: 114.19 })).status, 400);
    await admin.post('/admin/events', { title: 'Arena event', venue: v.id, startDate: '2027-01-02', endDate: '2027-01-30', startTime: '09:00', endTime: '10:00', description: 'x', presenter: 'LCSD' });
    const u = client();
    await u.login('user2', 'demo-user');
    await u.put(`/me/favourites/${v.id}`);
    await u.post(`/venues/${v.slug}/comments`, { body: 'hello' });
    assert.equal((await u.get('/venues')).body.venues.length, 11);
    assert.equal((await admin.del(`/admin/venues/${v.id}`)).status, 204);
    assert.equal((await u.get('/venues')).body.venues.length, 10);
    assert.equal((await u.get('/me/favourites')).body.venues.length, 0);
    assert.equal((await u.get(`/venues/${v.slug}`)).status, 404);
  });
});
