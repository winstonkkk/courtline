/*
 * server/routes/admin.js
 * Admin actions: CRUD on events, locations and users, plus dashboard
 * statistics. Every route is protected by requireAdmin on the server, so
 * hiding admin links in the browser is never the only line of defence.
 * Any change to venue or event data updates the "last updated" time and is
 * pushed live to every signed-in browser.
 */
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { z } from 'zod';
import { Booking, Comment, Event, User, Venue, USERNAME_PATTERN, HK_BOUNDS } from '../models/index.js';
import { asyncRoute, httpError } from '../lib/errors.js';
import { requireAdmin } from '../middleware/auth.js';
import { assertObjectId, objectId, validate } from '../middleware/validate.js';
import { commentOut, eventOut, venueOut } from '../lib/serialize.js';
import { escapeRegExp } from '../lib/text.js';
import { todayHK } from '../lib/dates.js';
import {
  CATEGORIES, DAY_ORDER, DESCRIBED_FIELDS, DISTRICTS, PRESENTER, categoryOf, describeStoredEvent, slugify,
} from '../../scripts/lib/preprocess.js';
import { touchDataset } from '../services/importer.js';
import { broadcast, disconnectUser } from '../services/live.js';
import { datasetMeta } from './meta.js';
import { venueStats } from './venues.js';

const router = Router();
router.use(requireAdmin);

async function dataChanged(req, entity, action, label) {
  const meta = await touchDataset(req.user.username, `${action} ${entity}: ${label}`);
  broadcast('data:changed', {
    entity,
    action,
    label,
    by: req.user.username,
    lastUpdated: meta.lastModifiedAt,
  });
}

// ----- Dashboard ---------------------------------------------------------

router.get('/stats', asyncRoute(async (req, res) => {
  const today = todayHK();
  const [venues, stats, users, admins, comments, bookings, likeAgg, categories, topLiked, recent, meta] = await Promise.all([
    Venue.find().sort({ name: 1 }).lean(),
    venueStats(),
    User.countDocuments({ role: 'user' }),
    User.countDocuments({ role: 'admin' }),
    Comment.countDocuments(),
    Booking.countDocuments(),
    Event.aggregate([{ $group: { _id: null, likes: { $sum: '$likeCount' } } }]),
    Event.aggregate([
      { $group: { _id: '$category', count: { $sum: 1 }, active: { $sum: { $cond: [{ $gte: ['$endDate', today] }, 1, 0] } } } },
      { $sort: { count: -1 } },
    ]),
    Event.find({ likeCount: { $gt: 0 } }).sort({ likeCount: -1 }).limit(5).populate('venue', 'slug name district region').lean(),
    Comment.find().sort({ createdAt: -1 }).limit(6).populate('user', 'username role').populate('venue', 'slug name').lean(),
    datasetMeta(),
  ]);
  res.json({
    counts: {
      venues: venues.length,
      events: meta.counts.events,
      users,
      admins,
      comments,
      bookings,
      likes: likeAgg[0] ? likeAgg[0].likes : 0,
    },
    perVenue: venues.map((v) => {
      const s = stats.get(String(v._id)) || {};
      return {
        id: String(v._id), slug: v.slug, name: v.name, district: v.district, region: v.region,
        events: s.eventCount || 0, active: s.activeCount || 0, comments: s.commentCount || 0,
      };
    }),
    categories: categories.map((c) => ({ category: c._id, count: c.count, active: c.active })),
    topLiked: topLiked.map((e) => eventOut(e, { today })),
    recentComments: recent.map((c) => ({ ...commentOut(c), venue: c.venue ? { slug: c.venue.slug, name: c.venue.name } : null })),
    meta,
  });
}));

// ----- Events --------------------------------------------------------------

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the date format YYYY-MM-DD.');
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use the 24-hour time format HH:MM.');
const optionalUrl = z.union([z.literal(''), z.null(), z.string().trim().url('Enter a full web address starting with https://').max(400)])
  .transform((v) => v || null);

