"use client";

import { useState } from "react";
import { BarChart3, CreditCard, FlaskConical, Users, Wallet } from "lucide-react";
import { getSampleReport, samplePeriods } from "./mockData";
import styles from "./advertising.module.css";

const number = (value: number) => value.toLocaleString("en-US");
const money = (value: number) => value.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });

export default function AdvertisingPage() {
  const [period, setPeriod] = useState<keyof typeof samplePeriods>("month");
  const { rows, totals } = getSampleReport(period);
  const metrics = [
    { label: "Total acquisitions", value: number(totals.acquisitions), note: "Completed registrations across all sources", icon: Users },
    { label: "Paid subscribers", value: number(totals.subscribers), note: "New registrants with a first paid subscription", icon: CreditCard },
    { label: "Advertising spend", value: money(totals.spend), note: "Combined spend across the four paid channels", icon: Wallet },
    { label: "Subscription revenue", value: money(totals.revenue), note: "First subscription payments from new registrants", icon: BarChart3 },
  ];

  return (
    <div className={styles.page}>
      <header className={styles.heading}>
        <div><p className={styles.eyebrow}>Growth overview</p><h1>Advertising analytics</h1><p>See how people discover Anchor Into Presence and become subscribers.</p></div>
        <span className={styles.badge}><FlaskConical size={15} aria-hidden="true" /> Mock data</span>
      </header>

      <div className={styles.notice}><FlaskConical size={20} aria-hidden="true" /><p><strong>A preview with sample numbers.</strong> All figures are fictional, including the full November period. This view is not connected to advertising accounts or live subscription data.</p></div>

      <div className={styles.toolbar}>
        <label htmlFor="sample-period">Sample period<select id="sample-period" value={period} onChange={event => setPeriod(event.target.value as keyof typeof samplePeriods)}>{Object.entries(samplePeriods).map(([key, value]) => <option key={key} value={key}>{value.label}</option>)}</select></label>
        <span>Currency: USD · Sample reporting timezone: UTC</span>
      </div>

      <div aria-live="polite" aria-atomic="true" className={styles.srOnly}>Sample report for {samplePeriods[period].label}: {number(totals.acquisitions)} registrations and {number(totals.subscribers)} paid subscribers.</div>
      <section className={styles.metrics} aria-label="Advertising summary">
        {metrics.map(({ label, value, note, icon: Icon }) => <article className={styles.metric} key={label}><div className={styles.metricTitle}><span>{label}</span><Icon size={19} aria-hidden="true" /></div><strong>{value}</strong><p>{note}</p></article>)}
      </section>

      <div className={styles.columns}>
        <section className={styles.card} aria-labelledby="acquisition-title">
          <h2 id="acquisition-title">Acquisition by platform</h2><p className={styles.description}>Share of all sample registrations, including organic and unknown sources.</p>
          <ul className={styles.sources}>{rows.map(row => {
            const share = row.acquisitions / totals.acquisitions * 100;
            return <li key={row.name}><div><span>{row.name}</span><strong>{share.toFixed(0)}% <small>· {number(row.acquisitions)}</small></strong></div><div className={styles.track} aria-hidden="true"><span style={{ width: `${share}%`, background: row.color }} /></div></li>;
          })}</ul>
        </section>
        <section className={styles.card} aria-labelledby="conversion-title">
          <h2 id="conversion-title">From discovery to subscription</h2><p className={styles.description}>A sample acquisition cohort for the selected period.</p>
          <div className={styles.conversion}><strong>{(totals.subscribers / totals.acquisitions * 100).toFixed(1)}<span>%</span></strong><p>registration-to-paid conversion</p></div>
          <dl className={styles.funnel}><div><dt>Completed registrations</dt><dd>{number(totals.acquisitions)}</dd></div><div><dt>First-time paid subscribers</dt><dd>{number(totals.subscribers)}</dd></div></dl>
          <p className={styles.footnote}>Each sample registrant belongs to one source. Organic means a known unpaid source; unknown means attribution is unavailable.</p>
        </section>
      </div>

      <section className={styles.card} aria-labelledby="performance-title">
        <h2 id="performance-title">Platform performance</h2><p className={styles.description}>Compare acquisition costs and first-payment revenue. All amounts are sample USD values.</p>
        <div className={styles.tableScroll} role="region" aria-label="Platform performance table" tabIndex={0}>
          <table className={styles.table}><thead><tr><th scope="col">Platform</th><th scope="col">Acquisitions</th><th scope="col">Paid subscribers</th><th scope="col">Ad spend</th><th scope="col">Revenue</th><th scope="col">Subscriber CAC</th><th scope="col">ROAS</th></tr></thead><tbody>{rows.map(row => <tr key={row.name}><th scope="row"><span className={styles.dot} style={{ background: row.color }} />{row.name}</th><td>{number(row.acquisitions)}</td><td>{number(row.subscribers)}</td><td>{row.spend === null ? "N/A" : money(row.spend)}</td><td>{money(row.revenue)}</td><td>{row.spend === null ? "N/A" : money(row.spend / row.subscribers)}</td><td>{row.spend === null ? "N/A" : `${(row.revenue / row.spend).toFixed(2)}×`}</td></tr>)}</tbody><tfoot><tr><th scope="row">All sources</th><td>{number(totals.acquisitions)}</td><td>{number(totals.subscribers)}</td><td>{money(totals.spend)}</td><td>{money(totals.revenue)}</td><td>—</td><td>—</td></tr></tfoot></table>
        </div>
        <p className={styles.footnote}>CAC = channel spend ÷ first-time paid subscribers. ROAS = channel revenue ÷ channel spend. Revenue is gross first-payment revenue for the registration cohort, excluding renewals; fees and refunds are not modeled. Google excludes YouTube to avoid double counting.</p>
      </section>
    </div>
  );
}
