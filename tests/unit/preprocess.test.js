/*
 * tests/unit/preprocess.test.js  (run with `npm test`)
 * Unit tests for the data pre-processing rules and small helpers.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  agePhrase, buildDataset, categoryOf, constructDescription, joinNotes, normaliseDistrict,
  normaliseMaxAge, parseDays, regionOf, slugify, toEventDoc, toVenueDoc,
  describeStoredEvent, DESCRIBED_FIELDS,
} from '../../scripts/lib/preprocess.js';
import { distanceKm } from '../../server/lib/geo.js';
import { eventStatus, nextSessionDate, sessionDates } from '../../server/lib/dates.js';
import { buildIcs, toLocalStamp, toUtcStamp } from '../../server/lib/ics.js';
import { recommend } from '../../server/services/recommend.js';
import { controlNumbers, filterVenues } from '../../client/src/lib/venues.js';

test('district names from both datasets map to the 18 official districts', () => {
  assert.equal(normaliseDistrict('CENTRAL AND WESTERN'), 'Central and Western');
  assert.equal(normaliseDistrict('Central & Western'), 'Central and Western');
  assert.equal(normaliseDistrict('TSEUNG KWAN O'), 'Sai Kung');
  assert.equal(normaliseDistrict('Islands District'), 'Islands');
  assert.equal(normaliseDistrict('Atlantis'), null);
  assert.equal(regionOf('Yau Tsim Mong'), 'Kowloon');
  assert.equal(regionOf('Islands'), 'New Territories');
});

test('EN_DAY is split into weekdays and excluded dates', () => {
  const r = parseDays('Mon,Wed,Fri (Exclude 05 Feb 2027,08 Feb 2027)');
  assert.deepEqual(r.days, ['Mon', 'Wed', 'Fri']);
  assert.deepEqual(r.excludedDates, ['2027-02-05', '2027-02-08']);
  assert.deepEqual(parseDays('Sat').days, ['Sat']);
  assert.deepEqual(parseDays('Tue,Thu').excludedDates, []);
});

test('MAX_AGE 199 means "no upper limit"', () => {
  assert.equal(normaliseMaxAge(199), null);
  assert.equal(normaliseMaxAge(99), 99);
  assert.equal(agePhrase(60, null), 'aged 60 or above');
  assert.equal(agePhrase(6, 12), 'aged 6 to 12');
});

test('EN_NOTES (an array) is joined into paragraphs', () => {
  assert.equal(joinNotes(['First  note.', ' Second\nnote ']), 'First note.\n\nSecond note');
  assert.equal(joinNotes(null), '');
});

const sample = {
  ACTIVITY_NO: 'EN260024PHA', EN_PGM_NAME: 'Fitness Assessment for Elderly', EN_ACT_TYPE_NAME: 'Physical Assessment',
  EN_DISTRICT: 'Eastern', PGM_START_DATE: '2026-12-05', PGM_END_DATE: '2026-12-19', EN_DAY: 'Sat',
  PGM_START_TIME: '08:00', PGM_END_TIME: '10:00', EN_VENUE: 'Test Sports Centre', EN_TARGET_GRP: 'Elderly',
  MIN_AGE: 60, MAX_AGE: 199, FEE: 0, QUOTA: 150, PLACES_LEFT: 150, ENROL_METHOD: 'WALKIN', EN_NOTES: null,
  EN_URL: 'https://www.smartplay.lcsd.gov.hk/programme/detail?activityNo=EN260024PHA&&lang=en',
};

test('a description is built only from supported fields when EN_NOTES is empty', () => {
  const text = constructDescription(sample, parseDays(sample.EN_DAY));
  assert.match(text, /^Physical Assessment programme for elderly participants aged 60 or above\./);
  assert.match(text, /every Saturday from 5 Dec 2026 to 19 Dec 2026, 08:00-10:00/);
  assert.match(text, /Free of charge\./);
  assert.match(text, /Walk-in enrolment, 150 places\./);
  const doc = toEventDoc(sample);
  assert.equal(doc.descriptionSource, 'constructed');
  assert.equal(doc.presenter, 'Leisure and Cultural Services Department');
  assert.equal(doc.maxAge, null);
  assert.equal(doc.category, 'fitness');
});

test('activity types are grouped into categories', () => {
  assert.equal(categoryOf('Badminton'), 'ball');
  assert.equal(categoryOf('Tai Chi'), 'mindbody');
  assert.equal(categoryOf('Healthy Elderly Scheme'), 'seniors');
  assert.equal(categoryOf('Some New Dance Style'), 'dance');
});

test('venues are matched by English name and keep GeoJSON coordinates', () => {
  const feature = {
    type: 'Feature',
    geometry: { type: 'Point', coordinates: [114.2625063, 22.3130804] },
    properties: { NameEN: 'Test Sports Centre', DistrictEN: 'TSEUNG KWAN O', AddressEN: '1 Test Road', FacilityTypeEN: 'BADMINTON COURTS,FITNESS ROOMS', OpeningHoursEN: 'N.A.', OBJECTID: 7 },
  };
  const venue = toVenueDoc(feature);
  assert.equal(venue.slug, 'test-sports-centre');
  assert.equal(venue.district, 'Sai Kung');
  assert.equal(venue.latitude, 22.31308);
  assert.equal(venue.openingHours, null);
  assert.deepEqual(venue.facilities, ['Badminton courts', 'Fitness rooms']);
  const acts = [sample, { ...sample, ACTIVITY_NO: 'X2' }, { ...sample, ACTIVITY_NO: 'X3' }, { ...sample, ACTIVITY_NO: 'X4', EN_VENUE: 'Elsewhere' }];
  const { venues, problems, report } = buildDataset(acts, { features: [feature] }, ['Test Sports Centre']);
  assert.deepEqual(problems, []);
  assert.equal(venues[0].events.length, 3);
  assert.equal(report.matchedActivities, 3);
  const bad = buildDataset(acts.slice(0, 2), { features: [feature] }, ['Test Sports Centre', 'Missing Centre']);
  assert.equal(bad.problems.length, 2); // fewer than 3 events, and an unknown venue
  assert.equal(slugify('Tung Chung Man Tung Road Sports Centre'), 'tung-chung-man-tung-road-sports-centre');
});

test('haversine distance CUHK to Hong Kong Velodrome is about 12 km', () => {
  const km = distanceKm(22.4136, 114.2101, 22.313081, 114.262506);
  assert.ok(km > 12 && km < 13, String(km));
});

test('event status and next session respect weekdays and excluded dates', () => {
  const e = { startDate: '2027-01-04', endDate: '2027-01-31', days: ['Mon'], excludedDates: ['2027-01-11'], startTime: '09:00', endTime: '11:00' };
  assert.equal(eventStatus(e, '2026-12-06'), 'upcoming');
  assert.equal(eventStatus(e, '2027-01-10'), 'ongoing');
  assert.equal(eventStatus(e, '2027-02-01'), 'ended');
  assert.equal(nextSessionDate(e, '2027-01-05'), '2027-01-18'); // 11 Jan is excluded
  assert.deepEqual(sessionDates(e), ['2027-01-04', '2027-01-18', '2027-01-25']);
});

/**
 * A small, independent reading of the exported file: unfold the lines, then
 * expand DTSTART + RRULE (WEEKLY/BYDAY or DAILY, UNTIL in UTC) minus EXDATE the
 * way a calendar app does, and return "YYYY-MM-DD DAY HH:MM" in Hong Kong time.
 */