// One definition of every editable field. Creating an event fills in the
// defaults below; updating only touches the fields that were sent, so a field
// that is left out keeps its stored value (for example "excludedDates"), while
// an explicit value such as excludedDates: [] really clears it.
const eventFields = {
  title: z.string().trim().min(3, 'Title must be at least 3 characters.').max(160),
  venue: objectId,
  activityType: z.string().trim().max(120),
  startDate: isoDate,
  endDate: isoDate,
  startTime: hhmm,
  endTime: hhmm,
  days: z.array(z.enum(DAY_ORDER)).max(7),
  excludedDates: z.array(isoDate).max(60).transform((list) => [...new Set(list)].sort()),
  description: z.string().trim().min(1, 'Add a description.').max(4000),
  presenter: z.string().trim().min(1, 'Add the presenter.').max(160),
  targetGroup: z.string().trim().max(200),
  minAge: z.number().int().min(0).max(120),
  maxAge: z.number().int().min(0).max(120).nullable(),
  fee: z.number().min(0).max(100000),
  quota: z.number().int().min(0).max(100000),
  placesLeft: z.number().int().min(0).max(100000),
  enrolMethod: z.enum(['BALLOT', 'FCFS', 'WALKIN']).nullable(),
  url: optionalUrl,
};
const EVENT_FIELD_KEYS = Object.keys(eventFields);
const EVENT_DEFAULTS = {
  activityType: '', days: [], excludedDates: [], presenter: PRESENTER, targetGroup: 'General',
  minAge: 0, maxAge: null, fee: 0, quota: 0, placesLeft: 0, enrolMethod: null, url: null,
};

/** Rules that compare fields; used on a new event and on stored data + changes. */
function eventIssues(v) {
  const issues = [];
  const add = (field, message) => issues.push({ field, message });
  if (v.endDate < v.startDate) add('endDate', 'End date must be on or after the start date.');
  if (v.endTime <= v.startTime) add('endTime', 'End time must be later than the start time.');
  if (v.maxAge !== null && v.maxAge !== undefined && v.maxAge < v.minAge) add('maxAge', 'Maximum age must not be below the minimum age.');
  if (v.placesLeft > v.quota) add('placesLeft', 'Places left cannot exceed the quota.');
  if ((v.excludedDates || []).some((d) => d < v.startDate || d > v.endDate)) {
    add('excludedDates', 'No-class dates must fall between the start and end dates.');
  }
  return issues;
}

const eventCreateBody = z.object(Object.fromEntries(EVENT_FIELD_KEYS.map((k) => [
  k, k in EVENT_DEFAULTS ? eventFields[k].default(EVENT_DEFAULTS[k]) : eventFields[k],
]))).strict().superRefine((v, ctx) => {
  eventIssues(v).forEach((i) => ctx.addIssue({ code: 'custom', path: [i.field], message: i.message }));
});

const eventUpdateBody = z.object(eventFields).partial().strict()
  .refine((v) => Object.keys(v).length > 0, 'Change at least one field.');

const eventListQuery = z.object({
  q: z.string().trim().max(80).optional(),
  venue: z.string().trim().max(40).optional(),
  category: z.enum(CATEGORIES).optional(),
  sort: z.enum(['startDate', '-startDate', 'title', '-title', 'likeCount', '-likeCount', 'updatedAt', '-updatedAt']).default('-updatedAt'),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(5).max(100).default(20),
});

router.get('/events', validate(eventListQuery, 'query'), asyncRoute(async (req, res) => {
  const { q, venue, category, sort, page, limit } = req.validQuery;
  const filter = {};
  if (q) {
    const rx = new RegExp(escapeRegExp(q), 'i');
    filter.$or = [{ title: rx }, { activityNo: rx }, { activityType: rx }];
  }
  if (venue && mongoose.isValidObjectId(venue)) filter.venue = venue;
  if (category) filter.category = category;
  const field = sort.replace('-', '');
  const dir = sort.startsWith('-') ? -1 : 1;
  const [total, items] = await Promise.all([
    Event.countDocuments(filter),
    Event.find(filter).sort({ [field]: dir, _id: 1 }).skip((page - 1) * limit).limit(limit)
      .populate('venue', 'slug name district region latitude longitude address').lean(),
  ]);
  const today = todayHK();
  res.json({ items: items.map((e) => eventOut(e, { today })), total, page, pages: Math.max(1, Math.ceil(total / limit)) });
}));

