/*
 * server/lib/dates.js
 * Date helpers that work in Hong Kong time (UTC+8, no daylight saving).
 * Event dates are stored as "YYYY-MM-DD" strings, so string comparison is
 * date comparison.
 */
const DAY_CODES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const HK_OFFSET_MS = 8 * 60 * 60 * 1000;

/** Today's date in Hong Kong as "YYYY-MM-DD". */
export function todayHK(now = new Date()) {
  return new Date(now.getTime() + HK_OFFSET_MS).toISOString().slice(0, 10);
}

/** Current HK time as "HH:mm". */
export function nowTimeHK(now = new Date()) {
  return new Date(now.getTime() + HK_OFFSET_MS).toISOString().slice(11, 16);
}

export function addDays(iso, n) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function dayCode(iso) {
  return DAY_CODES[new Date(`${iso}T00:00:00Z`).getUTCDay()];
}

/** "upcoming" | "ongoing" | "ended" relative to today (HKT). */
export function eventStatus(event, today = todayHK()) {
  if (event.endDate && event.endDate < today) return 'ended';
  if (event.startDate && event.startDate > today) return 'upcoming';
  return 'ongoing';
}

/**
 * The next date (>= from) on which the event meets, honouring its weekdays
 * and excluded dates. Returns null when no session is left.
 */
export function nextSessionDate(event, from = todayHK()) {
  if (!event.startDate || !event.endDate) return null;
  let cursor = from > event.startDate ? from : event.startDate;
  const days = event.days && event.days.length ? new Set(event.days) : null;
  const excluded = new Set(event.excludedDates || []);
  for (let i = 0; i < 400 && cursor <= event.endDate; i += 1) {
    if ((!days || days.has(dayCode(cursor))) && !excluded.has(cursor)) return cursor;
    cursor = addDays(cursor, 1);
  }
  return null;
}

/** All session dates of an event (capped), used for the calendar export. */
export function sessionDates(event, limit = 400) {
  const out = [];
  if (!event.startDate || !event.endDate) return out;
  const days = event.days && event.days.length ? new Set(event.days) : null;
  const excluded = new Set(event.excludedDates || []);
  let cursor = event.startDate;
  while (cursor <= event.endDate && out.length < limit) {
    if ((!days || days.has(dayCode(cursor))) && !excluded.has(cursor)) out.push(cursor);
    cursor = addDays(cursor, 1);
  }
  return out;
}