function expandIcs(ics) {
  const lines = ics.replace(/\r\n /g, '').split('\r\n');
  const value = (prefix) => (lines.find((l) => l.startsWith(prefix)) || '').slice(prefix.length);
  const start = value('DTSTART;TZID=Asia/Hong_Kong:');
  const rule = Object.fromEntries(value('RRULE:').split(';').filter(Boolean).map((p) => p.split('=')));
  const skipped = new Set(lines.filter((l) => l.startsWith('EXDATE;TZID=Asia/Hong_Kong:')).map((l) => l.split(':')[1]));
  const iso = (x) => `${x.slice(0, 4)}-${x.slice(4, 6)}-${x.slice(6, 8)}`;
  const time = `${start.slice(9, 11)}:${start.slice(11, 13)}`;
  const u = rule.UNTIL || start;
  const until = rule.UNTIL
    ? new Date(Date.UTC(+u.slice(0, 4), +u.slice(4, 6) - 1, +u.slice(6, 8), +u.slice(9, 11), +u.slice(11, 13), +u.slice(13, 15)))
    : new Date(`${iso(start)}T${time}:00+08:00`);
  const codes = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
  const byDay = rule.BYDAY ? rule.BYDAY.split(',') : null;
  const out = [];
  for (let t = new Date(`${iso(start)}T${time}:00+08:00`); t <= until; t = new Date(t.getTime() + 86400000)) {
    const hk = new Date(t.getTime() + 8 * 3600000); // read Hong Kong fields with the UTC getters
    const day = hk.toISOString().slice(0, 10);
    const code = codes[hk.getUTCDay()];
    if (byDay && !byDay.includes(code)) continue;
    if (skipped.has(`${day.replace(/-/g, '')}T${start.slice(9)}`)) continue;
    out.push(`${day} ${code} ${time}`);
  }
  return out;
}