router.get('/events/:id', asyncRoute(async (req, res) => {
  assertObjectId(req.params.id, 'event');
  const e = await Event.findById(req.params.id).populate('venue', 'slug name district region latitude longitude address').lean();
  if (!e) throw httpError(404, 'event_not_found', 'That event does not exist.');
  res.json({ event: eventOut(e) });
}));

async function requireVenue(id) {
  const venue = await Venue.findById(id).lean();
  if (!venue) throw httpError(400, 'validation', 'Choose an existing venue.', [{ field: 'venue', message: 'Choose an existing venue.' }]);
  return venue;
}

router.post('/events', validate(eventCreateBody), asyncRoute(async (req, res) => {
  const venue = await requireVenue(req.body.venue);
  const activityNo = `CL${Date.now().toString(36).toUpperCase()}${Math.floor(Math.random() * 36 * 36).toString(36).toUpperCase().padStart(2, '0')}`;
  const created = await Event.create({
    ...req.body,
    activityNo,
    category: categoryOf(req.body.activityType),
    daysText: req.body.days.join(','),
    descriptionSource: 'admin',
    origin: 'admin',
  });
  await dataChanged(req, 'event', 'Created', created.title);
  res.status(201).json({ event: eventOut({ ...created.toObject(), venue }) });
}));

router.put('/events/:id', validate(eventUpdateBody), asyncRoute(async (req, res) => {
  assertObjectId(req.params.id, 'event');
  const event = await Event.findById(req.params.id);
  if (!event) throw httpError(404, 'event_not_found', 'That event does not exist.');
  const changes = req.body; // only the fields the admin actually changed
  const stored = event.toObject();
  const merged = { ...Object.fromEntries(EVENT_FIELD_KEYS.map((k) => [k, stored[k]])), ...changes };
  const issues = eventIssues(merged);
  if (issues.length) throw httpError(400, 'validation', issues[0].message, issues);
  const venueMoved = 'venue' in changes && String(changes.venue) !== String(stored.venue);
  const venue = venueMoved ? await requireVenue(changes.venue) : await Venue.findById(stored.venue).lean();
  const descriptionChanged = 'description' in changes && changes.description !== stored.description;
  const daysChanged = 'days' in changes && changes.days.join(',') !== (stored.days || []).join(',');
  Object.assign(event, changes);
  if ('activityType' in changes) event.category = categoryOf(changes.activityType);
  if (daysChanged) event.daysText = changes.days.join(',');
  if (descriptionChanged) {
    event.descriptionSource = 'admin';
  } else if (stored.descriptionSource === 'constructed'
    && DESCRIBED_FIELDS.some((k) => k in changes && JSON.stringify(changes[k]) !== JSON.stringify(stored[k]))) {
    // A description built from the fields (fee, dates, days...) is rebuilt so it
    // never disagrees with them. Feed notes and an admin's own text are kept.
    event.description = describeStoredEvent(merged);
  }
  await event.save();
  // Bookings remember the venue; keep them consistent if the event moved.
  if (venueMoved) await Booking.updateMany({ event: event._id }, { $set: { venue: venue._id } });
  await dataChanged(req, 'event', 'Updated', event.title);
  res.json({ event: eventOut({ ...event.toObject(), venue }) });
}));

router.delete('/events/:id', asyncRoute(async (req, res) => {
  assertObjectId(req.params.id, 'event');
  const event = await Event.findByIdAndDelete(req.params.id).lean();
  if (!event) throw httpError(404, 'event_not_found', 'That event does not exist.');
  await Booking.deleteMany({ event: event._id });
  await dataChanged(req, 'event', 'Deleted', event.title);
  res.status(204).end();
}));

