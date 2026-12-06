"use client";

import { useState } from 'react';
import { LoaderCircle } from 'lucide-react';
import { metaTotals, metaRoas, metaEfficiency, platformName, type MetaMetrics, type MetaAdRow, type MetaReport } from '@/lib/marketing/metaReport';
import styles from './advertising.module.css';

type Props = { report: MetaReport | null; loading: boolean; error: string | null; onRetry: () => void };
type SummaryRow = MetaMetrics & { id: string; name: string };
const count = (value: number | null) => value === null ? '—' : value.toLocaleString('en-US', { maximumFractionDigits: 2 });
function grouped(rows: MetaAdRow[], by: 'campaign' | 'ad'): SummaryRow[] {
  const groups = new Map<string, MetaAdRow[]>();
  for (const row of rows) {
    const id = by === 'campaign' ? row.campaignId : row.adId;
    groups.set(id, [...(groups.get(id) ?? []), row]);
  }
  return [...groups].map(([id, items]) => ({ id, name: by === 'campaign' ? items[0].campaignName : items[0].adName, ...metaTotals(items) }))
    .sort((a, b) => (b.spend ?? 0) - (a.spend ?? 0) || a.name.localeCompare(b.name));
}

export default function MetaAdvertisingReport({ report, loading, error, onRetry }: Props) {
  const [campaignSearch, setCampaignSearch] = useState('');
  const [adSearch, setAdSearch] = useState('');
  const [platform, setPlatform] = useState('all');
  const [campaignId, setCampaignId] = useState<string | null>(null);
  const [adId, setAdId] = useState<string | null>(null);
  const rows = report?.rows ?? [];
  const platforms = [...new Set(['facebook', 'instagram', ...rows.map(row => row.platform)])];
  const filtered = rows.filter(row => platform === 'all' || row.platform === platform);
  const campaigns = grouped(filtered, 'campaign');
  const campaign = campaigns.find(row => row.id === campaignId);
  const campaignRows = filtered.filter(row => row.campaignId === campaign?.id);
  const ads = grouped(campaignRows, 'ad');
  const ad = ads.find(row => row.id === adId);
  const matches = (row: SummaryRow, query: string) =>
    `${row.name} ${row.id}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase());
  const visibleCampaigns = campaigns.filter(row => matches(row, campaignSearch));
  const visibleAds = ads.filter(row => matches(row, adSearch));
  const money = (value: number | null) => value === null || !report ? '—' : value.toLocaleString('en-US', { style: 'currency', currency: report.account.currency });
  const roas = (row: MetaMetrics) => { const value = metaRoas(row); return value === null ? '—' : `${value.toFixed(2)}×`; };
  const performance = (row: SummaryRow) => {
    const efficiency = metaEfficiency(row);
    const values = [
      ['Ad spend', money(row.spend)], ['Impressions', count(row.impressions)],
      ['Clicks', count(row.clicks)], ['Click-through rate', efficiency.ctr === null ? '—' : `${count(efficiency.ctr)}%`],
      ['Cost per click', money(efficiency.cpc)], ['Cost per 1,000 impressions', money(efficiency.cpm)],
      ['Attributed installs', count(row.installs)], ['Cost per attributed install', money(efficiency.cpi)],
      ['Attributed purchases', count(row.purchases)], ['Cost per attributed purchase', money(efficiency.costPerPurchase)],
      ['Attributed purchase value', money(row.purchaseValue)], ['ROAS', roas(row)],
    ];
    return <dl className={styles.performanceGrid}>{values.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>;
  };
  const metrics = (row: MetaMetrics) => <><td>{count(row.impressions)}</td><td>{count(row.clicks)}</td><td>{count(row.installs)}</td><td>{count(row.purchases)}</td><td>{money(row.purchaseValue)}</td><td>{money(row.spend)}</td><td>{roas(row)}</td></>;
  const headers = (title: string) => <tr><th scope="col">{title}</th><th scope="col">Impressions</th><th scope="col">Clicks</th><th scope="col">Attributed installs</th><th scope="col">Attributed purchases</th><th scope="col">Purchase value</th><th scope="col">Ad spend</th><th scope="col">ROAS</th></tr>;
  const detailTable = (items: SummaryRow[], title: string, selectedId: string | null, onSelect: (id: string) => void, controls: string) => <div className={styles.tableScroll} role="region" aria-label={`${title} performance`} tabIndex={0}>
    <table className={styles.table}><thead>{headers(title)}</thead><tbody>{items.map(row => <tr key={row.id} className={row.id === selectedId ? styles.selectedRow : undefined}>
      <th scope="row"><button type="button" className={styles.textButton} aria-expanded={row.id === selectedId} aria-controls={controls} onClick={() => onSelect(row.id)}>{row.name}</button><small className={styles.recordId}>{row.id}</small></th>{metrics(row)}
    </tr>)}</tbody></table>
  </div>;
  return <div className={styles.metaReports}>
    <section className={styles.card} aria-labelledby="platform-acquisition-title" aria-busy={loading}>
      <div className={styles.detailHeading}><h2 id="platform-acquisition-title">Acquisition by Platform</h2><span className={styles.badge}>{loading ? "Retrieving Meta data" : error ? "Retrieval needs attention" : report ? "Connected to Meta" : "Meta reports"}</span></div>
      <p className={styles.description}>Advertising results for Anchor Into Presence. These are platform-attributed events, not unique subscribers or verified backend revenue.</p>
      {loading ? <p role="status" className={`${styles.empty} ${styles.loadingStatus}`}><LoaderCircle size={24} className={styles.spinner} aria-hidden="true" />Loading Meta reports…</p>
        : error ? <div role="alert" className={styles.empty}><p>{error}</p><button type="button" className={styles.actionButton} onClick={onRetry}>Retry Meta reports</button></div>
        : report && <>
          <p className={styles.reportContext}>{report.account.name} · {report.account.currency} · {report.account.timezone}<br />{report.range.start} – {report.range.end} in the ad account time zone. Backend payment tables use UTC.<br />Fetched {new Date(report.fetchedAt).toLocaleString('en-US', { timeZone: 'UTC' })} UTC · {report.retrieval?.source === 'cache' ? 'Reused a report fetched within the last 2 minutes.' : report.retrieval?.source === 'meta' ? 'Retrieved directly from Meta.' : 'Reports may be reused for up to 2 minutes.'}</p>
          <button type="button" className={styles.actionButton} onClick={onRetry}>Retrieve latest Meta data</button>
          <details className={styles.metaCoverage}><summary>Report source and coverage</summary>
            <p>Ad account ID: {report.account.id} · Promoted app ID: {report.appId}</p>
            <p>{report.matchingAdSets} app-linked ad sets · {report.excludedAdSets} other ad sets excluded · {report.rows.length} ad/platform rows returned.</p>
            <p>{report.attribution}</p>
            <p>Only ad sets explicitly linked to this app are included. Deleted ad sets and website campaigns without this app association are not included, so historical coverage may be incomplete.</p>
          </details>
          {report.matchingAdSets === 0 ? <p className={styles.empty}>Connected to Meta. No ad sets linked to Anchor Into Presence were returned, so there are no app advertising results to display. Check the promoted app in Ads Manager.</p>
            : !rows.length && <p className={styles.empty}>Connected to Meta. No advertising results were returned for the app-linked ad sets during these dates. Try another reporting period.</p>}
          <div className={styles.tableScroll} role="region" aria-label="Acquisition by platform" tabIndex={0}><table className={styles.table}>
            <thead>{headers('Platform')}</thead><tbody>{platforms.map(name => {
              const items = rows.filter(row => row.platform === name); const total = metaTotals(items);
              return <tr key={name}><th scope="row">{platformName(name)}{!items.length && <small className={styles.recordId}>No reported activity</small>}</th>{metrics(total)}</tr>;
            })}</tbody>
          </table></div>
        </>}
      <p className={styles.footnote}>TikTok, Google Ads and YouTube reporting are not connected. Organic social, website, ambassador and email attribution require separate measurement.</p>
    </section>
    <section className={styles.card} aria-labelledby="meta-campaign-title">
      <h2 id="meta-campaign-title">Campaigns and advertisements</h2>
      {loading ? <p className={styles.description}>Waiting for Meta campaign results…</p> : error ? <p className={styles.description}>Campaign details will appear when the Meta report loads successfully.</p> : report && <>
        <p className={styles.description}>Select a campaign, then an advertisement, to inspect its performance. All figures use the same dates, currency and Meta reporting settings shown above.</p>
        <div className={styles.toolbar}><label htmlFor="meta-platform">Platform<select id="meta-platform" value={platform} onChange={event => { setPlatform(event.target.value); setCampaignId(null); setAdId(null); setAdSearch(''); }}>
          <option value="all">All Meta platforms</option>{platforms.map(name => <option key={name} value={name}>{platformName(name)}</option>)}
        </select></label>
          <label htmlFor="meta-campaign-search">Find a campaign<input id="meta-campaign-search" type="search" placeholder="Campaign name or ID" value={campaignSearch} onChange={event => { setCampaignSearch(event.target.value); setCampaignId(null); setAdId(null); setAdSearch(''); }} /></label>
          <span role="status">{visibleCampaigns.length} of {campaigns.length} campaigns</span></div>
        {visibleCampaigns.length ? detailTable(visibleCampaigns, 'Campaign', campaign?.id ?? null, id => { setCampaignId(id === campaignId ? null : id); setAdId(null); setAdSearch(''); }, 'meta-campaign-detail') : <p className={styles.empty}>{campaigns.length ? "No campaigns match your search. Try another name or ID." : "No campaigns with reported activity for this app, platform and date range."}</p>}
        <div id="meta-campaign-detail">{campaign && <section className={styles.detail}>
          <div className={styles.detailHeading}><h3>{campaign.name}</h3><button type="button" className={styles.textButton} onClick={() => { setCampaignId(null); setAdId(null); }}>Close campaign</button></div>
          <p className={styles.description}>Campaign ID: {campaign.id} · {ads.length} advertisements with reported activity</p>
          {performance(campaign)}
          <div className={styles.toolbar}><label htmlFor="meta-ad-search">Find an advertisement<input id="meta-ad-search" type="search" placeholder="Advertisement name or ID" value={adSearch} onChange={event => { setAdSearch(event.target.value); setAdId(null); }} /></label><span role="status">{visibleAds.length} of {ads.length} advertisements</span></div>
          {visibleAds.length ? detailTable(visibleAds, 'Advertisement', ad?.id ?? null, id => setAdId(id === adId ? null : id), 'meta-ad-detail') : <p className={styles.empty}>No advertisements match your search. Try another name or ID.</p>}
          <div id="meta-ad-detail">{ad && <section className={styles.adDetail}>
            <div className={styles.detailHeading}><h3>{ad.name}</h3><button type="button" className={styles.textButton} onClick={() => setAdId(null)}>Close advertisement</button></div>
            <p className={styles.description}>Ad ID: {ad.id} · Campaign ID: {campaign.id}</p>
            {performance(ad)}
            <div className={styles.tableScroll} role="region" aria-label="Advertisement platform details" tabIndex={0}><table className={styles.table}><thead>{headers('Platform / ad set')}</thead><tbody>{campaignRows.filter(row => row.adId === ad.id).map(row => <tr key={`${row.adId}:${row.platform}`}><th scope="row">{platformName(row.platform)}<small className={styles.recordId}>{row.adSetName} · {row.adSetId}</small></th>{metrics(row)}</tr>)}</tbody></table></div>
          </section>}</div>
        </section>}</div>
        <p className={styles.footnote}>Rates use combined totals, not averages of individual ad rates. Click metrics include all reported clicks. A dash means a value is missing or its rate cannot be calculated. Attributed purchases are events, not unique paying subscribers.</p>
      </>}
    </section>
  </div>;
}
