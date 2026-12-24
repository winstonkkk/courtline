/*
 * server/services/importer.js
 * Reads the two downloaded files in data/raw/, pre-processes them with
 * scripts/lib/preprocess.js and populates MongoDB. Used by
 * `npm run import` and, as a safety net, on the first server start when the
 * database is still empty.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { buildDataset } from '../../scripts/lib/preprocess.js';
import { config } from '../config.js';
import { Booking, Comment, Event, Meta, User, Venue } from '../models/index.js';

async function readJson(file) {
  return JSON.parse(await readFile(file, 'utf8'));
}

/** Create the demo accounts if they do not exist yet. */
export async function ensureDefaultAccounts(log = () => {}) {
  for (const acc of config.defaultAccounts) {
    const exists = await User.exists({ usernameKey: acc.username.toLowerCase() });
    if (exists) continue;
    await User.create({
      username: acc.username,
      passwordHash: await bcrypt.hash(acc.password, 10),
      role: acc.role,
    });
    log(`  created ${acc.role} account "${acc.username}"`);
  }
}

/**
 * Rebuild the dataset collections from the raw files.
 * - venues/events are replaced by the processed records;
 * - comments and bookings (which point at venues/events) are cleared;
 * - user accounts are kept, but their favourites are reset;
 * - with { fresh: true } every user and session is removed too.
 */
export async function importDataset({ fresh = false, log = console.log } = {}) {
  const activityFile = path.join(config.rawDataDir, 'activity-prog.json');
  const geoFile = path.join(config.rawDataDir, 'sports-centres.geojson');
  log(`Reading ${path.relative(process.cwd(), activityFile)} and ${path.relative(process.cwd(), geoFile)} ...`);
  const [activities, geojson, selection] = await Promise.all([
    readJson(activityFile),
    readJson(geoFile),
    readJson(config.selectionFile),
  ]);

  const { venues, problems, report } = buildDataset(activities, geojson, selection.venues);
  if (problems.length) {
    throw new Error(`Pre-processing failed:\n  - ${problems.join('\n  - ')}`);
  }

  log(`Feed: ${report.activityRecords} activities at ${report.feedVenueNames} venue names; `
    + `GeoJSON: ${report.geojsonFeatures} sports centres.`);
  log(`Matched by English name (EN_VENUE = NameEN): ${report.matchedVenueNames} venues, `
    + `${report.matchedActivities} activities.`);

  await Promise.all([Booking.deleteMany({}), Comment.deleteMany({}), Event.deleteMany({}), Venue.deleteMany({})]);
  if (fresh) {
    await User.deleteMany({});
    await mongoose.connection.db.collection('sessions').deleteMany({}).catch(() => {});
    log('  --fresh: removed all user accounts and sessions');
  } else {
    await User.updateMany({}, { $set: { favourites: [] } });
  }

  for (const { venue, events } of venues) {
    const doc = await Venue.create(venue);
    await Event.insertMany(events.map((e) => ({ ...e, venue: doc._id, origin: 'feed' })));
  }
  await Promise.all([Venue.syncIndexes(), Event.syncIndexes(), Comment.syncIndexes(), Booking.syncIndexes(), User.syncIndexes()]);
  await ensureDefaultAccounts(log);

  const now = new Date();
  await Meta.findOneAndUpdate(
    { key: 'dataset' },
    {
      $set: {
        importedAt: now,
        lastModifiedAt: now,
        lastModifiedBy: 'import script',
        lastChange: 'Imported LCSD open data',
        report: {
          ...report,
          sources: {
            activityFeed: 'https://data.smartplay.lcsd.gov.hk/rest/cms/api/v1/publ/contents/open-data/activity-prog/file',
            sportsCentres: 'https://portal.csdi.gov.hk/csdi-webpage/file-api?dataset_id=lcsd_rcd_1629267205215_31341&format=geojson&layer_name=SC',
          },
        },
      },
    },
    { upsert: true, new: true },
  );

  log('Selected venues:');
  for (const v of report.perVenue) log(`  ${String(v.events).padStart(3)}  ${v.name} (${v.district})`);
  log(`Stored ${report.selectedVenues} venues and ${report.selectedEvents} events `
    + `(${report.constructedDescriptions} descriptions built from structured fields because EN_NOTES was empty).`);
  return report;
}

/** Record that an admin changed venue or event data ("last updated" in the UI). */
export async function touchDataset(username, change) {
  return Meta.findOneAndUpdate(
    { key: 'dataset' },
    { $set: { lastModifiedAt: new Date(), lastModifiedBy: username, lastChange: change } },
    { upsert: true, new: true },
  ).lean();
}
