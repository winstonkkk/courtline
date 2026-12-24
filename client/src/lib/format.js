/*
 * client/src/lib/format.js
 * Locale-aware formatting (English / Traditional Chinese, Hong Kong time).
 */
const TZ = 'Asia/Hong_Kong';
const localeOf = (lang) => (lang === 'zh' ? 'zh-HK' : 'en-GB');

/** "2027-01-05" -> "5 Jan 2027" / "2027年1月5日" (date-only strings, no TZ shift) */
export function fmtDate(iso, lang, opts = {}) {
  if (!iso) return '';
  const d = new Date(`${iso}T12:00:00+08:00`);
  return new Intl.DateTimeFormat(localeOf(lang), {
    day: 'numeric', month: 'short', year: opts.year === false ? undefined : 'numeric', timeZone: TZ,
    weekday: opts.weekday ? 'short' : undefined,
  }).format(d);
}

export function fmtDateRange(start, end, lang) {
  if (!start) return '';
  if (!end || start === end) return fmtDate(start, lang);
  const sameYear = start.slice(0, 4) === end.slice(0, 4);
  return `${fmtDate(start, lang, { year: !sameYear ? undefined : false })} – ${fmtDate(end, lang)}`;
}

/** Full timestamp, e.g. "6 Dec 2026, 23:05" */
export function fmtDateTime(value, lang) {
  if (!value) return '';
  return new Intl.DateTimeFormat(localeOf(lang), {
    day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: TZ,
  }).format(new Date(value));
}

export function fmtTime(value, lang) {
  if (!value) return '';
  return new Intl.DateTimeFormat(localeOf(lang), {
    hour: '2-digit', minute: '2-digit', hour12: false, timeZone: TZ,
  }).format(new Date(value));
}

/** "3 min ago" style relative time. */
export function fmtRelative(value, lang, now = Date.now()) {
  if (!value) return '';
  const diffSec = Math.round((new Date(value).getTime() - now) / 1000);
  const rtf = new Intl.RelativeTimeFormat(lang === 'zh' ? 'zh-HK' : 'en', { numeric: 'auto' });
  const abs = Math.abs(diffSec);
  if (abs < 45) return lang === 'zh' ? '剛剛' : 'just now';
  if (abs < 3600) return rtf.format(Math.round(diffSec / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(diffSec / 3600), 'hour');
  if (abs < 86400 * 7) return rtf.format(Math.round(diffSec / 86400), 'day');
  return fmtDate(new Date(value).toISOString().slice(0, 10), lang);
}

export function fmtKm(km, lang) {
  if (km === null || km === undefined || Number.isNaN(km)) return '';
  const digits = km < 10 ? 1 : 0;
  return new Intl.NumberFormat(localeOf(lang), { maximumFractionDigits: digits, minimumFractionDigits: digits }).format(km);
}

export function fmtNumber(n, lang) {
  return new Intl.NumberFormat(localeOf(lang)).format(n || 0);
}
