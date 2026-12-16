"use client";

import { useEffect, useRef, useState } from 'react';
import { FileSearch } from 'lucide-react';
import { netProceedsByCurrency } from '@/lib/marketing/financeSummary';
import type { AppleFinanceReport } from '@/lib/marketing/appleFinance';
import styles from './advertising.module.css';

export default function AppleFinancialReport() {
  const [month, setMonth] = useState('');
  const [report, setReport] = useState<AppleFinanceReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [missingMonth, setMissingMonth] = useState<string | null>(null);
  const monthInput = useRef<HTMLInputElement | null>(null);
  const pending = useRef<AbortController | null>(null);
  useEffect(() => {
    const now = new Date();
    setMonth(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)).toISOString().slice(0, 7));
    return () => pending.current?.abort();
  }, []);
  const load = async () => {
    pending.current?.abort();
    const controller = new AbortController(); pending.current = controller;
    setLoading(true); setError(null); setReport(null); setMissingMonth(null);
    try {
      const response = await fetch(`/api/admin/marketing-analytics/finance?${new URLSearchParams({ month })}`, { cache: 'no-store', signal: controller.signal });
      const data = await response.json();
      if (response.status === 404 && data.code === 'not_ready') {
        if (!controller.signal.aborted) setMissingMonth(month);
        return;
      }
      if (!response.ok) throw new Error(data.error || 'Apple financial reports could not be loaded.');
      if (data.month !== month || !Array.isArray(data.rows) || !Array.isArray(data.productIds)) throw new Error('The server returned an invalid financial report.');
      netProceedsByCurrency(data.rows);
      if (!controller.signal.aborted) setReport(data);
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : 'Apple financial reports could not be loaded.');
    } finally { if (!controller.signal.aborted) setLoading(false); }
  };
  const money = (value: number, currency: string) => value.toLocaleString('en-US', { style: 'currency', currency });
  const monthLabel = (value: string) => new Date(`${value}-01T00:00:00Z`).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  return <div className={styles.detail}>
    <h3>Apple financial report</h3>
    <p className={styles.description}>Settled sales, refunds and net proceeds reported by Apple. Choose a report month by name; we request the corresponding Apple fiscal period. Its coverage dates may differ from calendar-month boundaries. The purchase-date filter above does not apply to this report.</p>
    <form className={styles.toolbar} onSubmit={event => { event.preventDefault(); if (!loading) void load(); }}>
      <label htmlFor="apple-fiscal-month">Apple report month<input ref={monthInput} id="apple-fiscal-month" type="month" required min="2008-01" value={month} disabled={loading} onChange={event => { setMonth(event.target.value); setReport(null); setError(null); setMissingMonth(null); }} /></label>
      <button className={styles.actionButton} type="submit" disabled={loading || !month} aria-busy={loading}>{loading ? 'Loading financial report…' : 'Load financial report'}</button>
    </form>
    {loading && <p role="status" className={styles.reportContext}>Retrieving Apple’s financial report…</p>}
    {error && <p role="alert" className={styles.error}>{error}</p>}
    {missingMonth && <div className={styles.financeEmpty}>
      <FileSearch size={30} strokeWidth={1.5} aria-hidden="true" />
      <div role="status">
        <h4>No report for {new Date(`${missingMonth}-01T00:00:00Z`).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })}</h4>
        <p>Apple did not return a financial report for this fiscal month. This does not mean revenue was zero.</p>
        <p>Choose another month, or check Payments and Financial Reports in App Store Connect.</p>
      </div>
      <div className={styles.financeEmptyActions}>
        <button type="button" className={styles.actionButton} onClick={() => monthInput.current?.focus()}>Choose another month</button>
        <a href="https://appstoreconnect.apple.com/" target="_blank" rel="noopener noreferrer">Open App Store Connect<span className={styles.srOnly}> (opens in a new tab)</span></a>
      </div>
    </div>}
    {!loading && !error && !report && !missingMonth && <p className={styles.reportContext}>Load a published report to view refunds, fees and taxes, and net proceeds.</p>}
    {report && <>
      <p className={styles.reportContext}>Apple report: {monthLabel(report.month)}{report.period ? ` · Report coverage: ${report.period.start} – ${report.period.end}` : ''} · Retrieved {new Date(report.generatedAt).toLocaleString('en-US', { timeZone: 'UTC' })} UTC</p>
      {report.rows.length > 0 && <div className={styles.netRevenueGrid} aria-label="Apple net revenue by settlement currency">
        {netProceedsByCurrency(report.rows).map(total => <article className={styles.netRevenueCard} key={total.currency}>
          <span>Net revenue · {total.currency}</span>
          <strong>{money(total.netRevenue, total.currency)}</strong>
          <p>Apple net proceeds after reported returns and deductions.</p>
          <small>Report month {monthLabel(report.month)} · Settlement currency {total.currency}</small>
        </article>)}
      </div>}
      {report.rows.length ? <div className={styles.tableScroll} role="region" aria-label="Apple financial revenue" tabIndex={0}>
        <table className={styles.table}>
          <thead><tr><th scope="col">Store / currencies</th><th scope="col">Settled gross</th><th scope="col">Refunds</th><th scope="col">Fees &amp; taxes</th><th scope="col">Net revenue / proceeds</th></tr></thead>
          <tbody>{report.rows.map(row => <tr key={`${row.customerCurrency}:${row.proceedsCurrency}`}>
            <th scope="row">Apple App Store<span className={styles.recordId}>Charged: {row.customerCurrency} · Proceeds: {row.proceedsCurrency}</span></th>
            <td>{money(row.gross, row.customerCurrency)}</td>
            <td>{money(row.refunds, row.customerCurrency)}</td>
            <td>{row.feesAndTaxes === null ? 'Different settlement currency' : money(row.feesAndTaxes, row.customerCurrency)}</td>
            <td>{money(row.netRevenue, row.proceedsCurrency)}</td>
          </tr>)}</tbody>
        </table>
      </div> : <p className={styles.empty}>Apple’s report contains no rows for the configured products in this fiscal month. Check product coverage if you expected sales.</p>}
      <p className={styles.footnote}>Fees &amp; taxes = settled gross − refunds − net proceeds, only when the currencies match. Apple’s report does not separate commission from taxes. Returns are already included in net proceeds and are not deducted a second time. Net proceeds are not the bank payout. Net-revenue cards sum only matching settlement currencies; no exchange-rate conversion is applied. Monthly settled amounts may differ from purchase-date totals above.</p>
      <details><summary>Products included in this report</summary><ul>{report.productIds.map(id => <li key={id}>{id}</li>)}</ul></details>
    </>}
  </div>;
}
