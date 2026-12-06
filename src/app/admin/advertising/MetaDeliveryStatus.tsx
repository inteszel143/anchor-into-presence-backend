import type { MarketingReport, MetaDeliveryState } from '@/lib/marketing/report';
import styles from './advertising.module.css';

const states: { state: MetaDeliveryState; title: string; note: string }[] = [
  { state: 'sent', title: 'Accepted by Meta API', note: 'Meta returned a successful purchase-event acknowledgement.' },
  { state: 'pending', title: 'Queued', note: 'Awaiting worker processing and delivery eligibility checks.' },
  { state: 'sending', title: 'Sending / awaiting outcome', note: 'Claimed by the worker; no completed outcome is recorded. Stuck records require review.' },
  { state: 'excluded', title: 'Not eligible for delivery', note: 'Consent, identity, account or event-age requirements were not met.' },
  { state: 'review', title: 'Rejected / needs review', note: 'Meta did not return a successful acknowledgement.' },
  { state: 'uncertain', title: 'Outcome uncertain', note: 'The request may have reached Meta. It must not be automatically replayed.' },
  { state: 'unknown', title: 'Unclassified delivery state', note: 'Legacy or unrecognized delivery evidence needs review.' },
];
export default function MetaDeliveryStatus({ report }: { report: MarketingReport }) {
  const delivery = report.metaDelivery;
  if (!delivery) return <section className={styles.card}><h2>Meta subscription purchase events</h2><p className={styles.empty}>Delivery reporting requires the updated backend. Refresh after deployment.</p></section>;
  const accepted = delivery.rows.filter(row => row.state === 'sent');
  const acceptedCount = accepted.reduce((sum, row) => sum + row.total, 0);
  const latest = accepted.map(row => row.latestAcceptedAt).filter((value): value is string => Boolean(value)).sort().at(-1);
  return <section className={styles.card} aria-labelledby="meta-delivery-title">
    <div className={styles.detailHeading}><h2 id="meta-delivery-title">Meta subscription purchase events</h2><span className={styles.badge}>{acceptedCount > 0 ? 'API acceptance recorded' : 'No API acceptance recorded for these dates'}</span></div>
    <p className={styles.description}>Delivery outcomes for verified paid purchases dated {report.range.start} – {report.range.end} (UTC), across all currencies. These are backend events, not mobile SDK delivery logs.</p>
    <p className={styles.reportContext}>Measurement {report.measurementEnabled ? 'enabled' : 'disabled'} · Meta delivery {delivery.enabled ? 'enabled' : 'disabled'} · Delivery credentials {delivery.configured ? 'present' : 'incomplete'}. Configuration does not verify token validity or worker scheduling.</p>
    {(!delivery.enabled || !report.measurementEnabled || !delivery.configured) && <p className={styles.empty}>New deliveries are not ready: measurement, delivery and complete credentials must all be enabled/configured. Historical acknowledgements below remain valid records.</p>}
    <dl className={styles.performanceGrid}>
      <div><dt>Accepted purchase events</dt><dd>{acceptedCount.toLocaleString('en-US')}</dd></div>
      <div><dt>Accepted initial purchases</dt><dd>{accepted.reduce((sum, row) => sum + row.initial, 0).toLocaleString('en-US')}</dd></div>
      <div><dt>Accepted renewals</dt><dd>{accepted.reduce((sum, row) => sum + row.renewals, 0).toLocaleString('en-US')}</dd></div>
    </dl>
    <p className={styles.reportContext}>{latest ? `Latest recorded acceptance for this purchase range: ${new Date(latest).toLocaleString('en-US', { timeZone: 'UTC' })} UTC.` : 'No acceptance timestamp is recorded for this range. Older accepted events may predate timestamp collection.'}</p>
    <div className={styles.tableScroll} role="region" aria-label="Meta purchase delivery outcomes" tabIndex={0}><table className={styles.table}>
      <thead><tr><th scope="col">Delivery outcome</th><th scope="col">Apple purchases</th><th scope="col">Google purchases</th><th scope="col">Total events</th></tr></thead>
      <tbody>{states.map(item => {
        const rows = delivery.rows.filter(row => row.state === item.state);
        const total = (store?: string) => rows.filter(row => !store || row.store === store).reduce((sum, row) => sum + row.total, 0).toLocaleString('en-US');
        return <tr key={item.state}><th scope="row">{item.title}<small className={styles.recordId}>{item.note}</small></th><td>{total('ios')}</td><td>{total('android')}</td><td>{total()}</td></tr>;
      })}</tbody>
    </table></div>
    <p className={styles.footnote}>API acceptance is not proof of campaign attribution, deduplication or matching in Events Manager. Verify fb_mobile_purchase in Meta Events Manager for the same app. Sandbox, free payments, test/deleted accounts and purchases not yet verified are outside this report. Uncertain events are not retried automatically.</p>
    <a className={styles.textButton} href="https://business.facebook.com/events_manager2/" target="_blank" rel="noopener noreferrer">Open Meta Events Manager<span className={styles.srOnly}> (opens in a new tab)</span></a>
  </section>;
}
