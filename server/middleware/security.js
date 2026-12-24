/*
 * server/middleware/security.js
 * Defence-in-depth helpers (Lecture 16: validate, escape, sanitise; enforce
 * same-site requests).
 */
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { httpError } from '../lib/errors.js';

/** Security headers including a strict Content Security Policy. */
export const securityHeaders = helmet({
  contentSecurityPolicy: {
    useDefaults: true,
    directives: {
      'default-src': ["'self'"],
      'script-src': ["'self'"],
      'style-src': ["'self'", "'unsafe-inline'"],
      // Map tiles come from OpenStreetMap; everything else is our own origin.
      'img-src': ["'self'", 'data:', 'blob:', 'https://tile.openstreetmap.org'],
      'font-src': ["'self'", 'data:'],
      'connect-src': ["'self'"],
      'frame-ancestors': ["'none'"],
      'object-src': ["'none'"],
      'base-uri': ["'self'"],
      'form-action': ["'self'"],
      // The app is served over http://localhost in local development.
      'upgrade-insecure-requests': null,
    },
  },
  crossOriginEmbedderPolicy: false,
  strictTransportSecurity: false,
  // Other sites get only our origin, never the path. OpenStreetMap's tile policy
  // needs that Referer on tile requests from a web page.
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
});

/**
 * CSRF protection: state-changing API calls must carry a custom header.
 * Browsers cannot add custom headers to cross-site requests without a CORS
 * pre-flight, and this server never allows CORS. Together with the
 * SameSite=Lax session cookie this blocks cross-site request forgery.
 */
export function requireAppHeader(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (req.get('X-Requested-With') !== 'Courtline') {
    return next(httpError(403, 'csrf', 'Request rejected: missing application header.'));
  }
  return next();
}

function hasOperatorKey(value, depth = 0) {
  if (depth > 6 || value === null || typeof value !== 'object') return false;
  if (Array.isArray(value)) return value.some((v) => hasOperatorKey(v, depth + 1));
  return Object.keys(value).some((k) => k.startsWith('$') || k.includes('.') || hasOperatorKey(value[k], depth + 1));
}

/** Reject NoSQL-injection payloads such as {"username": {"$ne": null}}. */
export function rejectOperatorKeys(req, res, next) {
  if (hasOperatorKey(req.body) || hasOperatorKey(req.query) || hasOperatorKey(req.params)) {
    return next(httpError(400, 'bad_input', 'Request contains forbidden characters in field names.'));
  }
  return next();
}

/** Brute-force protection: only failed sign-ins count towards the limit. */
export const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: (req, res, next) => next(httpError(429, 'too_many_attempts',
    'Too many failed sign-in attempts. Please wait 15 minutes and try again.')),
});

/** A generous general limit for the whole API. */
export const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 600,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: (req, res, next) => next(httpError(429, 'rate_limited', 'Too many requests. Please slow down.')),
});
