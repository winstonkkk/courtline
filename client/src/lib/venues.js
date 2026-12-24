/*
 * client/src/lib/venues.js
 * User actions 1 and 3 on the client: add distances from the reference
 * point, filter by keyword / area / distance / activity type, then sort by
 * name, distance or number of events.
 */
import { distanceKm } from './geo.js';

export function withDistances(venues, home) {
  return (venues || []).map((v) => ({ ...v, distanceKm: home ? distanceKm(home, v) : null }));
}

/**
 * Control numbers, as on an orienteering course: every venue is numbered by
 * its distance from the reference point (1 = nearest), so the table, the list
 * and the map markers share one key. Ties and unknown distances fall back to
 * the name so the numbering is stable.
 */
export function controlNumbers(decorated) {
  const far = (v) => (Number.isFinite(v.distanceKm) ? v.distanceKm : Infinity);
  const order = [...(decorated || [])].sort((a, b) => far(a) - far(b) || String(a.name).localeCompare(String(b.name)));
  return new Map(order.map((v, i) => [v.id, i + 1]));
}

/** Keyword search covers the name, district, region, address and the activity types held there. */
export function matchesKeyword(v, q, extra = '') {
  const needle = q.trim().toLowerCase();
  if (!needle) return true;
  const hay = [v.name, v.district, v.region, v.address, ...(v.activityTypes || []), extra]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  return needle.split(/\s+/).every((word) => hay.includes(word));
}

export function filterVenues(venues, f, extraText = () => '') {
  return venues.filter((v) => {
    if (f.q && !matchesKeyword(v, f.q, extraText(v))) return false;
    if (f.districts.length && !f.districts.includes(v.district)) return false;
    if (f.maxKm !== null && (v.distanceKm === null || v.distanceKm > f.maxKm)) return false;
    if (f.category && !(v.categories || []).includes(f.category)) return false;
    return true;
  });
}

export function sortVenues(venues, sort, dir) {
  const sign = dir === 'desc' ? -1 : 1;
  const byName = (a, b) => a.name.localeCompare(b.name);
  const cmp = {
    name: byName,
    distance: (a, b) => (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity) || byName(a, b),
    events: (a, b) => (a.eventCount - b.eventCount) || byName(a, b),
  }[sort] || byName;
  return [...venues].sort((a, b) => sign * cmp(a, b));
}

/** Default direction when a column is first chosen: most events first. */
export const defaultDir = (sort) => (sort === 'events' ? 'desc' : 'asc');
