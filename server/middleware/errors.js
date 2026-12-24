/*
 * server/middleware/errors.js
 * One place that turns any thrown error into a JSON response. Internal
 * details are logged on the server but never sent to the browser.
 */
import mongoose from 'mongoose';
import { HttpError } from '../lib/errors.js';

export function notFoundApi(req, res) {
  res.status(404).json({ error: { code: 'not_found', message: 'No such API endpoint.' } });
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: { code: err.code, message: err.message, details: err.details } });
  }
  if (err instanceof mongoose.Error.ValidationError) {
    const details = Object.values(err.errors).map((e) => ({ field: e.path, message: e.message }));
    return res.status(400).json({ error: { code: 'validation', message: details[0] ? details[0].message : 'Invalid data.', details } });
  }
  if (err instanceof mongoose.Error.CastError) {
    return res.status(400).json({ error: { code: 'bad_input', message: `Invalid value for ${err.path}.` } });
  }
  if (err && err.code === 11000) {
    const raw = Object.keys(err.keyPattern || {})[0] || 'value';
    const field = raw === 'usernameKey' ? 'username' : raw;
    return res.status(409).json({ error: { code: 'duplicate', message: `That ${field} is already taken.`, field } });
  }
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: { code: 'bad_json', message: 'The request body is not valid JSON.' } });
  }
  if (err && err.type === 'entity.too.large') {
    return res.status(413).json({ error: { code: 'too_large', message: 'The request is too large.' } });
  }
  console.error('[error]', err);
  return res.status(500).json({ error: { code: 'server_error', message: 'Something went wrong on the server. Please try again.' } });
}
