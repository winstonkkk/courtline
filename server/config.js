/*
 * server/config.js
 * Central configuration for local development (Node.js 18.17.0 + a local MongoDB 8.0.13 on port 27017), so no
 * .env file or extra tool is needed.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = path.resolve(here, '..');

export const config = {
  port: Number(process.env.PORT) || 3000,
  // 127.0.0.1 rather than "localhost": Node 18 may resolve localhost to ::1,
  // while a default MongoDB install only listens on IPv4.
  mongoUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/courtline',
  rawDataDir: path.join(ROOT_DIR, 'data', 'raw'),
  selectionFile: path.join(ROOT_DIR, 'data', 'selected-venues.json'),
  clientDist: path.join(ROOT_DIR, 'client', 'dist'),
  sessionMaxAgeMs: 1000 * 60 * 60 * 8, // 8 hours
  timezone: 'Asia/Hong_Kong',
  // Demo accounts created by the import script (see README.md).
  defaultAccounts: [
    { username: 'admin', password: 'demo-admin', role: 'admin' },
    { username: 'user1', password: 'demo-user', role: 'user' },
    { username: 'user2', password: 'demo-user', role: 'user' },
  ],
  // Default reference point for distances: CUHK (University MTR station).
  defaultHome: { label: 'CUHK', latitude: 22.4136, longitude: 114.2101 },
};
