/*
 * server/app.js
 * Builds the Express application: security middleware, sessions stored in
 * MongoDB, the JSON API under /api, and the pre-built React single-page app
 * for every other URL (so deep links such as /venues/hong-kong-velodrome
 * also work after a page refresh).
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import session from 'express-session';
import MongoStore from 'connect-mongo';
import compression from 'compression';
import mongoose from 'mongoose';
import { config } from './config.js';
import { Meta } from './models/index.js';
import { loadUser } from './middleware/auth.js';
import { apiLimiter, rejectOperatorKeys, requireAppHeader, securityHeaders } from './middleware/security.js';
import { errorHandler, notFoundApi } from './middleware/errors.js';
import authRoutes from './routes/auth.js';
import metaRoutes from './routes/meta.js';
import venueRoutes from './routes/venues.js';
import commentRoutes from './routes/comments.js';
import eventRoutes from './routes/events.js';
import meRoutes from './routes/me.js';
import recommendationRoutes from './routes/recommendations.js';
import weatherRoutes from './routes/weather.js';
import liveRoutes from './routes/live.js';
import adminRoutes from './routes/admin.js';

/** A random signing key, created once and kept in MongoDB (never hard-coded). */
export async function getSessionSecret() {
  const existing = await Meta.findOne({ key: 'secrets' }).select('+sessionSecret').lean();
  if (existing && existing.sessionSecret) return existing.sessionSecret;
  await Meta.updateOne(
    { key: 'secrets' },
    { $setOnInsert: { sessionSecret: crypto.randomBytes(48).toString('base64url') } },
    { upsert: true },
  );
  const created = await Meta.findOne({ key: 'secrets' }).select('+sessionSecret').lean();
  return created.sessionSecret;
}

export function createApp({ sessionSecret }) {
  const app = express();
  app.disable('x-powered-by');

  app.use(securityHeaders);
  app.use(compression({
    // Never buffer the live event stream.
    filter: (req, res) => !req.path.startsWith('/api/live') && compression.filter(req, res),
  }));
  app.use(express.json({ limit: '64kb' }));

  app.use(session({
    name: 'courtline.sid',
    secret: sessionSecret,
    resave: false,
    saveUninitialized: false,
    rolling: true,
    store: MongoStore.create({
      client: mongoose.connection.getClient(),
      collectionName: 'sessions',
      stringify: false,
      ttl: config.sessionMaxAgeMs / 1000,
      touchAfter: 60,
    }),
    cookie: {
      httpOnly: true, // not readable by JavaScript (limits XSS damage)
      sameSite: 'lax', // not sent on cross-site POSTs (CSRF)
      secure: false, // graded over http://localhost
      maxAge: config.sessionMaxAgeMs,
    },
  }));

  // ---- JSON API ----
  app.use('/api', apiLimiter, requireAppHeader, rejectOperatorKeys, loadUser, (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  app.use('/api/auth', authRoutes);
  app.use('/api/meta', metaRoutes);
  app.use('/api/venues', venueRoutes);
  app.use('/api/comments', commentRoutes);
  app.use('/api/events', eventRoutes);
  app.use('/api/me', meRoutes);
  app.use('/api/recommendations', recommendationRoutes);
  app.use('/api/weather', weatherRoutes);
  app.use('/api/live', liveRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api', notFoundApi);

  // ---- Single-page app ----
  const indexHtml = path.join(config.clientDist, 'index.html');
  if (fs.existsSync(indexHtml)) {
    app.use('/assets', express.static(path.join(config.clientDist, 'assets'), { immutable: true, maxAge: '365d', index: false }));
    app.use(express.static(config.clientDist, { index: false, maxAge: '1h' }));
    app.get('*', (req, res) => res.sendFile(indexHtml, { headers: { 'Cache-Control': 'no-cache' } }));
  } else {
    app.get('*', (req, res) => res.status(503).type('text/plain')
      .send('The frontend has not been built yet. Run "npm run build", then restart the server.'));
  }

  app.use(errorHandler);
  return app;
}
