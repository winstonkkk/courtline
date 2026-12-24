/*
 * server/services/recommend.js
 * Extra feature: "For you" recommendations. The user fills in an HTML form
 * (interests, age, budget, days, time of day, distance). Hard constraints
 * remove events that do not fit; the rest get a transparent 0-100 score made
 * of weighted parts, and every part that contributed becomes a "why" reason.
 */
import { distanceKm } from '../lib/geo.js';
import { eventStatus, nextSessionDate, todayHK } from '../lib/dates.js';

export const WEIGHTS = { interest: 35, days: 20, time: 15, distance: 15, places: 10, likes: 5 };

const TIME_WINDOWS = {
  morning: ['00:00', '12:00'],
  afternoon: ['12:00', '18:00'],
  evening: ['18:00', '24:00'],
};
const WEEKEND = new Set(['Sat', 'Sun']);

function timeSlot(startTime) {
  return Object.keys(TIME_WINDOWS).find((k) => startTime >= TIME_WINDOWS[k][0] && startTime < TIME_WINDOWS[k][1]);
}

/**
 * @param events  plain event objects with a populated `venue`
 * @param prefs   validated form answers
 * @returns       sorted [{ event, score, reasons, distanceKm }]
 */
export function recommend(events, prefs, { today = todayHK(), limit = 12 } = {}) {
  const interests = new Set(prefs.interests || []);
  const days = new Set(prefs.days || []);
  const times = new Set(prefs.times || []);
  const maxLikes = Math.max(1, ...events.map((e) => e.likeCount || 0));
  const results = [];

  for (const e of events) {
    // Hard constraints
    if (eventStatus(e, today) === 'ended') continue;
    if (!nextSessionDate(e, today)) continue;
    if (Number.isFinite(prefs.age)) {
      if (prefs.age < (e.minAge || 0)) continue;
      if (e.maxAge !== null && e.maxAge !== undefined && prefs.age > e.maxAge) continue;
    }
    if (prefs.budget === 'free' && e.fee > 0) continue;
    if (prefs.budget === 'under100' && e.fee >= 100) continue;
    if (prefs.audience === 'general' && e.targetGroup !== 'General') continue;
    let km = null;
    if (prefs.origin && e.venue) {
      km = distanceKm(prefs.origin.latitude, prefs.origin.longitude, e.venue.latitude, e.venue.longitude);
      if (Number.isFinite(prefs.maxKm) && km > prefs.maxKm) continue;
    }

    // Soft score
    let score = 0;
    const reasons = [];
    if (interests.size === 0) score += WEIGHTS.interest * 0.5;
    else if (interests.has(e.category)) {
      score += WEIGHTS.interest;
      reasons.push({ key: 'interest', value: e.category });
    }

    const eventDays = e.days || [];
    if (days.size === 0) score += WEIGHTS.days * 0.5;
    else {
      const matched = eventDays.filter((d) => days.has(d));
      if (matched.length) {
        score += WEIGHTS.days * (matched.length / eventDays.length);
        reasons.push({ key: 'days', value: matched.join(',') });
      }
    }

    const slot = timeSlot(e.startTime);
    if (times.size === 0) score += WEIGHTS.time * 0.5;
    else if (times.has(slot)) {
      score += WEIGHTS.time;
      reasons.push({ key: 'time', value: slot });
    }

    if (km !== null) {
      const horizon = Number.isFinite(prefs.maxKm) ? prefs.maxKm : 25;
      const closeness = Math.max(0, 1 - km / Math.max(horizon, 1));
      score += WEIGHTS.distance * closeness;
      if (km <= Math.min(5, horizon)) reasons.push({ key: 'near', value: Math.round(km * 10) / 10 });
    }

    if (e.placesLeft > 0) {
      score += WEIGHTS.places;
      reasons.push({ key: 'places', value: e.placesLeft });
    }
    if (e.likeCount > 0) {
      score += WEIGHTS.likes * (e.likeCount / maxLikes);
      reasons.push({ key: 'liked', value: e.likeCount });
    }
    if (e.fee === 0) reasons.push({ key: 'free', value: 0 });
    if (eventDays.some((d) => WEEKEND.has(d)) && days.size === 0) reasons.push({ key: 'weekend', value: 1 });

    results.push({ event: e, score: Math.round(score), reasons, distanceKm: km });
  }

  results.sort((a, b) => b.score - a.score
    || (a.distanceKm ?? 0) - (b.distanceKm ?? 0)
    || a.event.startDate.localeCompare(b.event.startDate));
  return results.slice(0, limit);
}
