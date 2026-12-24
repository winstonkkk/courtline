/*
 * server/routes/meta.js
 * "Last updated" information shown in the app header.
 */
import { Router } from 'express';
import { Event, Meta, Venue } from '../models/index.js';
import { asyncRoute } from '../lib/errors.js';
import { requireAuth } from '../middleware/auth.js';
import { config } from '../config.js';
import { onlineCount } from '../services/live.js';

const router = Router();

export async function datasetMeta() {
  const [meta, venues, events] = await Promise.all([
    Meta.findOne({ key: 'dataset' }).lean(),
    Venue.countDocuments(),
    Event.countDocuments(),
  ]);
  return {
    importedAt: meta ? meta.importedAt : null,
    lastUpdated: meta ? meta.lastModifiedAt || meta.importedAt : null,
    lastModifiedBy: meta ? meta.lastModifiedBy : null,
    lastChange: meta ? meta.lastChange : null,
    counts: { venues, events },
    sources: meta && meta.report ? meta.report.sources : null,
  };
}

router.get('/', requireAuth, asyncRoute(async (req, res) => {
  res.json({ ...(await datasetMeta()), defaultHome: config.defaultHome, online: onlineCount() });
}));

export default router;
