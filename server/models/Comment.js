/*
 * server/models/Comment.js
 * A user comment on a venue, visible to every signed-in user. The author is
 * a reference, so renaming a user updates every comment automatically.
 */
import mongoose from 'mongoose';

const commentSchema = new mongoose.Schema(
  {
    venue: { type: mongoose.Schema.Types.ObjectId, ref: 'Venue', required: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    body: { type: String, required: true, trim: true, minlength: 1, maxlength: 500 },
  },
  { timestamps: true },
);

commentSchema.index({ venue: 1, createdAt: -1 });

export const Comment = mongoose.model('Comment', commentSchema);
