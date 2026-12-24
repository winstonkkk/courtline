/*
 * server/db.js - connect Mongoose to the local MongoDB server.
 */
import mongoose from 'mongoose';
import { config } from './config.js';

export async function connectDb(uri = config.mongoUri) {
  mongoose.set('strictQuery', true);
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
  return mongoose.connection;
}

export function explainDbError(uri = config.mongoUri) {
  return [
    '',
    `  Cannot connect to MongoDB at ${uri}`,
    '  Please start the MongoDB 8.0 server first (for example, start the "MongoDB"',
    '  Windows service, or run: mongod --dbpath <an empty folder>), then try again.',
    '',
  ].join('\n');
}
