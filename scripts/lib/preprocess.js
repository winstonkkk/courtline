/*
 * scripts/lib/preprocess.js
 * Pure, side-effect-free helpers that turn the raw LCSD activity feed (JSON)
 * and the official Sports Centres GeoJSON into the documents we store in
 * MongoDB. Kept free of database code so every rule can be unit tested
 * (see tests/unit/preprocess.test.js).
 */

/** The feed has no event-level presenter field, so LCSD is used as the default. */
export const PRESENTER = 'Leisure and Cultural Services Department';

/** The 18 official districts of Hong Kong and the region each belongs to. */
export const DISTRICT_REGION = {
  'Central and Western': 'Hong Kong Island',
  'Wan Chai': 'Hong Kong Island',
  Eastern: 'Hong Kong Island',
  Southern: 'Hong Kong Island',
  'Yau Tsim Mong': 'Kowloon',
  'Sham Shui Po': 'Kowloon',
  'Kowloon City': 'Kowloon',
  'Wong Tai Sin': 'Kowloon',
  'Kwun Tong': 'Kowloon',
  'Kwai Tsing': 'New Territories',
  'Tsuen Wan': 'New Territories',
  'Tuen Mun': 'New Territories',
  'Yuen Long': 'New Territories',
  North: 'New Territories',
  'Tai Po': 'New Territories',
  'Sha Tin': 'New Territories',
  'Sai Kung': 'New Territories',
  Islands: 'New Territories',
};
export const DISTRICTS = Object.keys(DISTRICT_REGION);
export const REGIONS = ['Hong Kong Island', 'Kowloon', 'New Territories'];

// Spellings seen in the two datasets that are not the official district name.
const DISTRICT_ALIASES = {
  'central & western': 'Central and Western',
  'tseung kwan o': 'Sai Kung', // the GeoJSON labels the Velodrome with its new-town name
  'north district': 'North',
  'islands district': 'Islands',
};

/**
 * Map any district spelling ("CENTRAL AND WESTERN", "Central & Western",
 * "TSEUNG KWAN O") to one of the 18 official district names, or null.
 */
export function normaliseDistrict(raw) {
  if (raw === null || raw === undefined) return null;
  const key = String(raw).trim().replace(/\s+/g, ' ').toLowerCase();
  if (!key) return null;
  if (DISTRICT_ALIASES[key]) return DISTRICT_ALIASES[key];
  const stripped = key.replace(/ district$/, '');
  return DISTRICTS.find((d) => d.toLowerCase() === key || d.toLowerCase() === stripped) || null;
}

export function regionOf(district) {
  return DISTRICT_REGION[district] || null;
}

