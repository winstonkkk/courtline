/*
 * server/models/Meta.js
 * Key/value documents: "dataset" records when the data was imported and when
 * an admin last changed it (shown in the app); "secrets" stores the random
 * session-signing key generated on first start, so no secret is hard-coded.
 */
import mongoose from 'mongoose';

const metaSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true },
    importedAt: { type: Date, default: null },
    lastModifiedAt: { type: Date, default: null },
    lastModifiedBy: { type: String, default: null },
    lastChange: { type: String, default: null },
    report: { type: mongoose.Schema.Types.Mixed, default: null },
    sessionSecret: { type: String, default: null, select: false },
  },
  { timestamps: true },
);

export const Meta = mongoose.model('Meta', metaSchema);
