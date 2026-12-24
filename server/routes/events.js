/*
 * server/routes/events.js
 * Browse events across all venues, plus two extra features:
 *  - likes (one per user, counted atomically), and
 *  - bookings (a place is reserved only if one is still left, without
 *    over-booking even when many users click at the same moment).
 */
import { Router } from 'express';
import { z } from 'zod';
import { Booking, Event, Venue } from '../models/index.js';
import { asyncRoute, httpError } from '../lib/errors.js';
import { requireAuth } from '../middleware/auth.js';
import { assertObjectId, validate } from '../middleware/validate.js';
import { eventOut } from '../lib/serialize.js';
import { escapeRegExp } from '../lib/text.js';
import { eventStatus, todayHK } from '../lib/dates.js';
import { CATEGORIES } from '../../scripts/lib/preprocess.js';
import { broadcast } from '../services/live.js';

const router = Router();
router.use(requireAuth);

const VENUE_FIELDS = 'slug name district region latitude longitude address';

const listQuery = z.object({
  q: z.string().trim().max(80).optional(),
  category: z.enum(CATEGORIES).optional(),
  venue: z.string().trim().max(80).optional(),
  status: z.enum(['active', 'all', 'ended']).default('active'),
  free: z.enum(['1', '0']).optional(),
  sort: z.enum(['start', 'popular', 'title', 'places']).default('start'),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(60).default(24),
});

router.get('/', validate(listQuery, 'query'), asyncRoute(async (req, res) => {
  const { q, category, venue, status, free, sort, page, limit } = req.validQuery;
  const today = todayHK();
  const filter = {};
  if (q) {
    const rx = new RegExp(escapeRegExp(q), 'i');
    filter.$or = [{ title: rx }, { activityType: rx }, { activityNo: rx }];
  }
  if (category) filter.category = category;
  if (free === '1') filter.fee = 0;
  if (status === 'active') filter.endDate = { $gte: today };
  if (status === 'ended') filter.endDate = { $lt: today };
  if (venue) {
    const v = await Venue.findOne({ slug: venue }).select('_id').lean();
    filter.venue = v ? v._id : null;
  }
  const sorts = {
    start: { startDate: 1, startTime: 1, _id: 1 },
    popular: { likeCount: -1, startDate: 1, _id: 1 },
    title: { title: 1, _id: 1 },
    places: { placesLeft: -1, startDate: 1, _id: 1 },
  };
  const [total, events, bookings] = await Promise.all([
    Event.countDocuments(filter),
    Event.find(filter)
      .select('+likedBy')
      .sort(sorts[sort])
      .skip((page - 1) * limit)
      .limit(limit)
      .populate('venue', VENUE_FIELDS)
      .lean(),
    Booking.find({ user: req.user._id }).select('event').lean(),
  ]);
  const bookedIds = new Set(bookings.map((b) => String(b.event)));
  res.json({
    items: events.map((e) => eventOut(e, { userId: req.user._id, bookedIds, today })),
    total,
    page,
    pages: Math.max(1, Math.ceil(total / limit)),
  });
}));

router.get('/trending', asyncRoute(async (req, res) => {
  const today = todayHK();
  const [events, bookings] = await Promise.all([
    Event.find({ likeCount: { $gt: 0 }, endDate: { $gte: today } })
      .select('+likedBy')
      .sort({ likeCount: -1, startDate: 1 })
      .limit(6)
      .populate('venue', VENUE_FIELDS)
      .lean(),
    Booking.find({ user: req.user._id }).select('event').lean(),
  ]);
  const bookedIds = new Set(bookings.map((b) => String(b.event)));
  res.json({ items: events.map((e) => eventOut(e, { userId: req.user._id, bookedIds, today })) });
}));

async function loadEvent(id) {
  assertObjectId(id, 'event');
  const event = await Event.findById(id).select('+likedBy').populate('venue', VENUE_FIELDS).lean();
  if (!event) throw httpError(404, 'event_not_found', 'That event does not exist. It may have been removed by an admin.');
  return event;
}

