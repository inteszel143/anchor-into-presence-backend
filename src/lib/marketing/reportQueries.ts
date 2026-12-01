import type { PipelineStage } from 'mongoose';
import type { DateRange } from './report';

export function reportBounds(range: DateRange) {
  return { start: Date.parse(`${range.start}T00:00:00Z`), endExclusive: Date.parse(`${range.end}T00:00:00Z`) + 86400000 };
}
export function registrationFilter(range: DateRange) {
  const { start, endExclusive } = reportBounds(range);
  return { isVerified: true, isTestAccount: { $ne: true }, deletionPending: { $ne: true }, createdAt: { $gte: new Date(start), $lt: new Date(endExclusive) } };
}
export function paymentReportPipeline(range: DateRange, userCollection: string): PipelineStage[] {
  const { start, endExclusive } = reportBounds(range);
  return [
    { $match: { production: true, purchasedAt: { $gte: start, $lt: endExclusive },
      value: { $gt: 0, $lt: Number.MAX_VALUE }, currency: /^[A-Z]{3}$/,
      platform: { $in: ['ios', 'android'] }, plan: { $in: ['monthly', 'yearly'] },
      renewal: { $type: 'bool' }, userId: { $type: 'objectId' } } },
    // Do not filter on AdPayment.state: it describes Meta delivery, not whether
    // a purchase was verified. Consent-declined/excluded payments are still real.
    { $lookup: { from: userCollection, localField: 'userId', foreignField: '_id', as: 'owner',
      pipeline: [{ $project: { isTestAccount: 1, deletionPending: 1 } }] } },
    { $match: { 'owner.0': { $exists: true }, 'owner.isTestAccount': { $ne: true }, 'owner.deletionPending': { $ne: true } } },
    { $facet: {
      summary: [
        { $group: { _id: '$userId', payments: { $sum: 1 }, initialPayments: { $sum: { $cond: ['$renewal', 0, 1] } },
          renewalPayments: { $sum: { $cond: ['$renewal', 1, 0] } }, latestPaymentAt: { $max: '$purchasedAt' } } },
        { $group: { _id: null, payingAccounts: { $sum: 1 }, payments: { $sum: '$payments' },
          initialPayments: { $sum: '$initialPayments' }, renewalPayments: { $sum: '$renewalPayments' }, latestPaymentAt: { $max: '$latestPaymentAt' } } },
        { $project: { _id: 0 } },
      ],
      groups: [
        { $group: { _id: { store: '$platform', plan: '$plan', currency: '$currency', renewal: '$renewal' },
          payments: { $sum: 1 }, gross: { $sum: { $toDecimal: '$value' } } } },
        { $project: { _id: 0, store: '$_id.store', plan: '$_id.plan', currency: '$_id.currency', renewal: '$_id.renewal', payments: 1, gross: { $toString: '$gross' } } },
        { $sort: { currency: 1, store: 1, plan: 1, renewal: 1 } },
      ],
    } },
  ];
}
