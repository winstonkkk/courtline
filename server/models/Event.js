/*
 * server/models/Event.js
 * One recreation or sports activity.
 * Holds the five required fields (title, venue, date/time, description,
 * presenter) plus the extra feed fields used by filters, bookings and
 * recommendations.
 */
import mongoose from 'mongoose';
import { CATEGORIES, DAY_ORDER } from '../../scripts/lib/preprocess.js';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

const eventSchema = new mongoose.Schema(
  {
    activityNo: { type: String, required: true, unique: true, trim: true, maxlength: 40 },
    title: { type: String, required: true, trim: true, minlength: 3, maxlength: 160 },
    venue: { type: mongoose.Schema.Types.ObjectId, ref: 'Venue', required: true, index: true },
    activityType: { type: String, trim: true, maxlength: 120, default: '' },
    category: { type: String, enum: CATEGORIES, default: 'leisure', index: true },
    // Date/time: ISO date strings avoid time-zone shifts; times are HH:mm (HKT).
    startDate: { type: String, required: true, match: DATE, index: true },
    endDate: { type: String, required: true, match: DATE },
    startTime: { type: String, required: true, match: TIME },
    endTime: { type: String, required: true, match: TIME },
    days: [{ type: String, enum: DAY_ORDER }],
    excludedDates: [{ type: String, match: DATE }],
    daysText: { type: String, trim: true, maxlength: 300, default: '' },
    description: { type: String, required: true, trim: true, maxlength: 4000 },
    descriptionSource: { type: String, enum: ['notes', 'constructed', 'admin'], default: 'notes' },
    presenter: { type: String, required: true, trim: true, maxlength: 160 },
    targetGroup: { type: String, trim: true, maxlength: 200, default: 'General' },
    minAge: { type: Number, min: 0, max: 120, default: 0 },
    maxAge: { type: Number, min: 0, max: 120, default: null },
    fee: { type: Number, min: 0, max: 100000, default: 0 },
    quota: { type: Number, min: 0, max: 100000, default: 0 },
    placesLeft: { type: Number, min: 0, max: 100000, default: 0 },
    enrolMethod: { type: String, enum: ['BALLOT', 'FCFS', 'WALKIN', null], default: null },
    enrolStart: { type: String, match: DATE, default: null },
    enrolEnd: { type: String, match: DATE, default: null },
    ballotStart: { type: String, match: DATE, default: null },
    ballotEnd: { type: String, match: DATE, default: null },
    url: { type: String, trim: true, maxlength: 400, default: null },
    organiserDistrict: { type: String, trim: true, maxlength: 80, default: null },
    origin: { type: String, enum: ['feed', 'admin'], default: 'feed' },
    // Extra features: likes and bookings made inside this app.
    likedBy: { type: [mongoose.Schema.Types.ObjectId], ref: 'User', default: [], select: false },
    likeCount: { type: Number, min: 0, default: 0, index: true },
    bookedCount: { type: Number, min: 0, default: 0 },
  },
  { timestamps: true },
);

eventSchema.pre('validate', function checkRanges(next) {
  if (this.startDate && this.endDate && this.endDate < this.startDate) {
    this.invalidate('endDate', 'End date must be on or after the start date.');
  }
  if (this.startTime && this.endTime && this.endTime <= this.startTime) {
    this.invalidate('endTime', 'End time must be later than the start time.');
  }
  if (this.maxAge !== null && this.maxAge !== undefined && this.maxAge < this.minAge) {
    this.invalidate('maxAge', 'Maximum age must not be below the minimum age.');
  }
  next();
});

export const Event = mongoose.model('Event', eventSchema);
