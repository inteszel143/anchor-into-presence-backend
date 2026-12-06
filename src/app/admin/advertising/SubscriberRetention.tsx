'use client';

import { useEffect, useState } from 'react';
import { LoaderCircle } from 'lucide-react';
import { paymentTotals, type PaymentGroup } from '@/lib/marketing/report';
import type { RetentionSnapshot } from '@/lib/marketing/retention';
import styles from './advertising.module.css';

type Props = { groups: PaymentGroup[]; currency: string; renewingAccounts: number; start: string; end: string };
export default function SubscriberRetention({ groups, currency, renewingAccounts, start, end }: Props) {
  const [request, setRequest] = useState(0);
  const [snapshot, setSnapshot] = useState<RetentionSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!request) return;
    const controller = new AbortController();
    setLoading(true); setSnapshot(null); setError('');
    void (async () => {
      try {
        const response = await fetch('/api/admin/marketing-analytics/retention', { cache: 'no-store', signal: controller.signal });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Could not check subscription status.');
        if (data.environment !== 'production' || !Array.isArray(data.groups) || !Number.isFinite(data.checkedAt)) throw new Error('Invalid subscription status response.');
        if (!controller.signal.aborted) setSnapshot(data);
      } catch (failure) {
        if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : 'Could not check subscription status.');
      } finally { if (!controller.signal.aborted) setLoading(false); }
    })();
    return () => controller.abort();
  }, [request]);
  const money = (amount: number) => currency ? amount.toLocaleString('en-US', { style: 'currency', currency }) : '—';
  const count = (value: number) => value.toLocaleString('en-US');
  return <section className={styles.card} aria-labelledby="retention-title">
    <h2 id="retention-title">Subscriber retention and renewals</h2>
    <p className={styles.description}>Successful paid renewals recorded from {start} to {end} (UTC). These are payment events, not renewal attempts or a renewal success rate.</p>
    <p className={styles.reportContext}>{count(renewingAccounts)} accounts with a recorded renewal across all currencies. The table uses {currency || 'no recorded currency'} only.</p>
    <div className={styles.tableScroll} role="region" aria-label="Recorded renewals by plan and store" tabIndex={0}><table className={styles.table}>
      <thead><tr><th scope="col">Plan / store</th><th scope="col">Successful paid renewals</th><th scope="col">Renewal gross revenue</th></tr></thead>
      <tbody>{(['monthly', 'yearly'] as const).flatMap(plan => (['ios', 'android'] as const).map(store => {
        const total = paymentTotals(groups.filter(row => row.plan === plan && row.store === store && row.renewal));
        return <tr key={`${plan}-${store}`}><th scope="row">{plan === 'monthly' ? 'Monthly' : 'Annual'}<small className={styles.recordId}>{store === 'ios' ? 'Apple App Store' : 'Google Play'}</small></th><td>{count(total.payments)}</td><td>{money(total.gross)}</td></tr>;
      }))}</tbody>
      <tfoot><tr><th scope="row">Total</th><td>{count(paymentTotals(groups).renewalPayments)}</td><td>{money(paymentTotals(groups).renewalGross)}</td></tr></tfoot>
    </table></div>
    <div className={styles.detail}>
      <div className={styles.detailHeading}><h3>Current Apple subscription health</h3><button type="button" className={styles.actionButton} disabled={loading} onClick={() => { setLoading(true); setRequest(value => value + 1); }}>{loading ? 'Checking Apple…' : snapshot ? 'Refresh Apple status' : 'Check Apple status'}</button></div>
      <p className={styles.description}>Checks known production purchases directly with Apple. This is a current snapshot, independent of the selected reporting dates. Google subscription status is not connected here.</p>
      {loading && <p role="status" className={styles.loadingStatus}><LoaderCircle size={20} className={styles.spinner} aria-hidden="true" />Checking known subscriptions…</p>}
      {error && <p role="alert" className={styles.error}>{error}</p>}
      {snapshot && <>
        <p className={styles.reportContext}>Checked {new Date(snapshot.checkedAt).toLocaleString('en-US', { timeZone: 'UTC' })} UTC · {count(snapshot.confirmedAccounts)} fully checked accounts · {count(snapshot.reviewedAccounts)} accounts need review · {count(snapshot.excludedAccounts)} excluded accounts · {count(snapshot.unsupportedSubscriptions)} subscriptions outside the known plans</p>
        {snapshot.reviewedAccounts > 0 && <p className={styles.empty}>Some accounts could not be fully checked or have conflicting ownership. Their subscriptions are excluded from these totals; they are not counted as expired.</p>}
        {!snapshot.confirmedAccounts && <p className={styles.empty}>No fully checked accounts are available. This does not establish that there are no subscribers.</p>}
        <div className={styles.tableScroll} role="region" aria-label="Current Apple subscription health by plan" tabIndex={0}><table className={styles.table}>
          <thead><tr><th scope="col">Plan</th><th scope="col">Active</th><th scope="col">Grace period</th><th scope="col">Billing retry</th><th scope="col">Expired</th><th scope="col">Revoked</th><th scope="col">Auto-renew on</th><th scope="col">Auto-renew off</th><th scope="col">Auto-renew unknown</th><th scope="col">Periods ending within 30 days</th></tr></thead>
          <tbody>{snapshot.groups.map(row => <tr key={row.plan}><th scope="row">{row.plan === 'monthly' ? 'Monthly' : 'Annual'}</th>{(['active', 'grace', 'retry', 'expired', 'revoked', 'autoRenewOn', 'autoRenewOff', 'autoRenewUnknown', 'endingSoon'] as const).map(key => <td key={key}>{count(row[key])}</td>)}</tr>)}</tbody>
        </table></div>
        <p className={styles.footnote}>Counts are subscription chains, not unique people. Auto-renew settings and periods ending apply to active/grace subscriptions only. Turning auto-renew off does not immediately end access. A period ending is not a confirmed future payment.</p>
      </>}
      <p className={styles.footnote}>Historical retention, churn and renewal success rates need complete dated lifecycle history and renewal eligibility. They cannot be calculated reliably from payment counts or this current snapshot.</p>
    </div>
  </section>;
}
