/*
 * server/models/User.js
 * Users and admins share one collection; `role` decides what they may do.
 * Passwords are stored only as bcrypt hashes (select:false keeps the hash
 * out of every query result unless explicitly requested).
 */
import mongoose from 'mongoose';

const homeSchema = new mongoose.Schema(
  {
    label: { type: String, trim: true, maxlength: 60 },
    latitude: { type: Number, min: -90, max: 90 },
    longitude: { type: Number, min: -180, max: 180 },
  },
  { _id: false },
);

const preferencesSchema = new mongoose.Schema(
  {
    language: { type: String, enum: ['en', 'zh'], default: 'en' },
    home: { type: homeSchema, default: null },
    // Last answers to the "For you" form, so it is pre-filled next time.
    recommend: { type: mongoose.Schema.Types.Mixed, default: null },
  },
  { _id: false },
);

export const USERNAME_PATTERN = /^[A-Za-z0-9_.-]+$/;

const userSchema = new mongoose.Schema(
  {
    username: {
      type: String,
      required: true,
      trim: true,
      minlength: 3,
      maxlength: 24,
      match: USERNAME_PATTERN,
    },
    // Lower-case copy so "Alice" and "alice" cannot both exist.
    usernameKey: { type: String, required: true, unique: true },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ['user', 'admin'], default: 'user', index: true },
    favourites: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Venue' }],
    preferences: { type: preferencesSchema, default: () => ({}) },
    lastLoginAt: { type: Date, default: null },
  },
  { timestamps: true },
);

userSchema.pre('validate', function setKey(next) {
  if (this.username) this.usernameKey = this.username.toLowerCase();
  next();
});

export const User = mongoose.model('User', userSchema);
