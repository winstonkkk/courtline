/*
 * server/models/Venue.js
 * A location (sports centre). Fields include name, district,
 * latitude and longitude. A GeoJSON `location` point is kept in sync for a
 * 2dsphere index, plus extra details taken from the official GeoJSON.
 */
import mongoose from 'mongoose';
import { DISTRICTS, REGIONS, regionOf } from '../../scripts/lib/preprocess.js';

// Generous bounding box of Hong Kong, used to reject typos in admin edits.
export const HK_BOUNDS = { minLat: 22.1, maxLat: 22.6, minLng: 113.8, maxLng: 114.5 };

const venueSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 3, maxlength: 120, unique: true },
    slug: { type: String, required: true, unique: true },
    district: { type: String, required: true, enum: DISTRICTS },
    region: { type: String, enum: REGIONS },
    latitude: { type: Number, required: true, min: HK_BOUNDS.minLat, max: HK_BOUNDS.maxLat },
    longitude: { type: Number, required: true, min: HK_BOUNDS.minLng, max: HK_BOUNDS.maxLng },
    location: {
      type: { type: String, enum: ['Point'], default: 'Point' },
      coordinates: { type: [Number], default: undefined },
    },
    address: { type: String, trim: true, maxlength: 300, default: null },
    facilities: [{ type: String, trim: true, maxlength: 80 }],
    openingHours: { type: String, trim: true, maxlength: 500, default: null },
    phone: { type: String, trim: true, maxlength: 40, default: null },
    email: { type: String, trim: true, maxlength: 120, default: null },
    website: { type: String, trim: true, maxlength: 300, default: null },
    source: { type: mongoose.Schema.Types.Mixed, default: null },
  },
  { timestamps: true },
);

venueSchema.index({ location: '2dsphere' });

venueSchema.pre('validate', function derive(next) {
  this.region = regionOf(this.district);
  if (Number.isFinite(this.latitude) && Number.isFinite(this.longitude)) {
    this.location = { type: 'Point', coordinates: [this.longitude, this.latitude] };
  }
  next();
});

export const Venue = mongoose.model('Venue', venueSchema);
