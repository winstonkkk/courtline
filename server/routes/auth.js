/*
 * server/routes/auth.js
 * Sign in, sign out and "who am I". Users and admins sign in with the same
 * endpoint; choosing "Admin" on the form additionally requires the admin role.
 */
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { User } from '../models/index.js';
import { asyncRoute, httpError } from '../lib/errors.js';
import { validate } from '../middleware/validate.js';
import { loginLimiter } from '../middleware/security.js';
import { publicUser } from '../middleware/auth.js';
import { config } from '../config.js';

const router = Router();

// Compared against when the username does not exist, so a wrong username and
// a wrong password take the same time (no user enumeration by timing).
const DUMMY_HASH = bcrypt.hashSync('courtline-dummy-password', 10);

const loginSchema = z.object({
  username: z.string().trim().min(1, 'Enter your username.').max(64),
  password: z.string().min(1, 'Enter your password.').max(128),
  mode: z.enum(['user', 'admin']).default('user'),
}).strict();

const regenerate = (session) => new Promise((resolve, reject) => {
  session.regenerate((err) => (err ? reject(err) : resolve()));
});

router.post('/login', loginLimiter, validate(loginSchema), asyncRoute(async (req, res) => {
  const { username, password, mode } = req.body;
  const user = await User.findOne({ usernameKey: username.toLowerCase() }).select('+passwordHash');
  const ok = await bcrypt.compare(password, user ? user.passwordHash : DUMMY_HASH);
  if (!user || !ok) throw httpError(401, 'invalid_credentials', 'Incorrect username or password.');
  if (mode === 'admin' && user.role !== 'admin') {
    throw httpError(403, 'not_admin', 'This account does not have admin access. Choose "User" to sign in.');
  }
  await regenerate(req.session); // new session id on login: prevents session fixation
  req.session.userId = String(user._id);
  req.session.cookie.maxAge = config.sessionMaxAgeMs;
  user.lastLoginAt = new Date();
  await user.save();
  res.json({ user: publicUser(user.toObject()) });
}));

router.post('/logout', (req, res, next) => {
  if (!req.session) return res.status(204).end();
  return req.session.destroy((err) => {
    if (err) return next(err);
    res.clearCookie('courtline.sid', { path: '/', httpOnly: true, sameSite: 'lax' });
    return res.status(204).end();
  });
});

router.get('/me', (req, res) => {
  res.json({ user: publicUser(req.user) });
});

export default router;
