/*
 * server/routes/venues.js
 * list all locations (with event counts for sorting),
 * one location with its events, and the comments on a location.
 */
import { Router } from 'express';
import { z } from 'zod';
import { Booking, Comment, Event, Venue } from '../models/index.js';
import { asyncRoute, httpError } from '../lib/errors.js';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { commentOut, eventOut, venueOut } from '../lib/serialize.js';
import { broadcast } from '../services/live.js';
import { todayHK } from '../lib/dates.js';

const router = Router();
router.use(requireAuth);

/** Per-venue statistics used by the table, map and filters. */
export async function venueStats() {
  const today = todayHK();
  const [events, comments] = await Promise.all([
    Event.aggregate([
      {
        $group: {
          _id: '$venue',
          eventCount: { $sum: 1 },
          activeCount: { $sum: { $cond: [{ $gte: ['$endDate', today] }, 1, 0] } },
          freeCount: { $sum: { $cond: [{ $eq: ['$fee', 0] }, 1, 0] } },
          likeCount: { $sum: '$likeCount' },
          activityTypes: { $addToSet: '$activityType' },
          categories: { $addToSet: '$category' },
        },
      },
    ]),
    Comment.aggregate([{ $group: { _id: '$venue', commentCount: { $sum: 1 } } }]),
  ]);
  const map = new Map();
  for (const e of events) map.set(String(e._id), { ...e, _id: undefined });
  for (const c of comments) {
    const key = String(c._id);
    map.set(key, { ...(map.get(key) || {}), commentCount: c.commentCount });
  }
  return map;
}

function withStats(v, stats, favourites) {
  const s = stats.get(String(v._id)) || {};
  return venueOut(v, {
    eventCount: s.eventCount || 0,
    activeCount: s.activeCount || 0,
    freeCount: s.freeCount || 0,
    likeCount: s.likeCount || 0,
    commentCount: s.commentCount || 0,
    activityTypes: (s.activityTypes || []).sort(),
    categories: (s.categories || []).sort(),
    isFavourite: favourites.has(String(v._id)),
  });
}

async function findVenue(slug) {
  const venue = await Venue.findOne({ slug: String(slug) }).lean();
  if (!venue) throw httpError(404, 'venue_not_found', 'That venue does not exist. It may have been removed by an admin.');
  return venue;
}

router.get('/', asyncRoute(async (req, res) => {
  const [venues, stats] = await Promise.all([Venue.find().sort({ name: 1 }).lean(), venueStats()]);
  const favourites = new Set((req.user.favourites || []).map(String));
  res.json({ venues: venues.map((v) => withStats(v, stats, favourites)) });
}));

router.get('/:slug', asyncRoute(async (req, res) => {
  const venue = await findVenue(req.params.slug);
  const [events, stats, bookings] = await Promise.all([
    Event.find({ venue: venue._id }).select('+likedBy').sort({ startDate: 1, startTime: 1 }).lean(),
    venueStats(),
    Booking.find({ user: req.user._id, venue: venue._id }).select('event').lean(),
  ]);
  const favourites = new Set((req.user.favourites || []).map(String));
  const bookedIds = new Set(bookings.map((b) => String(b.event)));
  const today = todayHK();
  res.json({
    venue: withStats(venue, stats, favourites),
    events: events.map((e) => eventOut({ ...e, venue }, { userId: req.user._id, bookedIds, today })),
  });
}));

router.get('/:slug/comments', asyncRoute(async (req, res) => {
  const venue = await findVenue(req.params.slug);
  const comments = await Comment.find({ venue: venue._id })
    .sort({ createdAt: -1 })
    .limit(300)
    .populate('user', 'username role')
    .lean();
  res.json({ comments: comments.map(commentOut) });
}));

const commentSchema = z.object({
  body: z.string()
    .transform((s) => s.replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim())
    .pipe(z.string().min(1, 'Write something before posting.').max(500, 'Comments can be up to 500 characters.')),
}).strict();

router.post('/:slug/comments', validate(commentSchema), asyncRoute(async (req, res) => {
  const venue = await findVenue(req.params.slug);
  const created = await Comment.create({ venue: venue._id, user: req.user._id, body: req.body.body });
  const comment = commentOut({
    ...created.toObject(),
    user: { _id: req.user._id, username: req.user.username, role: req.user.role },
  });
  broadcast('comment:new', { venueId: String(venue._id), venueSlug: venue.slug, venueName: venue.name, comment });
  res.status(201).json({ comment });
}));

export default router;
