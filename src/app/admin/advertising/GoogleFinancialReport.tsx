'use client';

import { useEffect, useRef, useState } from 'react';
import { FileSearch } from 'lucide-react';
import type { GoogleFinanceReport } from '@/lib/marketing/googleFinance';
import styles from './advertising.module.css';

export default function GoogleFinancialReport() {
  const [month, setMonth] = useState('');
  const [report, setReport] = useState<GoogleFinanceReport | null>(null);
  const [issue, setIssue] = useState<{ code: string; message: string } | null>(null);
  const [loading, setLoading] = useState(false);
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
    setLoading(true); setIssue(null); setReport(null);
    try {
      const response = await fetch(`/api/admin/marketing-analytics/google-finance?${new URLSearchParams({ month })}`, { cache: 'no-store', signal: controller.signal });
      const data = await response.json();
      if (!response.ok) {
        if (!controller.signal.aborted) setIssue({ code: data.code || 'finance_error', message: data.error || 'Google financial reports could not be loaded.' });
        return;
      }
      if (data.month !== month || !Array.isArray(data.rows) || !Array.isArray(data.files) || typeof data.packageName !== 'string') throw new Error('The server returned an invalid Google financial report.');
      if (!controller.signal.aborted) setReport(data);
    } catch (error) {
      if (!controller.signal.aborted) setIssue({ code: 'finance_error', message: error instanceof Error ? error.message : 'Google financial reports could not be loaded.' });
    } finally { if (!controller.signal.aborted) setLoading(false); }
  };
  const money = (value: number, currency: string) => value.toLocaleString('en-US', { style: 'currency', currency });
  return <div className={styles.detail}>
    <h3>Google Play financial report</h3>
    <p className={styles.description}>Charges, refunds, fees, taxes and net earnings from Google’s monthly earnings files. This reporting month is independent of the purchase-date filter above.</p>
    <form className={styles.toolbar} onSubmit={event => { event.preventDefault(); if (!loading) void load(); }}>
      <label htmlFor="google-report-month">Google Play reporting month<input ref={monthInput} id="google-report-month" type="month" required min="2008-01" value={month} disabled={loading} onChange={event => { setMonth(event.target.value); setReport(null); setIssue(null); }} /></label>
      <button className={styles.actionButton} type="submit" disabled={loading || !month} aria-busy={loading}>{loading ? 'Loading financial report…' : 'Load financial report'}</button>
    </form>
    {loading && <p role="status" className={styles.reportContext}>Retrieving Google’s earnings report…</p>}
    {!loading && !issue && !report && <p className={styles.reportContext}>Load a published monthly earnings report to view actual deductions and net earnings.</p>}
    {issue && (['not_configured', 'not_ready'].includes(issue.code) ? <div className={styles.financeEmpty}>
      <FileSearch size={30} strokeWidth={1.5} aria-hidden="true" />
      <div role="status"><h4>{issue.code === 'not_configured' ? 'Google Play reporting needs setup' : `No earnings report for ${month}`}</h4>
        <p>{issue.code === 'not_configured' ? 'Connect the financial-report bucket and an authorized service account to load real earnings.' : 'Google did not return a report for this month. This does not mean revenue was zero.'}</p>
        <p>Find your earnings reports in Play Console → Manage account → Play apps reports → Financial.</p>
      </div>
      <div className={styles.financeEmptyActions}>
        {issue.code === 'not_ready' && <button type="button" className={styles.actionButton} onClick={() => monthInput.current?.focus()}>Choose another month</button>}
        <a href="https://play.google.com/console/" target="_blank" rel="noopener noreferrer">Open Google Play Console<span className={styles.srOnly}> (opens in a new tab)</span></a>
      </div>
    </div> : <p role="alert" className={styles.error}>{issue.message}</p>)}
    {report && <>
      <p className={styles.reportContext}>Reporting month {report.month} · {report.packageName} · Retrieved {new Date(report.generatedAt).toLocaleString('en-US', { timeZone: 'UTC' })} UTC</p>
      {report.unallocatedRows > 0 && <p className={styles.empty}>{report.unallocatedRows} account-level report lines have no app identifier and are excluded. The app totals may not include all account-level adjustments and are not the final bank payout.</p>}
      {report.rows.length ? <>
        <div className={styles.netRevenueGrid} aria-label="Google net earnings by merchant currency">{report.rows.map(row => <article className={styles.netRevenueCard} key={row.currency}>
          <span>Net earnings · {row.currency}</span><strong>{money(row.netRevenue, row.currency)}</strong>
          <p>App-scoped earnings after reported refunds, deductions and adjustments.</p><small>Reporting month {report.month}</small>
        </article>)}</div>
        <div className={styles.tableScroll} role="region" aria-label="Google financial revenue" tabIndex={0}><table className={styles.table}>
          <thead><tr><th scope="col">Merchant currency</th><th scope="col">Charges / rebills</th><th scope="col">Refunds</th><th scope="col">Google fees</th><th scope="col">Taxes</th><th scope="col">Adjustments</th><th scope="col">Net earnings</th></tr></thead>
          <tbody>{report.rows.map(row => <tr key={row.currency}><th scope="row">{row.currency}</th><td>{money(row.charges, row.currency)}</td><td>{money(row.refunds, row.currency)}</td><td>{money(row.fees, row.currency)}</td><td>{money(row.taxes, row.currency)}</td><td>{money(row.adjustments, row.currency)}</td><td>{money(row.netRevenue, row.currency)}</td></tr>)}</tbody>
        </table></div>
      </> : <p className={styles.empty}>The report contains no earnings rows for this app. Check the configured package name and report coverage if you expected sales.</p>}
      <p className={styles.footnote}>Net earnings = charges − refunds − fees − taxes + adjustments, using Google’s merchant-currency amounts. Fee and tax refunds reduce the deductions. Currencies are never combined or converted. Charges are report lines, not unique subscriptions; financial totals are not the final bank payout.</p>
      <details><summary>Report coverage</summary><p className={styles.reportContext}>{report.matchedRows} app lines included · {report.otherAppRows} other-app lines excluded · {report.unallocatedRows} unallocated lines excluded. All matching monthly earnings ZIP files, including additional adjustment files, are included.</p><ul>{report.files.map(file => <li key={file}>{file}</li>)}</ul></details>
    </>}
  </div>;
}
