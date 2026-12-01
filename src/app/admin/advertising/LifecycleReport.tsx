import { getLifecycleReport } from './sampleLifecycle';
import type { DateRange } from './mockData';
import styles from './advertising.module.css';

const percent = (value: number | null) => value === null ? 'N/A' : `${(value * 100).toFixed(1)}%`;
const currency = (cents: number | null) => cents === null ? 'Unavailable' : new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(cents / 100);

export default function LifecycleReport({ range }: { range: DateRange }) {
  const report = getLifecycleReport(range);
  const opening = report.retention?.reduce((sum, row) => sum + row.opening, 0) ?? 0;
  const retained = report.retention?.reduce((sum, row) => sum + row.retained, 0) ?? 0;
  const renewed = report.renewals?.reduce((sum, row) => sum + row.renewed, 0) ?? 0;
  const expired = report.renewals?.reduce((sum, row) => sum + row.expired, 0) ?? 0;
  const pending = report.renewals?.reduce((sum, row) => sum + row.pending, 0) ?? 0;
  const total = (key: 'initialCents' | 'renewalCents' | 'grossCents') => report.stores.reduce((sum, row) => sum + row[key], 0);
  return <section className={`${styles.card} ${styles.drilldown}`} aria-labelledby="lifecycle-title">
    <h2 id="lifecycle-title">Retention, renewals and net revenue</h2>
    <p className={styles.description}>Sample lifecycle activity and financial adjustments for {range.start} to {range.end} (inclusive, UTC). All sources combined; the campaign and subscription-source filters do not apply here.</p>
    <div className={styles.lifecycleGrid}>
      <section aria-labelledby="retention-title">
        <h3 id="retention-title">Subscriber retention</h3>
        <p className={styles.description}>Existing paid subscribers active at the start who still have access at the end of the period.</p>
        {report.retention ? <>
          <div className={styles.lifecycleStat}><strong>{percent(opening ? retained / opening : null)}</strong><span>{retained} of {opening} opening subscribers retained</span></div>
          <div className={styles.tableScroll} role="region" aria-label="Subscriber retention table" tabIndex={0}>
            <table className={styles.table}><thead><tr><th scope="col">Plan</th><th scope="col">At start</th><th scope="col">Retained</th><th scope="col">Expired</th><th scope="col">Retention</th></tr></thead>
              <tbody>{report.retention.map(row => <tr key={row.plan}><th scope="row">{row.plan}</th><td>{row.opening}</td><td>{row.retained}</td><td>{row.lost}</td><td>{percent(row.rate)}</td></tr>)}</tbody>
            </table>
          </div>
        </> : <p className={styles.empty}>Retention unavailable: both date boundaries must fall within November 1–30, 2026.</p>}
        <p className={styles.footnote}>Illustrative cohort of 120 subscribers who joined before November; new subscribers above are excluded. Cancelling auto-renew does not end access immediately. Pending billing in this sample remains in grace with access. This is period retention, not a 30-day or annual cohort-retention rate.</p>
      </section>
      <section aria-labelledby="renewals-title">
        <h3 id="renewals-title">Subscription renewals</h3>
        <p className={styles.description}>Outcomes for existing subscriptions due to renew during the selected period.</p>
        {report.renewals ? <>
          <div className={styles.lifecycleStat}><strong>{renewed}</strong><span>successful renewals · {percent(renewed + expired ? renewed / (renewed + expired) : null)} of resolved renewals · {pending} pending</span></div>
          <div className={styles.tableScroll} role="region" aria-label="Subscription renewals table" tabIndex={0}>
            <table className={styles.table}><thead><tr><th scope="col">Plan</th><th scope="col">Due</th><th scope="col">Renewed</th><th scope="col">Expired</th><th scope="col">Pending</th><th scope="col">Success rate</th></tr></thead>
              <tbody>{report.renewals.map(row => <tr key={row.plan}><th scope="row">{row.plan}</th><td>{row.due}</td><td>{row.renewed}</td><td>{row.expired}</td><td>{row.pending}</td><td>{percent(row.rate)}</td></tr>)}</tbody>
            </table>
          </div>
        </> : <p className={styles.empty}>Renewal outcomes unavailable outside the November sample period.</p>}
        <p className={styles.footnote}>Success rate = renewed ÷ (renewed + expired); pending renewals are excluded until resolved. Annual subscriptions are included only when their anniversary is due. Outcomes are observed as of November 30, 2026.</p>
      </section>
    </div>
    <section className={styles.detail} aria-labelledby="net-revenue-title">
      <div className={styles.detailHeading}><h3 id="net-revenue-title">Revenue after platform fees and refunds</h3><span className={styles.badge}>Sample financial statements</span></div>
      <p className={styles.description}>Gross first payments plus successful renewals, less net platform fees and refunds recorded in the selected period. This calendar-period view differs from the acquisition-cohort revenue above.</p>
      {!report.hasData ? <p className={styles.empty}>No sample financial records for this period. Actual net revenue is unavailable.</p> : <>
        <div className={styles.subscriptionSummary}>
          <article><span>Gross receipts</span><h3>First payments</h3><strong>{currency(total('initialCents'))}</strong></article>
          <article><span>Gross receipts</span><h3>Renewal payments</h3><strong>{currency(total('renewalCents'))}</strong></article>
          <article><span>Before deductions</span><h3>Total gross</h3><strong>{currency(total('grossCents'))}</strong></article>
          <article><span>After deductions</span><h3>Net revenue (sample)</h3><strong>{currency(report.totalNetCents)}</strong></article>
        </div>
        <div className={styles.tableScroll} role="region" aria-label="Store net revenue table" tabIndex={0}>
          <table className={styles.table}><thead><tr><th scope="col">Store</th><th scope="col">Gross receipts</th><th scope="col">Platform fees</th><th scope="col">Refunds</th><th scope="col">Net revenue</th><th scope="col">Statement coverage</th></tr></thead>
            <tbody>{report.stores.map(row => <tr key={row.store}><th scope="row">{row.store}</th><td>{currency(row.grossCents)}</td><td>{currency(row.feeCents)}</td><td>{currency(row.refundCents)}</td><td>{currency(row.netCents)}</td><td>{row.complete ? 'Complete sample' : 'Incomplete sample'}<small className={styles.recordId}>{row.reportedDays} of {row.days} available days reconciled</small></td></tr>)}</tbody>
            <tfoot><tr><th scope="row">All stores</th><td>{currency(total('grossCents'))}</td><td>{currency(report.stores.every(row => row.complete) ? report.stores.reduce((sum, row) => sum + row.feeCents!, 0) : null)}</td><td>{currency(report.stores.every(row => row.complete) ? report.stores.reduce((sum, row) => sum + row.refundCents!, 0) : null)}</td><td>{currency(report.totalNetCents)}</td><td>{report.totalNetCents === null ? 'Awaiting complete statements' : 'Complete sample'}</td></tr></tfoot>
          </table>
        </div>
        {report.totalNetCents === null && <p className={styles.empty}>Combined net revenue is unavailable because fee or refund coverage is incomplete. The preview includes Apple adjustments through November 30 and Google Play adjustments through November 20. Missing amounts are not treated as zero.</p>}
      </>}
      <p className={styles.footnote}>All values are fictional, not actual store proceeds. Live net revenue requires reconciled Apple/Google financial statements, including fee reversals and refund adjustments; no standard fee percentage is assumed. Refunds use their adjustment date and may relate to earlier purchases. Figures are before taxes, exchange-rate adjustments and other business costs; they are not profit or bank payouts.</p>
    </section>
  </section>;
}