/** "Hong Kong Velodrome" -> "hong-kong-velodrome" */
export function slugify(name) {
  return String(name)
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

/** Collapse runs of whitespace (the feed has titles like "Course for  Persons"). */
export function cleanText(value) {
  if (value === null || value === undefined) return '';
  return String(value).replace(/\s+/g, ' ').trim();
}

/** GeoJSON uses "N.A." for unknown values; we store null instead. */
export function cleanOptional(value) {
  const text = cleanText(value);
  if (!text || /^n\.?\s?a\.?$/i.test(text)) return null;
  return text;
}

/** "BASKETBALL COURTS" -> "Basketball courts" */
export function sentenceCase(text) {
  const t = cleanText(text).toLowerCase();
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : t;
}

export const DAY_ORDER = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const DAY_NAMES = {
  Mon: 'Monday', Tue: 'Tuesday', Wed: 'Wednesday', Thu: 'Thursday',
  Fri: 'Friday', Sat: 'Saturday', Sun: 'Sunday',
};
const MONTHS = {
  Jan: '01', Feb: '02', Mar: '03', Apr: '04', May: '05', Jun: '06',
  Jul: '07', Aug: '08', Sep: '09', Oct: '10', Nov: '11', Dec: '12',
};
const MONTH_NAMES = Object.keys(MONTHS);

/** "05 Feb 2027" -> "2027-02-05"; returns null for anything else. */
export function feedDateToIso(text) {
  const m = cleanText(text).match(/^(\d{1,2}) ([A-Z][a-z]{2}) (\d{4})$/);
  if (!m || !MONTHS[m[2]]) return null;
  return `${m[3]}-${MONTHS[m[2]]}-${m[1].padStart(2, '0')}`;
}

/** "2027-02-05" -> "5 Feb 2027" */
export function isoToLabel(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
  if (!m) return iso || '';
  return `${Number(m[3])} ${MONTH_NAMES[Number(m[2]) - 1]} ${m[1]}`;
}

/**
 * Parse EN_DAY, e.g. "Mon,Wed,Fri (Exclude 05 Feb 2027,08 Feb 2027)".
 * Every value in the feed follows "<days>[ (Exclude <dates>)]".
 */
export function parseDays(text) {
  const raw = cleanText(text);
  const match = raw.match(/^(.*?)(?:\s*\(Exclude\s+([^)]*)\))?$/i);
  const dayPart = match ? match[1] : raw;
  const days = DAY_ORDER.filter((d) =>
    dayPart.split(',').map((s) => s.trim()).includes(d),
  );
  const excludedDates = match && match[2]
    ? [...new Set(match[2].split(',').map(feedDateToIso).filter(Boolean))].sort()
    : [];
  return { days, excludedDates, text: raw };
}

