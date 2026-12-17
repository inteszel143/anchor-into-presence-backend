import mongoose, { Schema } from 'mongoose';

// A random per-page nonce is used only to deduplicate consented browser events.
// No IP, user agent, account ID, device ID or purchase information is stored.
const schema = new Schema({
  _id: { type: String, required: true },
  linkId: { type: Schema.Types.ObjectId, required: true },
  visitedAt: Date,
  appStoreAt: Date,
  googlePlayAt: Date,
  withdrawn: Boolean,
  expiresAt: { type: Date, required: true },
}, { versionKey: false });
schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
schema.index({ linkId: 1, visitedAt: 1 });
export const MarketingVisit = mongoose.models.marketing_visit || mongoose.model('marketing_visit', schema);