const venueStub = { name: 'Sheung Wan Sports Centre', latitude: 22.286, longitude: 114.149 };

test('calendar export: daytime class keeps Hong Kong times, weekly rule and exclusions', () => {
  assert.equal(toUtcStamp('2027-01-04', '09:00'), '20270104T010000Z');
  assert.equal(toLocalStamp('2027-01-04', '09:00'), '20270104T090000');
  const event = { title: 'Yoga; basics', activityType: 'Yoga', presenter: 'LCSD', startDate: '2027-01-04', endDate: '2027-01-31', days: ['Mon'], excludedDates: ['2027-01-11'], startTime: '09:00', endTime: '11:00', venue: venueStub };
  const ics = buildIcs([{ _id: 'b1', event }]);
  assert.match(ics, /BEGIN:VTIMEZONE\r\nTZID:Asia\/Hong_Kong/);
  assert.match(ics, /DTSTART;TZID=Asia\/Hong_Kong:20270104T090000/);
  assert.match(ics, /RRULE:FREQ=WEEKLY;WKST=MO;BYDAY=MO;UNTIL=20270131T155900Z/);
  assert.match(ics, /EXDATE;TZID=Asia\/Hong_Kong:20270111T090000/);
  assert.match(ics, /SUMMARY:Yoga\\; basics/); // ";" is escaped in text values
  assert.deepEqual(expandIcs(ics), ['2027-01-04 MO 09:00', '2027-01-18 MO 09:00', '2027-01-25 MO 09:00']);
  assert.deepEqual(expandIcs(ics).map((x) => x.slice(0, 10)), sessionDates(event));
});

test('calendar export: a 07:00 class (UTC is the day before) keeps its Hong Kong weekdays', () => {
  // Same schedule as CW261324FMG at Sheung Wan: Mon, Wed, Fri 07:00-08:00, no class on 5 and 8 Feb 2027.
  const event = { title: 'Fitness (Multi-gym) Training Course', activityType: 'Fitness', presenter: 'LCSD', startDate: '2027-01-22', endDate: '2027-02-22', days: ['Mon', 'Wed', 'Fri'], excludedDates: ['2027-02-05', '2027-02-08'], startTime: '07:00', endTime: '08:00', venue: venueStub };
  const ics = buildIcs([{ _id: 'b2', event }]);
  assert.match(ics, /DTSTART;TZID=Asia\/Hong_Kong:20270122T070000/);
  assert.match(ics, /DTEND;TZID=Asia\/Hong_Kong:20270122T080000/);
  assert.match(ics, /BYDAY=MO,WE,FR;UNTIL=20270222T155900Z/);
  assert.doesNotMatch(ics, /DTSTART:2027/); // no UTC start that would shift the weekday
  const sessions = expandIcs(ics);
  assert.deepEqual(sessions.slice(0, 3), ['2027-01-22 FR 07:00', '2027-01-25 MO 07:00', '2027-01-27 WE 07:00']);
  assert.ok(!sessions.some((x) => x.startsWith('2027-02-05') || x.startsWith('2027-02-08')));
  assert.deepEqual(sessions.map((x) => x.slice(0, 10)), sessionDates(event));
});

