export type DateRange = { start: string; end: string };
export type PaymentPricing = 'promotional' | 'full_price' | 'unknown';
export type PaymentGroup = { store: 'ios' | 'android'; plan: 'monthly' | 'yearly'; currency: string; pricing: PaymentPricing; renewal: boolean; payments: number; gross: number };
export type MetaDeliveryState = 'sent' | 'pending' | 'sending' | 'excluded' | 'review' | 'uncertain' | 'unknown';
export type MetaDeliveryRow = { state: MetaDeliveryState; store: 'ios' | 'android'; initial: number; renewals: number; total: number; latestAcceptedAt: string | null };
export type MarketingReport = {
  range: DateRange; timezone: 'UTC'; generatedAt: string;
  verifiedRegistrations: number;
  summary: { payments: number; payingAccounts: number; renewingAccounts: number; initialPayments: number; renewalPayments: number; latestPaymentAt: string | null };
  groups: PaymentGroup[];
  currencies: string[];
  measurementEnabled: boolean;
  metaDelivery: { enabled: boolean; configured: boolean; rows: MetaDeliveryRow[] };
  availability: { attribution: false; advertisingReports: false; pricingClassification: boolean; retention: false; financialAdjustments: false };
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
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();
  const quarterMonth = Math.floor(month / 3) * 3;
  const date = (timestamp: number) => new Date(timestamp).toISOString().slice(0, 10);
  const monthStart = Date.UTC(year, month, 1);
  const quarterStart = Date.UTC(year, quarterMonth, 1);
  const yesterday = date(midnight - DAY);
  return {
    today: { label: 'Today', start: end, end },
    yesterday: { label: 'Yesterday', start: yesterday, end: yesterday },
    last7: { label: 'Last 7 days', start: date(midnight - 6 * DAY), end },
    last30: { label: 'Last 30 days', start: date(midnight - 29 * DAY), end },
    last90: { label: 'Last 90 days', start: date(midnight - 89 * DAY), end },
    week: { label: 'This week (Mon–Sun)', start: date(midnight - ((now.getUTCDay() + 6) % 7) * DAY), end },
    month: { label: 'This month', start: date(monthStart), end },
    previous: { label: 'Last month', start: date(Date.UTC(year, month - 1, 1)), end: date(monthStart - DAY) },
    quarter: { label: 'This quarter', start: date(quarterStart), end },
    previousQuarter: { label: 'Last quarter', start: date(Date.UTC(year, quarterMonth - 3, 1)), end: date(quarterStart - DAY) },
    year: { label: 'This year', start: date(Date.UTC(year, 0, 1)), end },
    previousYear: { label: 'Last year', start: date(Date.UTC(year - 1, 0, 1)), end: date(Date.UTC(year, 0, 1) - DAY) },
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
