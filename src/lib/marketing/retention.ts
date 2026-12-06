import type { AppleSubscriberReport } from '../appleSubscriberTypes';
import { subscriptionPlan } from '../subscriptionPlan';

const empty = (plan: 'monthly' | 'yearly') => ({ plan, active: 0, grace: 0, retry: 0, expired: 0, revoked: 0,
  autoRenewOn: 0, autoRenewOff: 0, autoRenewUnknown: 0, endingSoon: 0 });
export type RetentionSnapshot = ReturnType<typeof retentionSnapshot>;

// Current status only: it must never be interpreted as historical cohort retention.
export function retentionSnapshot(report: AppleSubscriberReport, eligibleIds: Set<string>) {
  const groups = [empty('monthly'), empty('yearly')];
  let reviewedAccounts = 0;
  let confirmedAccounts = 0;
  let excludedAccounts = 0;
  let unsupportedSubscriptions = 0;
  const seen = new Set<string>();
  for (const account of report.subscribers) {
    if (!eligibleIds.has(account.id)) { excludedAccounts++; continue; }
    if (account.conflict || account.unavailablePurchases || !account.subscriptions.length) { reviewedAccounts++; continue; }
    confirmedAccounts++;
    for (const sub of account.subscriptions) {
      if (seen.has(sub.originalTransactionId)) continue;
      seen.add(sub.originalTransactionId);
      const group = groups.find(row => row.plan === subscriptionPlan(sub.productId));
      if (!group) { unsupportedSubscriptions++; continue; }
      const status = { Active: 'active', 'Grace period': 'grace', 'Billing retry': 'retry', Expired: 'expired', Revoked: 'revoked' } as const;
      group[status[sub.status]]++;
      if (sub.status === 'Active' || sub.status === 'Grace period') {
        group[sub.autoRenewEnabled === true ? 'autoRenewOn' : sub.autoRenewEnabled === false ? 'autoRenewOff' : 'autoRenewUnknown']++;
        if (sub.expiresAt !== null && sub.expiresAt > report.checkedAt && sub.expiresAt <= report.checkedAt + 30 * 86400000) group.endingSoon++;
      }
    }
  }
  return { checkedAt: report.checkedAt, environment: report.environment, groups,
    reviewedAccounts, confirmedAccounts, excludedAccounts, unsupportedSubscriptions };
}