/** ['Tue','Thu'] -> "every Tuesday and Thursday" */
export function daysPhrase(days) {
  const names = (days || []).map((d) => DAY_NAMES[d]).filter(Boolean);
  if (names.length === 0) return '';
  if (names.length === 7) return 'every day';
  if (names.length === 1) return `every ${names[0]}`;
  return `every ${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** Age range as plain words. MAX_AGE 199 is the feed's "no upper limit" value. */
export function agePhrase(minAge, maxAge) {
  const min = Number.isFinite(minAge) ? minAge : 0;
  const max = Number.isFinite(maxAge) ? maxAge : null;
  if (max === null && min <= 0) return '';
  if (max === null) return `aged ${min} or above`;
  if (min <= 0) return `aged ${max} or below`;
  return `aged ${min} to ${max}`;
}

/** The feed stores 199 as an open upper age limit. */
export function normaliseMaxAge(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n >= 199) return null;
  return n;
}

const ENROL_PHRASES = {
  BALLOT: 'Enrolment by ballot',
  FCFS: 'Enrolment on a first-come, first-served basis',
  WALKIN: 'Walk-in enrolment',
};

/** EN_NOTES is an array of strings (or null). Join into paragraphs. */
export function joinNotes(notes) {
  if (!notes) return '';
  const list = Array.isArray(notes) ? notes : [notes];
  return list.map(cleanText).filter(Boolean).join('\n\n');
}

/**
 * Where EN_NOTES is empty, build a short description only from fields the
 * feed actually provides (type, target group, age, schedule, fee, enrolment
 * method, quota). Nothing is invented.
 */
export function constructDescription(a, schedule) {
  const sentences = [];
  const type = cleanText(a.EN_ACT_TYPE_NAME) || 'Recreation';
  const group = cleanText(a.EN_TARGET_GRP);
  const groupWords = group === 'General'
    ? 'the general public'
    : group === 'Elderly' ? 'elderly participants' : group;
  const age = agePhrase(Number(a.MIN_AGE), normaliseMaxAge(a.MAX_AGE));
  sentences.push(
    `${type} programme${groupWords ? ` for ${groupWords}` : ''}${age ? ` ${age}` : ''}.`,
  );

  const start = a.PGM_START_DATE;
  const end = a.PGM_END_DATE;
  const time = a.PGM_START_TIME && a.PGM_END_TIME ? `, ${a.PGM_START_TIME}-${a.PGM_END_TIME}` : '';
  if (start && end && start === end) {
    sentences.push(`Held on ${isoToLabel(start)}${time}.`);
  } else if (start && end) {
    const when = daysPhrase(schedule.days);
    const except = schedule.excludedDates.length
      ? ` (except ${schedule.excludedDates.map(isoToLabel).join(', ')})`
      : '';
    sentences.push(
      `Meets ${when ? `${when} ` : ''}from ${isoToLabel(start)} to ${isoToLabel(end)}${time}${except}.`,
    );
  }

  const fee = Number(a.FEE);
  if (Number.isFinite(fee)) sentences.push(fee === 0 ? 'Free of charge.' : `Fee: HK$${fee}.`);

  const enrol = ENROL_PHRASES[a.ENROL_METHOD];
  const quota = Number(a.QUOTA);
  if (enrol && Number.isFinite(quota)) sentences.push(`${enrol}, ${quota} places.`);
  else if (enrol) sentences.push(`${enrol}.`);
  return sentences.join(' ');
}

/**
 * The same constructed description, built again from a stored event. Used when
 * an admin changes a field that such a description mentions (fee, dates, days,
 * times, age, target group, enrolment, quota), so the text never disagrees
 * with the fields shown next to it.
 */
export const DESCRIBED_FIELDS = [
  'activityType', 'targetGroup', 'minAge', 'maxAge', 'startDate', 'endDate', 'startTime', 'endTime',
  'days', 'excludedDates', 'fee', 'enrolMethod', 'quota',
];

export function describeStoredEvent(e) {
  return constructDescription({
    EN_ACT_TYPE_NAME: e.activityType,
    EN_TARGET_GRP: e.targetGroup,
    MIN_AGE: e.minAge,
    MAX_AGE: e.maxAge,
    PGM_START_DATE: e.startDate,
    PGM_END_DATE: e.endDate,
    PGM_START_TIME: e.startTime,
    PGM_END_TIME: e.endTime,
    FEE: e.fee,
    ENROL_METHOD: e.enrolMethod,
    QUOTA: e.quota,
  }, { days: e.days || [], excludedDates: e.excludedDates || [] });
}

/** Activity categories used for filtering and recommendations. */
export const CATEGORY_TYPES = {
  ball: [
    'Badminton', 'Table-tennis', 'Squash', 'Tennis', 'Mini-tennis', 'Basketball',
    '3-on-3 Basketball', 'Volleyball', 'Beach Volleyball', 'Football', '7-a-side Football',
    '11-a-side Football', 'Futsal', 'Handball', 'Rugby', 'Cricket', 'Dodgeball', 'Kin-Ball',
    'Tchoukball', 'Pickleball', 'Floor Hockey', 'Gateball', 'Lawn Bowls / Indoor Lawn Bowls',
    'Short Mat Bowling', 'Bocce', 'Boccia', 'Floor Curling', 'Golf / Indoor Golf',
    'American Pool', 'Snooker', 'Flying Disc',
  ],
  dance: [
    'Aerobic Dance', 'Social Dance', 'Jazz', 'Children Dance', 'Modern Dance', 'Chinese Dance',
    'Western Folk Dance', 'Oriental Dance', 'Breaking',
    'Other Dance Activities (including Dance Competition, Dance Night etc.)',
  ],
  fitness: [
    'Fitness (Multi-gym)', 'Fitness Exercise', 'Briefing on Proper Ways to Use Fitness Equipment',
    'Physical Assessment', 'Good Fit Training Scheme', 'Gymnastics for All', 'Rope Skipping',
    'Hydro Fitness', 'Fitness Walking Briefing Session', 'QualiWalk', 'Track & Field',
    'Distance Run',
  ],
  mindbody: [
    'Body-Mind Stretch', 'Yoga', 'Tai Chi', 'Tai Chi Sword', 'Baduanjin',
    'Stress Management and Physical Relaxation',
  ],
  martial: ['Wushu', 'Judo', 'Fencing', 'Martial Arts', 'Muay Thai', 'Archery', 'Shooting'],
  outdoor: [
    'Track Cycling', 'BMX', 'Roller Skating', 'Skateboarding', 'Sport Climbing', 'Hiking',
    'Orienteering', 'Canoeing', 'Sailing', 'Windsurfing', 'Swimming', 'Life-saving',
    'Horse Riding', 'Horse Riding cum Golf',
  ],
  seniors: ['Healthy Elderly Scheme', 'Meeting Point for the Elderly', 'Having Fun in Elderly Exercise'],
  leisure: [
    'Go', 'Contract Bridge', 'Horticultural Programmes', 'Community Garden Programme',
    'Green Activity', 'Guided Park Visit', 'Tree Planting Activities', 'Bird Watching',
    'Astronomy Observation Camp', 'Land Excursion', 'Carnivals/Sports Carnivals',
    'Fun Games/Potted Sports Day', 'Play Leadership Scheme', 'Day Camp', 'Residential Camp',
    'Tent Camp', 'Sand Sculpture',
  ],
};
export const CATEGORIES = Object.keys(CATEGORY_TYPES);
const TYPE_TO_CATEGORY = new Map(
  Object.entries(CATEGORY_TYPES).flatMap(([cat, types]) => types.map((t) => [t.toLowerCase(), cat])),
);

export function categoryOf(activityType) {
  const key = cleanText(activityType).toLowerCase();
  if (TYPE_TO_CATEGORY.has(key)) return TYPE_TO_CATEGORY.get(key);
  if (/dance/.test(key)) return 'dance';
  if (/elderly|senior/.test(key)) return 'seniors';
  if (/ball|tennis|football|hockey|bowl/.test(key)) return 'ball';
  if (/fitness|gym|run|walk/.test(key)) return 'fitness';
  return 'leisure';
}

/** "20261005172747" -> Date (HKT, UTC+8) or null */
export function parseGeoTimestamp(value) {
  const m = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$/.exec(String(value || ''));
  if (!m) return null;
  return new Date(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}+08:00`);
}

