/*
 * server/routes/weather.js
 */
import { Router } from 'express';
import { z } from 'zod';
import { asyncRoute, httpError } from '../lib/errors.js';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { weatherForDistrict } from '../services/weather.js';
import { DISTRICTS } from '../../scripts/lib/preprocess.js';

const router = Router();

router.get('/', requireAuth, validate(z.object({ district: z.enum(DISTRICTS) }), 'query'), asyncRoute(async (req, res) => {
  try {
    res.set('Cache-Control', 'private, max-age=300');
    res.json(await weatherForDistrict(req.validQuery.district));
  } catch (err) {
    throw httpError(503, 'weather_unavailable', 'Live weather is unavailable right now.');
  }
}));

export default router;