router.get('/:id', asyncRoute(async (req, res) => {
  const event = await loadEvent(req.params.id);
  const booked = await Booking.exists({ event: event._id, user: req.user._id });
  res.json({
    event: eventOut(event, { userId: req.user._id, bookedIds: new Set(booked ? [String(event._id)] : []) }),
  });
}));

// ----- Likes -------------------------------------------------------------

router.post('/:id/like', asyncRoute(async (req, res) => {
  assertObjectId(req.params.id, 'event');
  const uid = req.user._id;
  // Conditional update: only increments if this user has not liked it yet.
  let event = await Event.findOneAndUpdate(
    { _id: req.params.id, likedBy: { $ne: uid } },
    { $addToSet: { likedBy: uid }, $inc: { likeCount: 1 } },
    { new: true, timestamps: false }, // counters do not count as an edit of the event
  ).lean();
  if (!event) event = await Event.findById(req.params.id).lean();
  if (!event) throw httpError(404, 'event_not_found', 'That event does not exist.');
  broadcast('event:likes', { eventId: String(event._id), likeCount: event.likeCount });
  res.json({ liked: true, likeCount: event.likeCount });
}));

router.delete('/:id/like', asyncRoute(async (req, res) => {
  assertObjectId(req.params.id, 'event');
  const uid = req.user._id;
  let event = await Event.findOneAndUpdate(
    { _id: req.params.id, likedBy: uid },
    { $pull: { likedBy: uid }, $inc: { likeCount: -1 } },
    { new: true, timestamps: false },
  ).lean();
  if (!event) event = await Event.findById(req.params.id).lean();
  if (!event) throw httpError(404, 'event_not_found', 'That event does not exist.');
  broadcast('event:likes', { eventId: String(event._id), likeCount: event.likeCount });
  res.json({ liked: false, likeCount: event.likeCount });
}));

// ----- Bookings ----------------------------------------------------------

router.post('/:id/booking', asyncRoute(async (req, res) => {
  const event = await loadEvent(req.params.id);
  if (eventStatus(event) === 'ended') {
    throw httpError(409, 'event_ended', 'This event has already ended, so it cannot be booked.');
  }
  // 1) The unique (event, user) index rejects a second booking by the same user.
  let booking;
  try {
    booking = await Booking.create({ event: event._id, user: req.user._id, venue: event.venue._id });
  } catch (err) {
    if (err && err.code === 11000) throw httpError(409, 'already_booked', 'You have already booked this event.');
    throw err;
  }
  // 2) Take a place only if one is left (atomic compare-and-decrement).
  const updated = await Event.findOneAndUpdate(
    { _id: event._id, placesLeft: { $gt: 0 } },
    { $inc: { placesLeft: -1, bookedCount: 1 } },
    { new: true, timestamps: false },
  ).lean();
  if (!updated) {
    await Booking.deleteOne({ _id: booking._id }); // undo step 1
    throw httpError(409, 'fully_booked', 'Sorry, this event is fully booked.');
  }
  broadcast('event:places', { eventId: String(event._id), placesLeft: updated.placesLeft });
  res.status(201).json({ booked: true, placesLeft: updated.placesLeft, bookingId: String(booking._id) });
}));

router.delete('/:id/booking', asyncRoute(async (req, res) => {
  assertObjectId(req.params.id, 'event');
  const removed = await Booking.findOneAndDelete({ event: req.params.id, user: req.user._id }).lean();
  if (!removed) throw httpError(404, 'not_booked', 'You have not booked this event.');
  const updated = await Event.findOneAndUpdate(
    { _id: req.params.id },
    { $inc: { placesLeft: 1, bookedCount: -1 } },
    { new: true, timestamps: false },
  ).lean();
  if (updated) broadcast('event:places', { eventId: String(updated._id), placesLeft: updated.placesLeft });
  res.json({ booked: false, placesLeft: updated ? updated.placesLeft : null });
}));

export default router;
