/*
 * server/index.js
 * Entry point for `npm start`. Connects to MongoDB, makes sure the data has
 * been imported, then serves the API and the React app on port 3000.
 */
import mongoose from 'mongoose';
import { config } from './config.js';
import { connectDb, explainDbError } from './db.js';
import { createApp, getSessionSecret } from './app.js';
import { Venue } from './models/index.js';
import { ensureDefaultAccounts, importDataset } from './services/importer.js';

try {
  await connectDb();
} catch (err) {
  console.error(explainDbError());
  process.exit(1);
}

if ((await Venue.estimatedDocumentCount()) === 0) {
  console.log('The database is empty, so the dataset is imported first (same as "npm run import").');
  await importDataset();
} else {
  await ensureDefaultAccounts((line) => console.log(line));
}

const app = createApp({ sessionSecret: await getSessionSecret() });
const server = app.listen(config.port, () => {
  console.log('');
  console.log('  Courtline is running.');
  console.log(`  Open http://localhost:${config.port} in Google Chrome.`);
  console.log(`  Database: ${mongoose.connection.name} on ${mongoose.connection.host}:${mongoose.connection.port}`);
  console.log('  Demo accounts: admin / demo-admin   user1 / demo-user   user2 / demo-user');
  console.log('  Press Ctrl+C to stop.');
  console.log('');
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`\n  Port ${config.port} is already in use. Close the other program or run with PORT=3001.\n`);
  } else {
    console.error(err);
  }
  process.exit(1);
});

const shutdown = () => {
  server.close(() => mongoose.disconnect().finally(() => process.exit(0)));
  setTimeout(() => process.exit(0), 2000).unref();
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
