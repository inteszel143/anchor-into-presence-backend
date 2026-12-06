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
      metaDelivery: [
        { $group: { _id: { store: '$platform', state: { $cond: [
          { $in: ['$state', ['sent', 'pending', 'sending', 'excluded', 'review', 'uncertain']] }, '$state', 'unknown'] } },
          initial: { $sum: { $cond: ['$renewal', 0, 1] } }, renewals: { $sum: { $cond: ['$renewal', 1, 0] } }, total: { $sum: 1 },
          latestAcceptedAt: { $max: { $cond: [{ $eq: ['$state', 'sent'] }, '$metaAcceptedAt', null] } } } },
        { $project: { _id: 0, store: '$_id.store', state: '$_id.state', initial: 1, renewals: 1, total: 1, latestAcceptedAt: 1 } },
      ],
      summary: [
        { $group: { _id: '$userId', payments: { $sum: 1 }, initialPayments: { $sum: { $cond: ['$renewal', 0, 1] } },
          renewalPayments: { $sum: { $cond: ['$renewal', 1, 0] } }, latestPaymentAt: { $max: '$purchasedAt' } } },
        { $group: { _id: null, payingAccounts: { $sum: 1 }, payments: { $sum: '$payments' },
          renewingAccounts: { $sum: { $cond: [{ $gt: ['$renewalPayments', 0] }, 1, 0] } },
          initialPayments: { $sum: '$initialPayments' }, renewalPayments: { $sum: '$renewalPayments' }, latestPaymentAt: { $max: '$latestPaymentAt' } } },
        { $project: { _id: 0 } },
      ],
      groups: [
        { $group: { _id: { store: '$platform', plan: '$plan', currency: '$currency', renewal: '$renewal',
          pricing: { $cond: [{ $in: ['$pricing', ['promotional', 'full_price']] }, '$pricing', 'unknown'] } },
          payments: { $sum: 1 }, gross: { $sum: { $toDecimal: '$value' } } } },
        { $project: { _id: 0, store: '$_id.store', plan: '$_id.plan', currency: '$_id.currency', renewal: '$_id.renewal', pricing: '$_id.pricing', payments: 1, gross: { $toString: '$gross' } } },
        { $sort: { currency: 1, store: 1, plan: 1, renewal: 1 } },
      ],
    } },
  ];
}
