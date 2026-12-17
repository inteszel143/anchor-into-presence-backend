"use client";

import { useEffect, useState } from 'react';
import { reportPeriods } from '@/lib/marketing/report';
import styles from './advertising.module.css';

type Activity = { collectionEnabled: boolean; retentionDays: number; range: { start: string; end: string }; counts: { visits: number; appStoreClicks: number; googlePlayClicks: number } };
export default function TrackingLinkActivity({ linkId }: { linkId: string }) {
  const [report, setReport] = useState<Activity | null>(null);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const { start, end } = reportPeriods().last30;
    setReport(null); setError('');
    fetch(`/api/admin/marketing-links/activity?${new URLSearchParams({ linkId, start, end })}`, { cache: 'no-store', signal: controller.signal })
      .then(async response => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error ?? 'Link activity could not be loaded.');
        if (result.linkId !== linkId || !result.counts || !['visits', 'appStoreClicks', 'googlePlayClicks'].every(key => Number.isSafeInteger(result.counts[key]) && result.counts[key] >= 0)) throw new Error('Invalid activity response.');
        if (!controller.signal.aborted) setReport(result);
      }).catch(failure => { if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : 'Link activity could not be loaded.'); });
    return () => controller.abort();
  }, [linkId, revision]);
  return <div className={styles.adDetail}>
    <h4>Download-link activity · Last 30 days</h4>
    {error ? <p role="alert">{error}</p> : !report ? <p role="status">Loading link activity…</p> : <>
      <p className={styles.reportContext}>{report.range.start} – {report.range.end} UTC · Collection {report.collectionEnabled ? 'enabled' : 'disabled'}</p>
      <dl className={styles.adMetrics}>
        <div><dt>Consented page visits</dt><dd>{report.counts.visits}</dd></div>
        <div><dt>App Store button clicks</dt><dd>{report.counts.appStoreClicks}</dd></div>
        <div><dt>Google Play button clicks</dt><dd>{report.counts.googlePlayClicks}</dd></div>
      </dl>
      <p className={styles.footnote}>Counts cover measured download links and visitors who allowed measurement. Each button is counted once per page visit; reloads can create another visit. These are browser-reported actions, not unique people or confirmed installs. Records expire after {report.retentionDays} days; no historical activity is backfilled. Installs and subscription attribution are not connected.</p>
    </>}
    <button type="button" className={styles.textButton} onClick={() => setRevision(value => value + 1)}>Refresh activity</button>
  </div>;
}