const round6 = (n) => Math.round(Number(n) * 1e6) / 1e6;

/** One GeoJSON feature -> Venue document. */
export function toVenueDoc(feature) {
  const p = feature.properties || {};
  const [lng, lat] = (feature.geometry && feature.geometry.coordinates) || [p.LONGITUDE, p.LATITUDE];
  const district = normaliseDistrict(p.DistrictEN);
  return {
    name: cleanText(p.NameEN),
    slug: slugify(p.NameEN),
    district,
    region: regionOf(district),
    latitude: round6(lat),
    longitude: round6(lng),
    address: cleanOptional(p.AddressEN),
    facilities: cleanText(p.FacilityTypeEN)
      .split(',')
      .map(sentenceCase)
      .filter(Boolean),
    openingHours: cleanOptional(p.OpeningHoursEN),
    phone: cleanOptional(p.TelephoneEN),
    email: cleanOptional(p.EmailAddressEN),
    website: cleanOptional(p.WebsiteEN),
    source: {
      dataset: 'LCSD Sports Centres (CSDI GeoJSON)',
      objectId: p.OBJECTID ?? null,
      districtRaw: p.DistrictEN ?? null,
      lastUpdate: parseGeoTimestamp(p.LASTUPDATE),
    },
  };
}

const isoOrNull = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v || '') ? v : null);
const numOr = (v, fallback) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : fallback);