test('calendar export folds long lines at 75 octets without splitting characters', () => {
  const event = { title: '親子羽毛球訓練班'.repeat(6), activityType: 'Badminton', presenter: 'LCSD', startDate: '2027-01-02', endDate: '2027-01-02', days: [], excludedDates: [], startTime: '10:00', endTime: '12:00', venue: venueStub };
  const ics = buildIcs([{ _id: 'b3', event }]);
  for (const line of ics.split('\r\n')) assert.ok(Buffer.byteLength(line) <= 75, line);
  assert.match(ics.replace(/\r\n /g, ''), new RegExp(`SUMMARY:${event.title}`));
});

test('a constructed description can be rebuilt from the stored fields', () => {
  const stored = { activityType: 'Body-Mind Stretch', targetGroup: 'General', minAge: 15, maxAge: null, startDate: '2026-12-11', endDate: '2027-01-25', startTime: '21:00', endTime: '22:00', days: ['Mon', 'Fri'], excludedDates: ['2026-12-25', '2027-01-01'], fee: 85, enrolMethod: 'BALLOT', quota: 24 };
  assert.equal(describeStoredEvent(stored), 'Body-Mind Stretch programme for the general public aged 15 or above. Meets every Monday and Friday from 11 Dec 2026 to 25 Jan 2027, 21:00-22:00 (except 25 Dec 2026, 1 Jan 2027). Fee: HK$85. Enrolment by ballot, 24 places.');
  assert.match(describeStoredEvent({ ...stored, fee: 100 }), /Fee: HK\$100\./);
  assert.ok(DESCRIBED_FIELDS.includes('fee') && DESCRIBED_FIELDS.includes('excludedDates'));
});

test('recommendations apply hard filters and explain matches', () => {
  const venue = { latitude: 22.31, longitude: 114.26 };
  const base = { startDate: '2026-12-01', endDate: '2027-02-01', startTime: '19:00', endTime: '21:00', days: ['Sat'], minAge: 15, maxAge: null, fee: 50, placesLeft: 3, likeCount: 0, targetGroup: 'General', venue };
  const events = [
    { ...base, _id: 'a', category: 'dance' },
    { ...base, _id: 'b', category: 'ball', fee: 150 },
    { ...base, _id: 'c', category: 'dance', minAge: 60 },
  ];
  const out = recommend(events, { interests: ['dance'], days: ['Sat'], times: ['evening'], budget: 'under100', age: 21 }, { today: '2026-12-06' });
  assert.equal(out.length, 1);
  assert.equal(out[0].event._id, 'a');
  assert.deepEqual(out[0].reasons.map((r) => r.key).slice(0, 3), ['interest', 'days', 'time']);
});

test('venue keyword filter matches localized district/category text and control numbers sort by distance', () => {
  const base = { q: '', districts: [], maxKm: null, category: '' };
  const venues = [
    { id: 'v2', name: 'Che Kung Temple Sports Centre', district: 'Sha Tin', region: 'New Territories', address: '10 Sha Tin Tau Road', activityTypes: ['Badminton'], categories: ['ball'], distanceKm: 5.2 },
    { id: 'v1', name: 'Tai Po Hui Sports Centre', district: 'Tai Po', region: 'New Territories', address: '1 Heung Sze Wui Street', activityTypes: ['Yoga'], categories: ['mindbody'], distanceKm: 5.2 },
    { id: 'v3', name: 'Kwun Chung Sports Centre', district: 'Yau Tsim Mong', region: 'Kowloon', address: '17 Bowring Street', activityTypes: ['Dance'], categories: ['dance'], distanceKm: 1.8 },
  ];
  const zhExtra = (v) => (v.district === 'Sha Tin' ? '沙田 新界 球類運動' : '其他');
  assert.deepEqual(filterVenues(venues, { ...base, q: '沙田' }, zhExtra).map((v) => v.id), ['v2']);
  assert.deepEqual(filterVenues(venues, { ...base, q: '沙田 badminton' }, zhExtra).map((v) => v.id), ['v2']);
  assert.deepEqual(filterVenues(venues, { ...base, q: '游泳' }, zhExtra), []);
  const nums = controlNumbers(venues);
  assert.equal(nums.get('v3'), 1);
  assert.equal(nums.get('v2'), 2); // tie at 5.2 km broken alphabetically: Che Kung < Tai Po
  assert.equal(nums.get('v1'), 3);
});
