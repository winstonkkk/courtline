/*
 * client/src/lib/geo.js
 * Distances are computed in the browser so sorting and the "within x km"
 * filter react instantly while the user drags the slider or the start triangle.
 */
const R = 6371.0088;

export function distanceKm(a, b) {
  if (!a || !b) return null;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b.latitude - a.latitude);
  const dLng = toRad(b.longitude - a.longitude);
  const h = Math.sin(dLat / 2) ** 2
    + Math.cos(toRad(a.latitude)) * Math.cos(toRad(b.latitude)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Reference points offered in the "distance from" picker. */
export const PRESET_PLACES = [
  { id: 'cuhk', latitude: 22.4136, longitude: 114.2101 },
  { id: 'central', latitude: 22.2819, longitude: 114.1582 },
  { id: 'mongkok', latitude: 22.3193, longitude: 114.1694 },
  { id: 'shatin', latitude: 22.3828, longitude: 114.1880 },
];

export const HK_CENTER = [22.355, 114.12];

/** South-west and north-east corners of the circle of `km` around a point (to fit the map to the reach ring). */
export function ringCorners(center, km) {
  if (!center || !Number.isFinite(km)) return [];
  const dLat = km / 110.574;
  const dLng = km / (111.32 * Math.cos((center.latitude * Math.PI) / 180));
  return [
    { latitude: center.latitude - dLat, longitude: center.longitude - dLng },
    { latitude: center.latitude + dLat, longitude: center.longitude + dLng },
  ];
}
