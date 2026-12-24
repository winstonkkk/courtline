/*
 * server/lib/text.js
 */
/** Escape a user string before putting it inside a RegExp (prevents ReDoS / regex injection). */
export function escapeRegExp(text) {
  return String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
