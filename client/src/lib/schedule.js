/*
 * client/src/lib/schedule.js
 * Weekday helpers shared by event cards, the timetable heat map and forms.
 */
export const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export const CATEGORY_KEYS = ['ball', 'dance', 'fitness', 'mindbody', 'martial', 'outdoor', 'seniors', 'leisure'];

/**
 * Count programmes per weekday and hour (07:00-22:00) for the heat map.
 * Each event adds 1 to every hour slot it overlaps on each of its days.
 */
export function weeklyLoad(events, { fromHour = 7, toHour = 23 } = {}) {
  const hours = [];
  for (let h = fromHour; h < toHour; h += 1) hours.push(h);
  const grid = DAYS.map(() => hours.map(() => 0));
  for (const e of events) {
    if (!e.startTime || !e.endTime) continue;
    const start = Number(e.startTime.slice(0, 2)) + Number(e.startTime.slice(3, 5)) / 60;
    const end = Number(e.endTime.slice(0, 2)) + Number(e.endTime.slice(3, 5)) / 60;
    const days = e.days && e.days.length ? e.days : DAYS;
    for (const d of days) {
      const di = DAYS.indexOf(d);
      if (di < 0) continue;
      hours.forEach((h, hi) => {
        if (start < h + 1 && end > h) grid[di][hi] += 1;
      });
    }
  }
  const max = Math.max(0, ...grid.flat());
  return { hours, grid, max };
}

/** Map a count to one of 7 heat levels (0 = none). */
export function heatLevel(count, max) {
  if (!count || !max) return 0;
  return Math.max(1, Math.min(6, Math.ceil((count / max) * 6)));
}
