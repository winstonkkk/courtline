/*
 * server/middleware/validate.js
 * Request validation with zod. Schemas are strict: unknown fields are
 * rejected and every value must have the expected primitive type, so objects
 * smuggled in as values (NoSQL injection) never reach Mongoose.
 */
import mongoose from 'mongoose';
import { z } from 'zod';
import { httpError } from '../lib/errors.js';

export function validate(schema, source = 'body') {
  return (req, res, next) => {
    const result = schema.safeParse(req[source]);
    if (!result.success) {
      const details = result.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message }));
      return next(httpError(400, 'validation', details[0] ? details[0].message : 'Invalid input.', details));
    }
    if (source === 'query') req.validQuery = result.data;
    else req[source] = result.data;
    return next();
  };
}

export const objectId = z.string().refine((v) => mongoose.isValidObjectId(v), 'Invalid id.');

export function assertObjectId(id, what = 'item') {
  if (!mongoose.isValidObjectId(id)) throw httpError(404, 'not_found', `That ${what} does not exist.`);
}
