/*
 * scripts/import-data.js
 * `npm run import`          pre-process data/raw/* and (re)build the venue
 *                           and event collections in MongoDB.
 * `npm run import -- --fresh` also removes all user accounts and sessions,
 *                           then recreates the demo accounts.
 */
import mongoose from 'mongoose';
import { connectDb, explainDbError } from '../server/db.js';
import { importDataset } from '../server/services/importer.js';
import { config } from '../server/config.js';

const fresh = process.argv.includes('--fresh');

try {
  await connectDb();
} catch (err) {
  console.error(explainDbError());
  process.exit(1);
}

try {
  console.log(`Importing into ${config.mongoUri}${fresh ? ' (fresh start)' : ''}`);
  await importDataset({ fresh });
  console.log('\nDone. Start the app with: npm start');
} catch (err) {
  console.error(`\nImport failed: ${err.message}`);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
