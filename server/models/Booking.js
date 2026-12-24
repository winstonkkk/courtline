/*
 * server/models/Booking.js
 * Extra feature: a place reserved by a user for an event. The unique index
 * makes double-booking impossible even under concurrent requests.
 */
import mongoose from 'mongoose';

const bookingSchema = new mongoose.Schema(
  {
    event: { type: mongoose.Schema.Types.ObjectId, ref: 'Event', required: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    venue: { type: mongoose.Schema.Types.ObjectId, ref: 'Venue', required: true },
  },
  { timestamps: true },
);

bookingSchema.index({ event: 1, user: 1 }, { unique: true });

export const Booking = mongoose.model('Booking', bookingSchema);
