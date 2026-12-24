/*
 * server/lib/errors.js
 * A small error type so route handlers can `throw httpError(404, ...)` and the
 * central error handler turns it into { error: { code, message } } JSON.
 */
export class HttpError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const httpError = (status, code, message, details) => new HttpError(status, code, message, details);

/** Wrap an async route so rejected promises reach Express's error handler. */
export const asyncRoute = (fn) => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};
