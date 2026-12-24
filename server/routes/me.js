/*
 * server/routes/me.js
 * The signed-in user's own data: favourite locations,
 * preferences (language, home point for distances) and bookings.
 */
import { Router } from 'express';
import { z } from 'zod';
import { Booking, User, Venue } from '../models/index.js';
import { asyncRoute, httpError } from '../lib/errors.js';
import { publicUser, requireAuth } from '../middleware/auth.js';
import { assertObjectId, validate } from '../middleware/validate.js';
import { eventOut, venueOut } from '../lib/serialize.js';
import { buildIcs } from '../lib/ics.js';
import { todayHK } from '../lib/dates.js';
import { venueStats } from './venues.js';

const router = Router();
router.use(requireAuth);

// ----- Favourites --------------------------------------------------------

router.get('/favourites', asyncRoute(async (req, res) => {
  const ids = req.user.favourites || [];
  const [venues, stats] = await Promise.all([Venue.find({ _id: { $in: ids } }).lean(), venueStats()]);
  // Keep the order in which the user added them.
  const byId = new Map(venues.map((v) => [String(v._id), v]));
  const ordered = ids.map((id) => byId.get(String(id))).filter(Boolean);
  res.json({
    venues: ordered.map((v) => {
      const s = stats.get(String(v._id)) || {};
      return venueOut(v, {
        eventCount: s.eventCount || 0,
        activeCount: s.activeCount || 0,
        commentCount: s.commentCount || 0,
        categories: (s.categories || []).sort(),
        isFavourite: true,
      });
    }),
  });
}));

router.put('/favourites/:venueId', asyncRoute(async (req, res) => {
  assertObjectId(req.params.venueId, 'venue');
  const venue = await Venue.findById(req.params.venueId).select('_id').lean();
  if (!venue) throw httpError(404, 'venue_not_found', 'That venue does not exist.');
  const user = await User.findByIdAndUpdate(
    req.user._id,
    { $addToSet: { favourites: venue._id } },
    { new: true },
  ).lean();
  res.json({ favourites: user.favourites.map(String) });
}));

router.delete('/favourites/:venueId', asyncRoute(async (req, res) => {
  assertObjectId(req.params.venueId, 'venue');
  const user = await User.findByIdAndUpdate(
    req.user._id,
    { $pull: { favourites: req.params.venueId } },
    { new: true },
  ).lean();
  res.json({ favourites: user.favourites.map(String) });
}));

// ----- Preferences -------------------------------------------------------

const prefsSchema = z.object({
  language: z.enum(['en', 'zh']).optional(),
  home: z.object({
    label: z.string().trim().min(1).max(60),
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
  }).strict().nullable().optional(),
}).strict();

router.patch('/preferences', validate(prefsSchema), asyncRoute(async (req, res) => {
  const set = {};
  if (req.body.language) set['preferences.language'] = req.body.language;
  if (req.body.home !== undefined) set['preferences.home'] = req.body.home;
  const user = await User.findByIdAndUpdate(req.user._id, { $set: set }, { new: true, runValidators: true }).lean();
  res.json({ user: publicUser(user) });
}));

// ----- Bookings ----------------------------------------------------------

async function myBookings(userId) {
  return Booking.find({ user: userId })
    .sort({ createdAt: -1 })
    .populate({ path: 'event', populate: { path: 'venue', select: 'slug name district region latitude longitude address' } })
    .lean();
}

router.get('/bookings', asyncRoute(async (req, res) => {
  const bookings = await myBookings(req.user._id);
  const today = todayHK();
  res.json({
    bookings: bookings
      .filter((b) => b.event)
      .map((b) => ({
        id: String(b._id),
        createdAt: b.createdAt,
        event: eventOut(b.event, { bookedIds: new Set([String(b.event._id)]), today }),
      })),
  });
}));

router.get('/bookings.ics', asyncRoute(async (req, res) => {
  const bookings = (await myBookings(req.user._id)).filter((b) => b.event);
  res.set('Content-Type', 'text/calendar; charset=utf-8');
  res.set('Content-Disposition', 'attachment; filename="courtline-bookings.ics"');
  res.send(buildIcs(bookings, { host: req.hostname || 'courtline.local' }));
}));

export default router;
