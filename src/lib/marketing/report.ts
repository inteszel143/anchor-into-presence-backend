export type DateRange = { start: string; end: string };
export type PaymentGroup = { store: 'ios' | 'android'; plan: 'monthly' | 'yearly'; currency: string; renewal: boolean; payments: number; gross: number };
export type MarketingReport = {
  range: DateRange; timezone: 'UTC'; generatedAt: string;
  verifiedRegistrations: number;
  summary: { payments: number; payingAccounts: number; initialPayments: number; renewalPayments: number; latestPaymentAt: string | null };
  groups: PaymentGroup[];
  currencies: string[];
  measurementEnabled: boolean;
  availability: { attribution: false; advertisingReports: false; pricingClassification: false; retention: false; financialAdjustments: false };
};
const DAY = 86400000;
export function dateRangeError(range: DateRange, now = new Date()) {
  const valid = (date: string) => /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date;
  if (!valid(range.start) || !valid(range.end)) return 'Enter a valid start and end date.';
  if (range.start > range.end) return 'End date must be on or after start date.';
  if (range.end > now.toISOString().slice(0, 10)) return 'End date cannot be in the future (UTC).';
  if ((Date.parse(range.end) - Date.parse(range.start)) / DAY >= 366) return 'Choose a date range of 366 days or fewer.';
  return null;
}
export function reportPeriods(now = new Date()) {
  const end = now.toISOString().slice(0, 10);
  const midnight = Date.parse(end);
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  return {
    last30: { label: 'Last 30 days', start: new Date(midnight - 29 * DAY).toISOString().slice(0, 10), end },
    last7: { label: 'Last 7 days', start: new Date(midnight - 6 * DAY).toISOString().slice(0, 10), end },
    month: { label: 'This month', start: monthStart.toISOString().slice(0, 10), end },
    previous: { label: 'Last month', start: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)).toISOString().slice(0, 10), end: new Date(monthStart.getTime() - DAY).toISOString().slice(0, 10) },
  };
}
export function paymentTotals(groups: PaymentGroup[]) {
  if (new Set(groups.map(row => row.currency)).size > 1) throw new Error('Cannot combine different currencies');
  return groups.reduce((total, row) => ({
    payments: total.payments + row.payments,
    initialPayments: total.initialPayments + (row.renewal ? 0 : row.payments),
    renewalPayments: total.renewalPayments + (row.renewal ? row.payments : 0),
    gross: total.gross + row.gross,
    initialGross: total.initialGross + (row.renewal ? 0 : row.gross),
    renewalGross: total.renewalGross + (row.renewal ? row.gross : 0),
  }), { payments: 0, initialPayments: 0, renewalPayments: 0, gross: 0, initialGross: 0, renewalGross: 0 });
}