/** One activity record -> Event document (venue id filled in by the caller). */
export function toEventDoc(a) {
  const schedule = parseDays(a.EN_DAY);
  const notes = joinNotes(a.EN_NOTES);
  return {
    activityNo: cleanText(a.ACTIVITY_NO),
    title: cleanText(a.EN_PGM_NAME),
    activityType: cleanText(a.EN_ACT_TYPE_NAME),
    category: categoryOf(a.EN_ACT_TYPE_NAME),
    startDate: isoOrNull(a.PGM_START_DATE),
    endDate: isoOrNull(a.PGM_END_DATE),
    startTime: cleanText(a.PGM_START_TIME),
    endTime: cleanText(a.PGM_END_TIME),
    days: schedule.days,
    excludedDates: schedule.excludedDates,
    daysText: schedule.text,
    description: notes || constructDescription(a, schedule),
    descriptionSource: notes ? 'notes' : 'constructed',
    presenter: PRESENTER,
    targetGroup: cleanText(a.EN_TARGET_GRP) || 'General',
    minAge: numOr(a.MIN_AGE, 0),
    maxAge: normaliseMaxAge(a.MAX_AGE),
    fee: numOr(a.FEE, 0),
    quota: numOr(a.QUOTA, 0),
    placesLeft: numOr(a.PLACES_LEFT, 0),
    enrolMethod: ['BALLOT', 'FCFS', 'WALKIN'].includes(a.ENROL_METHOD) ? a.ENROL_METHOD : null,
    enrolStart: isoOrNull(a.ENROL_START_DATE),
    enrolEnd: isoOrNull(a.ENROL_END_DATE),
    ballotStart: isoOrNull(a.BALLOT_START_DATE),
    ballotEnd: isoOrNull(a.BALLOT_END_DATE),
    url: cleanOptional(a.EN_URL),
    organiserDistrict: cleanText(a.EN_DISTRICT) || null,
  };
}

/**
 * Join the activity feed to the GeoJSON by English venue name
 * (EN_VENUE === NameEN) and keep only the selected venues.
 * Returns the documents plus a report used for logging and the Meta record.
 */
export function buildDataset(activities, geojson, selectedNames) {
  const features = (geojson && geojson.features) || [];
  const byName = new Map(features.map((f) => [cleanText(f.properties && f.properties.NameEN), f]));

  const countByVenue = new Map();
  for (const a of activities) {
    const v = cleanText(a.EN_VENUE);
    countByVenue.set(v, (countByVenue.get(v) || 0) + 1);
  }
  const matchedVenueNames = [...countByVenue.keys()].filter((v) => byName.has(v));
  const matchedActivities = matchedVenueNames.reduce((s, v) => s + countByVenue.get(v), 0);

  const problems = [];
  const venues = [];
  for (const rawName of selectedNames) {
    const name = cleanText(rawName);
    const feature = byName.get(name);
    if (!feature) {
      problems.push(`"${name}" is not a NameEN in the Sports Centres GeoJSON`);
      continue;
    }
    const events = activities
      .filter((a) => cleanText(a.EN_VENUE) === name)
      .map(toEventDoc)
      .sort((x, y) => (x.startDate || '').localeCompare(y.startDate || '') || x.title.localeCompare(y.title));
    if (events.length < 3) problems.push(`"${name}" hosts only ${events.length} activities (need 3+)`);
    const venue = toVenueDoc(feature);
    if (!venue.district) problems.push(`"${name}" has an unknown district "${feature.properties.DistrictEN}"`);
    venues.push({ venue, events });
  }

  const allEvents = venues.flatMap((v) => v.events);
  return {
    venues,
    problems,
    report: {
      activityRecords: activities.length,
      geojsonFeatures: features.length,
      feedVenueNames: countByVenue.size,
      matchedVenueNames: matchedVenueNames.length,
      matchedActivities,
      selectedVenues: venues.length,
      selectedEvents: allEvents.length,
      constructedDescriptions: allEvents.filter((e) => e.descriptionSource === 'constructed').length,
      perVenue: venues.map(({ venue, events }) => ({
        name: venue.name,
        district: venue.district,
        events: events.length,
      })),
    },
  };
}
