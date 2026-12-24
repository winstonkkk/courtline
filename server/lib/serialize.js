/*
 * server/lib/serialize.js
 * Shapes database documents into the JSON the browser receives. Keeping it
 * in one place guarantees we never leak internal fields (password hashes,
 * the list of users who liked an event, ...).
 */
import { eventStatus, nextSessionDate, todayHK } from './dates.js';

const idOf = (v) => (v && v._id ? String(v._id) : v ? String(v) : null);

export function venueOut(v, extra = {}) {
  return {
    id: String(v._id),
    slug: v.slug,
    name: v.name,
    district: v.district,
    region: v.region,
    latitude: v.latitude,
    longitude: v.longitude,
    address: v.address || null,
    facilities: v.facilities || [],
    openingHours: v.openingHours || null,
    phone: v.phone || null,
    email: v.email || null,
    website: v.website || null,
    updatedAt: v.updatedAt,
    ...extra,
  };
}

export function venueRef(v) {
  if (!v || !v._id) return idOf(v);
  return {
    id: String(v._id),
    slug: v.slug,
    name: v.name,
    district: v.district,
    region: v.region,
    latitude: v.latitude,
    longitude: v.longitude,
    address: v.address || null,
  };
}

export function eventOut(e, { userId = null, bookedIds = null, today = todayHK() } = {}) {
  const liked = userId && Array.isArray(e.likedBy) ? e.likedBy.some((u) => String(u) === String(userId)) : false;
  return {
    id: String(e._id),
    activityNo: e.activityNo,
    title: e.title,
    venue: venueRef(e.venue),
    activityType: e.activityType,
    category: e.category,
    startDate: e.startDate,
    endDate: e.endDate,
    startTime: e.startTime,
    endTime: e.endTime,
    days: e.days || [],
    excludedDates: e.excludedDates || [],
    daysText: e.daysText || '',
    description: e.description,
    descriptionSource: e.descriptionSource,
    presenter: e.presenter,
    targetGroup: e.targetGroup,
    minAge: e.minAge,
    maxAge: e.maxAge ?? null,
    fee: e.fee,
    quota: e.quota,
    placesLeft: e.placesLeft,
    enrolMethod: e.enrolMethod || null,
    enrolStart: e.enrolStart || null,
    enrolEnd: e.enrolEnd || null,
    ballotStart: e.ballotStart || null,
    ballotEnd: e.ballotEnd || null,
    url: e.url || null,
    organiserDistrict: e.organiserDistrict || null,
    origin: e.origin || 'feed',
    likeCount: e.likeCount || 0,
    liked,
    booked: bookedIds ? bookedIds.has(String(e._id)) : false,
    status: eventStatus(e, today),
    nextDate: nextSessionDate(e, today),
    updatedAt: e.updatedAt,
  };
}

export function commentOut(c) {
  const author = c.user && c.user._id
    ? { id: String(c.user._id), username: c.user.username, role: c.user.role }
    : { id: idOf(c.user), username: 'Deleted user', role: 'user' };
  return {
    id: String(c._id),
    venueId: idOf(c.venue),
    body: c.body,
    createdAt: c.createdAt,
    author,
  };
}
