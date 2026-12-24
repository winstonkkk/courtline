/*
 * server/routes/live.js - the Server-Sent Events stream (extra feature).
 */
import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { addClient } from '../services/live.js';

const router = Router();
router.get('/', requireAuth, (req, res) => addClient(req, res, req.user));
export default router;
