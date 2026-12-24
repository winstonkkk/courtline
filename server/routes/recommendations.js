/*
 * server/routes/recommendations.js
 * Extra feature: an HTML form collects the user's preferences and the server
 * returns ranked event recommendations with the reasons for each one.
 */
import { Router } from 'express';
import { z } from 'zod';
import { Booking, Event, User } from '../models/index.js';
import { asyncRoute } from '../lib/errors.js';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { eventOut } from '../lib/serialize.js';
import { recommend } from '../services/recommend.js';
import { todayHK } from '../lib/dates.js';
import { CATEGORIES, DAY_ORDER } from '../../scripts/lib/preprocess.js';

const router = Router();
router.use(requireAuth);

const schema = z.object({
  interests: z.array(z.enum(CATEGORIES)).max(CATEGORIES.length).default([]),
  age: z.number().int().min(3).max(110).nullable().default(null),
  budget: z.enum(['free', 'under100', 'any']).default('any'),
  days: z.array(z.enum(DAY_ORDER)).max(7).default([]),
  times: z.array(z.enum(['morning', 'afternoon', 'evening'])).max(3).default([]),
  audience: z.enum(['general', 'any']).default('any'),
  maxKm: z.number().min(1).max(60).nullable().default(null),
  origin: z.object({
    label: z.string().trim().max(60).optional(),
    latitude: z.number().min(22).max(23),
    longitude: z.number().min(113.5).max(114.6),
  }).strict().nullable().default(null),
}).strict();

router.post('/', validate(schema), asyncRoute(async (req, res) => {
  const prefs = req.body;
  const today = todayHK();
  const events = await Event.find({ endDate: { $gte: today } })
    .select('+likedBy')
    .populate('venue', 'slug name district region latitude longitude address')
    .lean();
  const ranked = recommend(events, {
    ...prefs,
    age: prefs.age ?? undefined,
    maxKm: prefs.maxKm ?? undefined,
  }, { today, limit: 12 });
  // Remember the answers so the form is pre-filled next time.
  await User.updateOne({ _id: req.user._id }, { $set: { 'preferences.recommend': prefs } });
  // Mark the programmes this user has already booked, as every other list does.
  const bookings = await Booking.find({ user: req.user._id, event: { $in: ranked.map((r) => r.event._id) } })
    .select('event').lean();
  const bookedIds = new Set(bookings.map((b) => String(b.event)));
  res.json({
    considered: events.length,
    results: ranked.map((r) => ({
      score: r.score,
      reasons: r.reasons,
      distanceKm: r.distanceKm === null ? null : Math.round(r.distanceKm * 10) / 10,
      event: eventOut(r.event, { userId: req.user._id, bookedIds, today }),
    })),
  });
}));

export default router;