// ----- Venues (locations) --------------------------------------------------

const venueBody = z.object({
  name: z.string().trim().min(3, 'Name must be at least 3 characters.').max(120),
  district: z.enum(DISTRICTS, { errorMap: () => ({ message: 'Choose one of the 18 districts.' }) }),
  latitude: z.number().min(HK_BOUNDS.minLat, 'Latitude must be inside Hong Kong (22.1 to 22.6).').max(HK_BOUNDS.maxLat, 'Latitude must be inside Hong Kong (22.1 to 22.6).'),
  longitude: z.number().min(HK_BOUNDS.minLng, 'Longitude must be inside Hong Kong (113.8 to 114.5).').max(HK_BOUNDS.maxLng, 'Longitude must be inside Hong Kong (113.8 to 114.5).'),
  address: z.string().trim().max(300).nullable().default(null).transform((v) => v || null),
  facilities: z.array(z.string().trim().min(1).max(80)).max(40).default([]),
  openingHours: z.string().trim().max(500).nullable().default(null).transform((v) => v || null),
  phone: z.string().trim().max(40).nullable().default(null).transform((v) => v || null),
  email: z.union([z.literal(''), z.null(), z.string().trim().email('Enter a valid email address.').max(120)]).default(null).transform((v) => v || null),
  website: optionalUrl.default(null),
}).strict();

router.get('/venues', asyncRoute(async (req, res) => {
  const [venues, stats] = await Promise.all([Venue.find().sort({ name: 1 }).lean(), venueStats()]);
  res.json({
    venues: venues.map((v) => {
      const s = stats.get(String(v._id)) || {};
      return venueOut(v, { eventCount: s.eventCount || 0, commentCount: s.commentCount || 0, origin: v.source ? 'feed' : 'admin' });
    }),
  });
}));

async function uniqueSlug(name, exceptId) {
  const base = slugify(name) || 'venue';
  let slug = base;
  for (let i = 2; await Venue.exists({ slug, ...(exceptId ? { _id: { $ne: exceptId } } : {}) }); i += 1) slug = `${base}-${i}`;
  return slug;
}

router.post('/venues', validate(venueBody), asyncRoute(async (req, res) => {
  const venue = await Venue.create({ ...req.body, slug: await uniqueSlug(req.body.name) });
  await dataChanged(req, 'venue', 'Created', venue.name);
  res.status(201).json({ venue: venueOut(venue.toObject(), { eventCount: 0, commentCount: 0 }) });
}));

router.put('/venues/:id', validate(venueBody), asyncRoute(async (req, res) => {
  assertObjectId(req.params.id, 'venue');
  const venue = await Venue.findById(req.params.id);
  if (!venue) throw httpError(404, 'venue_not_found', 'That venue does not exist.');
  Object.assign(venue, req.body);
  await venue.save();
  await dataChanged(req, 'venue', 'Updated', venue.name);
  res.json({ venue: venueOut(venue.toObject()) });
}));

router.delete('/venues/:id', asyncRoute(async (req, res) => {
  assertObjectId(req.params.id, 'venue');
  const venue = await Venue.findByIdAndDelete(req.params.id).lean();
  if (!venue) throw httpError(404, 'venue_not_found', 'That venue does not exist.');
  // Cascade: the venue's events, their bookings, its comments and favourites.
  const events = await Event.find({ venue: venue._id }).select('_id').lean();
  await Promise.all([
    Booking.deleteMany({ event: { $in: events.map((e) => e._id) } }),
    Event.deleteMany({ venue: venue._id }),
    Comment.deleteMany({ venue: venue._id }),
    User.updateMany({}, { $pull: { favourites: venue._id } }),
  ]);
  await dataChanged(req, 'venue', 'Deleted', venue.name);
  res.status(204).end();
}));

// ----- Users ---------------------------------------------------------------

