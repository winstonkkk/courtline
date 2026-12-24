/*
 * server/routes/comments.js
 * Authors can delete their own comments; admins can moderate any comment.
 */
import { Router } from 'express';
import { Comment } from '../models/index.js';
import { asyncRoute, httpError } from '../lib/errors.js';
import { requireAuth } from '../middleware/auth.js';
import { assertObjectId } from '../middleware/validate.js';
import { broadcast } from '../services/live.js';

const router = Router();

router.delete('/:id', requireAuth, asyncRoute(async (req, res) => {
  assertObjectId(req.params.id, 'comment');
  const comment = await Comment.findById(req.params.id).lean();
  if (!comment) throw httpError(404, 'not_found', 'That comment no longer exists.');
  const isOwner = String(comment.user) === String(req.user._id);
  if (!isOwner && req.user.role !== 'admin') {
    throw httpError(403, 'forbidden', 'You can only delete your own comments.');
  }
  await Comment.deleteOne({ _id: comment._id });
  broadcast('comment:deleted', { venueId: String(comment.venue), commentId: String(comment._id) });
  res.status(204).end();
}));

export default router;
