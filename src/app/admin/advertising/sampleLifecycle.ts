// Fictional lifecycle and settlement records for the admin preview only.
// These never read/write entitlements, verified payments, or advertising delivery.
import { dateRangeError, getSampleReport, samplePeriods, type DateRange } from './mockData';

const coverage = samplePeriods.month;
type Store = 'Apple' | 'Google Play';
type Plan = 'Monthly' | 'Annual';
type Renewal = { date: string; state: 'renewed' | 'expired' | 'pending'; cents: number };
const date = (day: number) => `2026-11-${String(day).padStart(2, '0')}`;
const members = Array.from({ length: 120 }, (_, index) => {
  const plan: Plan = index < 90 ? 'Monthly' : 'Annual';
  const store: Store = index % 2 === 0 ? 'Apple' : 'Google Play';
  // All 120 belonged to an existing paid cohort before November. Only six
  // annual members reach their renewal anniversary within the sample month.
  const due = index < 90 ? index % 30 + 1 : index < 96 ? (index - 89) * 5 : null;
  const renewal: Renewal | null = due === null ? null : {
    date: date(due),
    state: due >= 29 && index % 7 === 0 ? 'pending' : index % 5 === 0 ? 'expired' : 'renewed',
    cents: plan === 'Monthly' ? 1000 : 9000,
  };
  return { id: `sample-existing-${index}`, plan, store, renewal,
    // Pending billing remains in grace with active access in this fixture.
    expiredOn: renewal?.state === 'expired' ? renewal.date : null };
});
const inRange = (value: string, range: DateRange) => value >= range.start && value <= range.end;

export type SettlementRow = {
  store: Store; initialCents: number; renewalCents: number; grossCents: number;
  feeCents: number | null; refundCents: number | null; netCents: number | null;
  complete: boolean; reportedDays: number; days: number;
};
// The preview deliberately includes a reporting delay. Missing fees/refunds
// must never become zero or be filled with an assumed store commission rate.
const settlements = Array.from({ length: 30 }, (_, day) => {
  const occurredOn = date(day + 1);
  const initialCents = getSampleReport({ start: occurredOn, end: occurredOn }).totals.revenue * 100;
  return (['Apple', 'Google Play'] as const).map((store, storeIndex) => {
    const initial = storeIndex === 0 ? Math.floor(initialCents / 2) : initialCents - Math.floor(initialCents / 2);
    const renewalCents = members.filter(member => member.store === store && member.renewal?.date === occurredOn && member.renewal.state === 'renewed')
      .reduce((sum, member) => sum + member.renewal!.cents, 0);
    const complete = store === 'Apple' || day < 20;
    return { date: occurredOn, store, initialCents: initial, renewalCents,
      // Fixed invented statement adjustments, not actual platform fee rates.
      feeCents: complete ? [137, 184, 162][(day + storeIndex) % 3] : null,
      refundCents: complete ? ((day + 1) % 8 === 0 ? (storeIndex === 0 ? 1000 : 700) : 0) : null };
  });
}).flat();

export function getLifecycleReport(range: DateRange) {
  const error = dateRangeError(range);
  if (error) throw new Error(error);
  const covered = range.start >= coverage.start && range.end <= coverage.end;
  const retention = covered ? (['Monthly', 'Annual'] as const).map(plan => {
    const opening = members.filter(member => member.plan === plan && (!member.expiredOn || member.expiredOn >= range.start));
    const retained = opening.filter(member => !member.expiredOn || member.expiredOn > range.end).length;
    return { plan, opening: opening.length, retained, lost: opening.length - retained,
      rate: opening.length ? retained / opening.length : null };
  }) : null;
  const renewals = covered ? (['Monthly', 'Annual'] as const).map(plan => {
    const due = members.filter(member => member.plan === plan && member.renewal && inRange(member.renewal.date, range));
    const count = (state: Renewal['state']) => due.filter(member => member.renewal?.state === state).length;
    const renewed = count('renewed'), expired = count('expired'), pending = count('pending');
    return { plan, due: due.length, renewed, expired, pending,
      rate: renewed + expired ? renewed / (renewed + expired) : null };
  }) : null;
  const selected = settlements.filter(row => inRange(row.date, range));
  const stores: SettlementRow[] = (['Apple', 'Google Play'] as const).map(store => {
    const records = selected.filter(row => row.store === store);
    const initialCents = records.reduce((sum, row) => sum + row.initialCents, 0);
    const renewalCents = records.reduce((sum, row) => sum + row.renewalCents, 0);
    const complete = covered && records.length > 0 && records.every(row => row.feeCents !== null && row.refundCents !== null);
    const feeCents = complete ? records.reduce((sum, row) => sum + row.feeCents!, 0) : null;
    const refundCents = complete ? records.reduce((sum, row) => sum + row.refundCents!, 0) : null;
    const grossCents = initialCents + renewalCents;
    return { store, initialCents, renewalCents, grossCents, feeCents, refundCents,
      netCents: complete ? grossCents - feeCents! - refundCents! : null,
      complete, days: records.length, reportedDays: records.filter(row => row.feeCents !== null && row.refundCents !== null).length };
  });
  const totalNetCents = stores.every(row => row.complete) ? stores.reduce((sum, row) => sum + row.netCents!, 0) : null;
  return { retention, renewals, stores, totalNetCents, covered, hasData: selected.length > 0 };
}
