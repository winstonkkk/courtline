/*
 * server/lib/ics.js
 * Extra feature: export a user's bookings as an iCalendar (RFC 5545) file.
 * Each booked event becomes one recurring VEVENT in Hong Kong local time
 * (TZID Asia/Hong_Kong) with EXDATEs for the no-class dates, so it opens with
 * the right days in Google, Apple and Outlook calendars.
 */
import { dayCode, sessionDates } from './dates.js';

const BYDAY = { Mon: 'MO', Tue: 'TU', Wed: 'WE', Thu: 'TH', Fri: 'FR', Sat: 'SA', Sun: 'SU' };
const TZID = 'Asia/Hong_Kong';

// Hong Kong has used UTC+8 all year since 1979, so one STANDARD block is the
// whole definition. Times stay in Hong Kong local time (with this TZID), so the
// weekly rule, the first session and the no-class dates all use the same days:
// a 07:00 class on a Friday is still a Friday, although it is Thursday in UTC.
const VTIMEZONE = [
  'BEGIN:VTIMEZONE',
  `TZID:${TZID}`,
  'X-LIC-LOCATION:Asia/Hong_Kong',
  'BEGIN:STANDARD',
  'DTSTART:19700101T000000',
  'TZOFFSETFROM:+0800',
  'TZOFFSETTO:+0800',
  'TZNAME:HKT',
  'END:STANDARD',
  'END:VTIMEZONE',
];

/** Escape text values (RFC 5545 section 3.3.11). */
export function icsEscape(text) {
  return String(text ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

/** Fold lines longer than 75 octets (RFC 5545 section 3.1), never inside a character. */
function fold(line) {
  if (Buffer.byteLength(line) <= 75) return line;
  const parts = [];
  let current = '';
  let size = 0;
  let limit = 75;
  for (const ch of line) {
    const n = Buffer.byteLength(ch);
    if (size + n > limit) {
      parts.push(current);
      current = '';
      size = 0;
      limit = 74; // continuation lines start with one space
    }
    current += ch;
    size += n;
  }
  parts.push(current);
  return parts.join('\r\n ');
}

/** "2027-01-05" + "09:00" (HKT) -> "20270105T010000Z" (UTC) */
export function toUtcStamp(isoDate, time) {
  const d = new Date(`${isoDate}T${time}:00+08:00`);
  return d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

/** "2027-01-22" + "07:00" -> "20270122T070000" (Hong Kong local time, used with TZID) */
export function toLocalStamp(isoDate, time) {
  return `${isoDate.replace(/-/g, '')}T${time.replace(':', '')}00`;
}

export function buildIcs(bookings, { now = new Date(), host = 'courtline.local' } = {}) {
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Courtline//Programme Calendar//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:Courtline bookings',
    `X-WR-TIMEZONE:${TZID}`,
    ...VTIMEZONE,
  ];
  for (const b of bookings) {
    const e = b.event;
    if (!e) continue;
    const dates = sessionDates(e);
    if (dates.length === 0) continue;
    const first = dates[0];
    const days = (e.days || []).filter((d) => BYDAY[d]);
    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${b._id}@${host}`);
    lines.push(`DTSTAMP:${stamp}`);
    lines.push(`DTSTART;TZID=${TZID}:${toLocalStamp(first, e.startTime)}`);
    lines.push(`DTEND;TZID=${TZID}:${toLocalStamp(first, e.endTime)}`);
    if (dates.length > 1) {
      // UNTIL must be in UTC when DTSTART has a TZID (RFC 5545 section 3.3.10).
      const until = toUtcStamp(e.endDate, '23:59');
      lines.push(days.length
        ? `RRULE:FREQ=WEEKLY;WKST=MO;BYDAY=${days.map((d) => BYDAY[d]).join(',')};UNTIL=${until}`
        : `RRULE:FREQ=DAILY;UNTIL=${until}`);
      const runsOn = new Set(days);
      for (const ex of e.excludedDates || []) {
        if (ex > first && ex <= e.endDate && (!runsOn.size || runsOn.has(dayCode(ex)))) {
          lines.push(`EXDATE;TZID=${TZID}:${toLocalStamp(ex, e.startTime)}`);
        }
      }
    }
    lines.push(`SUMMARY:${icsEscape(e.title)}`);
    if (e.venue) {
      lines.push(`LOCATION:${icsEscape([e.venue.name, e.venue.address].filter(Boolean).join(', '))}`);
      lines.push(`GEO:${e.venue.latitude};${e.venue.longitude}`);
    }
    lines.push(`DESCRIPTION:${icsEscape(`${e.activityType}. Presented by ${e.presenter}. ${e.url || ''}`.trim())}`);
    if (e.url) lines.push(`URL:${e.url}`);
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return `${lines.map(fold).join('\r\n')}\r\n`;
}