const username = z.string().trim()
  .min(3, 'Username must be 3 to 24 characters.')
  .max(24, 'Username must be 3 to 24 characters.')
  .regex(USERNAME_PATTERN, 'Use letters, numbers, dots, dashes or underscores only.');
const password = z.string()
  .min(6, 'Password must be at least 6 characters.')
  .max(64, 'Password can be up to 64 characters.');

const createUserBody = z.object({ username, password }).strict();
const updateUserBody = z.object({ username: username.optional(), password: password.optional().or(z.literal('').transform(() => undefined)) })
  .strict()
  .refine((v) => v.username !== undefined || v.password !== undefined, 'Change the username, the password, or both.');

function userRow(u, counts = {}) {
  return {
    id: String(u._id),
    username: u.username,
    role: u.role,
    createdAt: u.createdAt,
    lastLoginAt: u.lastLoginAt || null,
    favouriteCount: (u.favourites || []).length,
    commentCount: counts.comments || 0,
    bookingCount: counts.bookings || 0,
  };
}

router.get('/users', asyncRoute(async (req, res) => {
  const [users, comments, bookings] = await Promise.all([
    User.find().sort({ role: 1, usernameKey: 1 }).lean(),
    Comment.aggregate([{ $group: { _id: '$user', n: { $sum: 1 } } }]),
    Booking.aggregate([{ $group: { _id: '$user', n: { $sum: 1 } } }]),
  ]);
  const c = new Map(comments.map((x) => [String(x._id), x.n]));
  const b = new Map(bookings.map((x) => [String(x._id), x.n]));
  res.json({ users: users.map((u) => userRow(u, { comments: c.get(String(u._id)), bookings: b.get(String(u._id)) })) });
}));

router.post('/users', validate(createUserBody), asyncRoute(async (req, res) => {
  const user = await User.create({
    username: req.body.username,
    passwordHash: await bcrypt.hash(req.body.password, 10),
    role: 'user',
  });
  res.status(201).json({ user: userRow(user.toObject()) });
}));

router.put('/users/:id', validate(updateUserBody), asyncRoute(async (req, res) => {
  assertObjectId(req.params.id, 'user');
  const user = await User.findById(req.params.id);
  if (!user) throw httpError(404, 'user_not_found', 'That user does not exist.');
  if (req.body.username !== undefined) user.username = req.body.username;
  if (req.body.password !== undefined) user.passwordHash = await bcrypt.hash(req.body.password, 10);
  await user.save();
  res.json({ user: userRow(user.toObject()) });
}));

router.delete('/users/:id', asyncRoute(async (req, res) => {
  assertObjectId(req.params.id, 'user');
  if (String(req.params.id) === String(req.user._id)) {
    throw httpError(409, 'self_delete', 'You cannot delete the account you are signed in with.');
  }
  const user = await User.findById(req.params.id).lean();
  if (!user) throw httpError(404, 'user_not_found', 'That user does not exist.');
  if (user.role === 'admin' && (await User.countDocuments({ role: 'admin' })) <= 1) {
    throw httpError(409, 'last_admin', 'You cannot delete the last admin account.');
  }
  // Cascade: give booked places back, remove likes, comments and sessions.
  const bookings = await Booking.find({ user: user._id }).lean();
  for (const b of bookings) {
    // eslint-disable-next-line no-await-in-loop
    await Event.updateOne({ _id: b.event }, { $inc: { placesLeft: 1, bookedCount: -1 } }, { timestamps: false });
  }
  await Promise.all([
    Booking.deleteMany({ user: user._id }),
    Comment.deleteMany({ user: user._id }),
    Event.updateMany({ likedBy: user._id }, { $pull: { likedBy: user._id }, $inc: { likeCount: -1 } }, { timestamps: false }),
    mongoose.connection.db.collection('sessions').deleteMany({ 'session.userId': String(user._id) }),
    User.deleteOne({ _id: user._id }),
  ]);
  disconnectUser(user._id);
  if (bookings.length) broadcast('data:refresh', { reason: 'user-deleted' });
  res.status(204).end();
}));

export default router;
