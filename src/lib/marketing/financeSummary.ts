import type { FinanceRow } from './appleFinance';

// Apple reports use up to six decimal places. Sum proceeds in their own currency,
// even when purchases in several customer currencies settle into that currency.
export function netProceedsByCurrency(rows: FinanceRow[]) {
  const amounts = new Map<string, number>();
  for (const row of rows) {
    const units = Math.round(row.netRevenue * 1_000_000);
    if (!/^[A-Z]{3}$/.test(row.proceedsCurrency) || !Number.isSafeInteger(units)) {
      throw new Error('Invalid net proceeds in financial report.');
    }
    const total = (amounts.get(row.proceedsCurrency) ?? 0) + units;
    if (!Number.isSafeInteger(total)) throw new Error('Net proceeds exceed the supported range.');
    amounts.set(row.proceedsCurrency, total);
  }
  return [...amounts].sort(([a], [b]) => a.localeCompare(b))
    .map(([currency, amount]) => ({ currency, netRevenue: amount / 1_000_000 }));
}
