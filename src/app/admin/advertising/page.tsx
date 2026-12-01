"use client";

import { useState } from "react";
import { BarChart3, CreditCard, FlaskConical, Users, Wallet } from "lucide-react";
import { dateRangeError, getSampleReport, paidPlatforms, samplePeriods, type DateRange, type DetailRow } from "./mockData";
import styles from "./advertising.module.css";
import LifecycleReport from "./LifecycleReport";
import TrackingLinks from "./TrackingLinks";

const number = (value: number) => value.toLocaleString("en-US");
const money = (value: number) => value.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });

const cac = (spend: number | null, subscribers: number) => spend === null || !subscribers ? "N/A" : money(spend / subscribers);
const roas = (spend: number | null, revenue: number) => !spend ? "N/A" : `${(revenue / spend).toFixed(2)}×`;
const formatDate = (value: string) => new Date(`${value}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

function DetailTable({ rows, label, onSelect, selectedId }: { rows: DetailRow[]; label: string; onSelect: (id: string) => void; selectedId?: string | null }) {
  return <div className={styles.tableScroll} role="region" aria-label={`${label} performance table`} tabIndex={0}>
    <table className={styles.table}>
      <thead><tr><th scope="col">{label}</th><th scope="col">Platform</th><th scope="col">Registrations</th><th scope="col">Paid subscribers</th><th scope="col">Ad spend</th><th scope="col">Revenue</th><th scope="col">Subscriber CAC</th><th scope="col">ROAS</th></tr></thead>
      <tbody>{rows.map(row => <tr key={row.id} className={selectedId === row.id ? styles.selectedRow : undefined}>
        <th scope="row"><button className={styles.textButton} type="button" onClick={() => onSelect(row.id)} aria-expanded={selectedId === row.id} aria-controls={label === "Campaign" ? "campaign-detail" : "ad-detail"}>{row.name}</button><small className={styles.recordId}>{row.id}</small></th>
        <td>{row.platform}</td><td>{number(row.acquisitions)}</td><td>{number(row.subscribers)}</td><td>{money(row.spend)}</td><td>{money(row.revenue)}</td><td>{cac(row.spend, row.subscribers)}</td><td>{roas(row.spend, row.revenue)}</td>
      </tr>)}</tbody>
    </table>
  </div>;
}

export default function MarketingAnalyticsPage() {
  const [view, setView] = useState<"overview" | "links">("overview");
  const [period, setPeriod] = useState<keyof typeof samplePeriods | "custom">("month");
  const [draft, setDraft] = useState<DateRange>(samplePeriods.month);
  const [range, setRange] = useState<DateRange>(samplePeriods.month);
  const [error, setError] = useState<string | null>(null);
  const [platform, setPlatform] = useState("all");
  const [subscriptionSource, setSubscriptionSource] = useState("all");
  const [campaignId, setCampaignId] = useState<string | null>(null);
  const [adId, setAdId] = useState<string | null>(null);
  const report = getSampleReport(range);
  const { rows, sources, totals } = report;
  const subscriptions = subscriptionSource === "all" ? report.subscriptions : sources.find(row => row.name === subscriptionSource)!.subscriptions;
  const subscriptionCount = subscriptions.reduce((total, row) => total + row.subscribers, 0);
  const subscriptionRevenue = subscriptions.reduce((total, row) => total + row.revenue, 0);
  const subscriptionGroups = [
    { label: "Monthly", rows: subscriptions.filter(row => row.plan === "Monthly"), dimension: "Plan" },
    { label: "Annual", rows: subscriptions.filter(row => row.plan === "Annual"), dimension: "Plan" },
    { label: "Promotional", rows: subscriptions.filter(row => row.pricing === "Promotional"), dimension: "Pricing" },
    { label: "Full price", rows: subscriptions.filter(row => row.pricing === "Full price"), dimension: "Pricing" },
  ];
  const campaigns = report.campaigns.filter(row => platform === "all" || row.platform === platform);
  const campaign = campaigns.find(row => row.id === campaignId);
  const ads = report.ads.filter(row => row.campaignId === campaign?.id);
  const ad = ads.find(row => row.id === adId);
  const periodLabel = `${formatDate(range.start)} – ${formatDate(range.end)}`;
  const pending = draft.start !== range.start || draft.end !== range.end;
  const conversion = totals.acquisitions ? `${(totals.subscribers / totals.acquisitions * 100).toFixed(1)}` : null;
  const metrics = [
    { label: "Total acquisitions", value: number(totals.acquisitions), note: "Completed registrations across all sources", icon: Users },
    { label: "Paid subscribers", value: number(totals.subscribers), note: "New registrants with a first paid subscription", icon: CreditCard },
    { label: "Advertising spend", value: money(totals.spend), note: "Combined spend across the four paid channels", icon: Wallet },
    { label: "Subscription revenue", value: money(totals.revenue), note: "First subscription payments from new registrants", icon: BarChart3 },
  ];

  return (
    <div className={styles.page}>
      <header className={styles.heading}>
        <div><p className={styles.eyebrow}>Growth overview</p><h1>Marketing Analytics</h1><p>Understand acquisition, subscriptions and retention across your marketing channels.</p></div>
        {view === "overview" && <span className={styles.badge}><FlaskConical size={15} aria-hidden="true" /> Sample analytics</span>}
      </header>

      <nav className={styles.viewSwitch} aria-label="Marketing Analytics views">
        <button type="button" aria-pressed={view === "overview"} onClick={() => setView("overview")}>Analytics overview</button>
        <button type="button" aria-pressed={view === "links"} onClick={() => setView("links")}>Tracking links</button>
      </nav>
      {view === "links" ? <TrackingLinks /> : <>
      <div className={styles.notice}><FlaskConical size={20} aria-hidden="true" /><p><strong>A preview with sample numbers.</strong> All figures, campaigns and advertisements are fictional. Sample data covers November 1–30, 2026. This view is not connected to advertising accounts or live subscription data.</p></div>

      <form className={styles.dateForm} onSubmit={event => {
        event.preventDefault();
        const problem = dateRangeError(draft);
        setError(problem);
        if (!problem) { setRange({ ...draft }); setCampaignId(null); setAdId(null); }
      }} noValidate>
        <div className={styles.toolbar}>
          <label htmlFor="sample-period">Reporting period<select id="sample-period" value={period} onChange={event => {
            const next = event.target.value as typeof period;
            setPeriod(next); setError(null);
            if (next !== "custom") { setDraft(samplePeriods[next]); setRange(samplePeriods[next]); setCampaignId(null); setAdId(null); }
          }}>{Object.entries(samplePeriods).map(([key, value]) => <option key={key} value={key}>{value.label}</option>)}<option value="custom">Custom date range</option></select></label>
          <label htmlFor="report-start">Start date<input id="report-start" type="date" value={draft.start} aria-invalid={Boolean(error)} aria-describedby={error ? "date-error" : undefined} onChange={event => { setDraft({ ...draft, start: event.target.value }); setPeriod("custom"); setError(null); }} /></label>
          <label htmlFor="report-end">End date<input id="report-end" type="date" value={draft.end} aria-invalid={Boolean(error)} aria-describedby={error ? "date-error" : undefined} onChange={event => { setDraft({ ...draft, end: event.target.value }); setPeriod("custom"); setError(null); }} /></label>
          <button type="submit" className={styles.actionButton}>Apply dates</button>
        </div>
        {error && <p id="date-error" role="alert" className={styles.error}>{error}</p>}
        <p className={styles.reportContext}>Showing {periodLabel} (inclusive) · USD · UTC{pending ? " · Date changes not yet applied" : ""}</p>
      </form>
      {!report.hasData && <p className={styles.empty} role="status">No sample data for this date range. Choose dates within November 1–30, 2026 to explore the preview. Missing data does not mean zero actual activity.</p>}
      {report.partialCoverage && <p className={styles.empty} role="status">Partial sample coverage: only November 1–30, 2026 is available. Dates outside this period are not included in the totals.</p>}
      <div aria-live="polite" aria-atomic="true" className={styles.srOnly}>Sample report for {periodLabel}: {number(totals.acquisitions)} registrations and {number(totals.subscribers)} paid subscribers.</div>
      <section className={styles.metrics} aria-label="Marketing summary">
        {metrics.map(({ label, value, note, icon: Icon }) => <article className={styles.metric} key={label}><div className={styles.metricTitle}><span>{label}</span><Icon size={19} aria-hidden="true" /></div><strong>{report.hasData ? value : "N/A"}</strong><p>{note}</p></article>)}
      </section>

      {report.hasData && <>
      <div className={styles.columns}>
        <section className={styles.card} aria-labelledby="acquisition-title">
          <h2 id="acquisition-title">Acquisition by source</h2><p className={styles.description}>How sample registrants discovered the app, with paid advertising separated from social, referrals and email.</p>
          <ul className={styles.sources}>{sources.map(row => {
            const share = totals.acquisitions ? row.acquisitions / totals.acquisitions * 100 : 0;
            return <li key={row.name}><div><span>{row.name}</span><strong>{share.toFixed(0)}% <small>· {number(row.acquisitions)}</small></strong></div><div className={styles.track} aria-hidden="true"><span style={{ width: `${share}%`, background: row.color }} /></div></li>;
          })}</ul>
        </section>
        <section className={styles.card} aria-labelledby="conversion-title">
          <h2 id="conversion-title">From discovery to subscription</h2><p className={styles.description}>A sample acquisition cohort for the selected period.</p>
          <div className={styles.conversion}><strong>{conversion ?? "N/A"}{conversion !== null && <span>%</span>}</strong><p>registration-to-paid conversion</p></div>
          <dl className={styles.funnel}><div><dt>Completed registrations</dt><dd>{number(totals.acquisitions)}</dd></div><div><dt>First-time paid subscribers</dt><dd>{number(totals.subscribers)}</dd></div></dl>
          <p className={styles.footnote}>Each sample registrant belongs to one acquisition source. Organic social means unpaid social content; unknown means attribution is unavailable. Website visits from tagged ads remain paid advertising.</p>
        </section>
      </div>

      <section className={`${styles.card} ${styles.breakdown}`} aria-labelledby="subscription-title">
        <h2 id="subscription-title">Subscription breakdown</h2>
        <p className={styles.description}>First-time paid subscriptions for {periodLabel}. Every subscriber has one plan and one pricing category.</p>
        <div className={styles.toolbar}>
          <label htmlFor="subscription-source">Subscription source<select id="subscription-source" value={subscriptionSource} onChange={event => setSubscriptionSource(event.target.value)}>
            <option value="all">All sources</option>{sources.map(source => <option key={source.name} value={source.name}>{source.name}</option>)}
          </select></label>
          <span>{number(subscriptionCount)} paid subscribers · Filter applies to this section</span>
        </div>
        <div className={styles.subscriptionSummary}>
          {subscriptionGroups.map(group => {
            const count = group.rows.reduce((total, row) => total + row.subscribers, 0);
            return <article key={group.label}><span>{group.dimension}</span><h3>{group.label}</h3><strong>{number(count)}</strong><p>{subscriptionCount ? `${(count / subscriptionCount * 100).toFixed(1)}% of paid subscribers` : "No paid subscribers"}</p></article>;
          })}
        </div>
        <div className={styles.tableScroll} role="region" aria-label="Subscription plan and pricing table" tabIndex={0}>
          <table className={styles.table}>
            <thead><tr><th scope="col">Plan</th><th scope="col">Full price</th><th scope="col">Promotional</th><th scope="col">Paid subscribers</th><th scope="col">First-payment revenue</th></tr></thead>
            <tbody>{(["Monthly", "Annual"] as const).map(plan => {
              const full = subscriptions.find(row => row.plan === plan && row.pricing === "Full price")!;
              const promo = subscriptions.find(row => row.plan === plan && row.pricing === "Promotional")!;
              return <tr key={plan}><th scope="row">{plan}</th><td>{number(full.subscribers)}<small className={styles.recordId}>{money(full.revenue)} revenue</small></td><td>{number(promo.subscribers)}<small className={styles.recordId}>{money(promo.revenue)} revenue</small></td><td>{number(full.subscribers + promo.subscribers)}</td><td>{money(full.revenue + promo.revenue)}</td></tr>;
            })}</tbody>
            <tfoot><tr><th scope="row">Total</th><td>{number(subscriptions.filter(row => row.pricing === "Full price").reduce((total, row) => total + row.subscribers, 0))}</td><td>{number(subscriptions.filter(row => row.pricing === "Promotional").reduce((total, row) => total + row.subscribers, 0))}</td><td>{number(subscriptionCount)}</td><td>{money(subscriptionRevenue)}</td></tr></tfoot>
          </table>
        </div>
        <p className={styles.footnote}>Plan and pricing are two views of the same subscribers; do not add all four summary counts together. Promotional means a discounted paid first payment, regardless of acquisition source. Free trials and complimentary access are excluded. Prices are fictional; revenue includes first payments only, not renewals, fees or refunds.</p>
      </section>

      <section className={styles.card} aria-labelledby="performance-title">
        <h2 id="performance-title">Platform and source performance</h2><p className={styles.description}>Compare paid platforms, organic social, website referrals, ambassador referrals and email marketing. All amounts are sample USD values.</p>
        <div className={styles.tableScroll} role="region" aria-label="Platform and source performance table" tabIndex={0}>
          <table className={styles.table}><thead><tr><th scope="col">Platform / source</th><th scope="col">Acquisition type</th><th scope="col">Acquisitions</th><th scope="col">Paid subscribers</th><th scope="col">Ad spend</th><th scope="col">Revenue</th><th scope="col">Subscriber CAC</th><th scope="col">ROAS</th></tr></thead><tbody>{rows.map(row => <tr key={row.name}><th scope="row"><span className={styles.dot} style={{ background: row.color }} />{row.name}</th><td>{row.source}</td><td>{number(row.acquisitions)}</td><td>{number(row.subscribers)}</td><td>{row.spend === null ? "N/A" : money(row.spend)}</td><td>{money(row.revenue)}</td><td>{cac(row.spend, row.subscribers)}</td><td>{roas(row.spend, row.revenue)}</td></tr>)}</tbody><tfoot><tr><th scope="row">All sources</th><td>—</td><td>{number(totals.acquisitions)}</td><td>{number(totals.subscribers)}</td><td>{money(totals.spend)}</td><td>{money(totals.revenue)}</td><td>—</td><td>—</td></tr></tfoot></table>
        </div>
        <p className={styles.footnote}>CAC = channel spend ÷ first-time paid subscribers. ROAS = channel revenue ÷ channel spend. Revenue is gross first-payment revenue for the registration cohort, excluding renewals; fees and refunds are not modeled. Google excludes YouTube to avoid double counting. N/A means advertising spend is not tracked for that source; it does not mean the channel has no costs.</p>
      </section>
      </>}
      <LifecycleReport range={range} />
      <section className={`${styles.card} ${styles.drilldown}`} aria-labelledby="campaign-title">
        <h2 id="campaign-title">Campaigns and advertisements</h2>
        <p className={styles.description}>Select a campaign to see its advertisements, then select an ad for its details. All results use {periodLabel}.</p>
        <div className={styles.toolbar}>
          <label htmlFor="campaign-platform">Campaign platform<select id="campaign-platform" value={platform} onChange={event => { setPlatform(event.target.value); setCampaignId(null); setAdId(null); }}>
            <option value="all">All paid platforms</option>{paidPlatforms.map(name => <option key={name} value={name}>{name}</option>)}
          </select></label>
          <span>{campaigns.length} sample campaigns · Filter applies to this section</span>
        </div>
        {campaigns.length ? <DetailTable rows={campaigns} label="Campaign" selectedId={campaign?.id} onSelect={id => { setCampaignId(id === campaignId ? null : id); setAdId(null); }} /> : <p className={styles.empty}>No sample campaigns for the selected dates.</p>}
        <div id="campaign-detail">
          {campaign && <section className={styles.detail} aria-labelledby="ads-title">
            <div className={styles.detailHeading}><div><p className={styles.eyebrow}>{campaign.platform} / {campaign.name}</p><h3 id="ads-title">Advertisements in {campaign.name}</h3></div><button type="button" className={styles.actionButton} onClick={() => { setCampaignId(null); setAdId(null); }}>Close campaign</button></div>
            <p className={styles.description}>{number(campaign.subscribers)} paid subscribers · {money(campaign.spend)} spend · {money(campaign.revenue)} revenue · {periodLabel}</p>
            <DetailTable rows={ads} label="Advertisement" selectedId={ad?.id} onSelect={id => setAdId(id === adId ? null : id)} />
            <div id="ad-detail">{ad && <section className={styles.adDetail} aria-labelledby="ad-title">
              <div className={styles.detailHeading}><h3 id="ad-title">{ad.name}</h3><button type="button" className={styles.textButton} onClick={() => setAdId(null)}>Close ad details</button></div>
              <p className={styles.description}>Sample advertisement · {ad.id} · {ad.platform}<br/>Campaign: {ad.campaignName} · {periodLabel}</p>
              <dl className={styles.adMetrics}>
                <div><dt>Registrations</dt><dd>{number(ad.acquisitions)}</dd></div><div><dt>Paid subscribers</dt><dd>{number(ad.subscribers)}</dd></div>
                <div><dt>Ad spend</dt><dd>{money(ad.spend)}</dd></div><div><dt>Revenue</dt><dd>{money(ad.revenue)}</dd></div>
                <div><dt>Subscriber CAC</dt><dd>{cac(ad.spend, ad.subscribers)}</dd></div><div><dt>ROAS</dt><dd>{roas(ad.spend, ad.revenue)}</dd></div>
              </dl>
            </section>}</div>
          </section>}
        </div>
        <p className={styles.footnote}>Fictional campaign and ad IDs are shown for reference. Revenue is gross first-payment revenue for the selected registration cohort; renewals, fees and refunds are excluded. This section includes paid advertising campaigns only. Organic social, website referrals, ambassador referrals, email marketing and unknown sources are reported above.</p>
      </section>
      </>}
    </div>
  );
}
