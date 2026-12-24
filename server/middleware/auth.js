/*
 * server/middleware/auth.js
 * Authentication (who are you?) and authorisation (what may you do?).
 * The session cookie only carries a random session id; the user id lives in
 * the server-side session stored in MongoDB. On every request we re-load the
 * user, so deleted users are signed out immediately and roles cannot be
 * forged on the client.
 */
import mongoose from 'mongoose';
import { User } from '../models/index.js';
import { httpError } from '../lib/errors.js';

export async function loadUser(req, res, next) {
  try {
    const id = req.session && req.session.userId;
    if (!id || !mongoose.isValidObjectId(id)) return next();
    const user = await User.findById(id).lean();
    if (!user) {
      // The account was deleted by an admin: end this session.
      req.session.destroy(() => next());
      return undefined;
    }
    req.user = user;
    return next();
  } catch (err) {
    return next(err);
  }
}

export function requireAuth(req, res, next) {
  if (!req.user) return next(httpError(401, 'auth_required', 'Please sign in to continue.'));
  return next();
}

export function requireAdmin(req, res, next) {
  if (!req.user) return next(httpError(401, 'auth_required', 'Please sign in to continue.'));
  if (req.user.role !== 'admin') return next(httpError(403, 'admin_only', 'This action needs an admin account.'));
  return next();
}

/** The user object we are happy to send to the browser (never the hash). */
export function publicUser(user) {
  if (!user) return null;
  return {
    id: String(user._id),
    username: user.username,
    role: user.role,
    favourites: (user.favourites || []).map(String),
    preferences: {
      language: (user.preferences && user.preferences.language) || 'en',
      home: (user.preferences && user.preferences.home) || null,
      recommend: (user.preferences && user.preferences.recommend) || null,
    },
    createdAt: user.createdAt,
  };
}
