import mongoose, { Schema } from 'mongoose';

const schema = new Schema({
  key: { type: String, required: true, unique: true },
  name: { type: String, required: true, maxlength: 120 },
  destination: { type: String, required: true },
  url: { type: String, required: true },
  channel: { type: String, required: true, enum: ['email', 'ambassador', 'organic_social', 'paid', 'website', 'other'] },
  source: { type: String, required: true },
  campaign: { type: String, required: true },
  content: { type: String, default: '' },
}, { timestamps: true });
schema.index({ createdAt: -1, _id: -1 });
export const MarketingLink = mongoose.models.marketing_link || mongoose.model('marketing_link', schema);
