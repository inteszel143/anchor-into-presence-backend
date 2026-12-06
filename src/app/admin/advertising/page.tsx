"use client";

import { useEffect, useState } from "react";
import { LoaderCircle } from "lucide-react";
import { dateRangeError, reportPeriods, paymentTotals, type DateRange, type MarketingReport } from "@/lib/marketing/report";
import styles from "./advertising.module.css";
import MetaDeliveryStatus from "./MetaDeliveryStatus";
import SubscriberRetention from "./SubscriberRetention";
import TrackingLinks from "./TrackingLinks";
import AppleFinancialReport from "./AppleFinancialReport";
import GoogleFinancialReport from "./GoogleFinancialReport";
import MetaAdvertisingReport from "./MetaAdvertisingReport";
import type { MetaReport } from "@/lib/marketing/metaReport";

const number = (value: number) => value.toLocaleString("en-US");

export default function MarketingAnalyticsPage() {
  const [view, setView] = useState<"overview" | "links">("overview");
  const [period, setPeriod] = useState("last30");
  const [draft, setDraft] = useState<DateRange>({ start: "", end: "" });
  const [range, setRange] = useState<DateRange | null>(null);
  const [dateError, setDateError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<MarketingReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [metaReport, setMetaReport] = useState<MetaReport | null>(null);
  const [metaError, setMetaError] = useState<string | null>(null);
  const [loadingAction, setLoadingAction] = useState<"apply" | "refresh" | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [currency, setCurrency] = useState("");
  useEffect(() => { const initial = reportPeriods().last30; setDraft({ start: initial.start, end: initial.end }); setRange({ start: initial.start, end: initial.end }); }, []);
  useEffect(() => {
    if (!range) return;
    const controller = new AbortController();
    // Keep feedback visible even when a cached/fast response completes immediately.
    const minimumFeedback = new Promise<void>(resolve => {
      const timer = window.setTimeout(resolve, 650);
      controller.signal.addEventListener("abort", () => { window.clearTimeout(timer); resolve(); }, { once: true });
    });
    setLoading(true); setReport(null); setError(null); setMetaReport(null); setMetaError(null);
    const loadBackend = async () => {
      try {
        const response = await fetch(`/api/admin/marketing-analytics?${new URLSearchParams(range)}`, { cache: "no-store", signal: controller.signal });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Marketing data could not be loaded.");
        if (!Array.isArray(data.groups) || !Array.isArray(data.currencies) || !data.summary || data.range?.start !== range.start || data.range?.end !== range.end) throw new Error("The server returned an invalid report. Please retry.");
        if (!controller.signal.aborted) setReport(data);
      } catch (failure) {
        if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : "Marketing data could not be loaded.");
      }
    };
    const loadMeta = async () => {
      try {
        const response = await fetch(`/api/admin/marketing-analytics/meta?${new URLSearchParams({ ...range, ...(refresh > 0 ? { refresh: "true" } : {}) })}`, { cache: "no-store", signal: controller.signal });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Meta reports could not be loaded.");
        if (!Array.isArray(data.rows) || !data.account || data.range?.start !== range.start || data.range?.end !== range.end) throw new Error("Meta returned an invalid report. Please retry.");
        if (!controller.signal.aborted) setMetaReport(data);
      } catch (failure) {
        if (!controller.signal.aborted) setMetaError(failure instanceof Error ? failure.message : "Meta reports could not be loaded.");
      }
    };
    void Promise.all([loadBackend(), loadMeta(), minimumFeedback]).finally(() => {
      if (!controller.signal.aborted) { setLoading(false); setLoadingAction(null); }
    });
    return () => controller.abort();
  }, [range, refresh]);
  const selectedCurrency = report?.currencies.includes(currency) ? currency : report?.currencies[0] ?? "";
  const groups = report?.groups.filter(row => row.currency === selectedCurrency) ?? [];
  const totals = paymentTotals(groups);
  const money = (value: number) => selectedCurrency ? value.toLocaleString("en-US", { style: "currency", currency: selectedCurrency }) : "Unavailable";
  const apply = (next: DateRange, action: "apply" | null = "apply") => {
    const problem = dateRangeError(next); setDateError(problem);
    if (!problem) { setRefresh(0); setLoadingAction(action); setReport(null); setLoading(true); setRange({ start: next.start, end: next.end }); }
  };
  return <div className={styles.page}>
    <header className={styles.heading}><div><p className={styles.eyebrow}>Growth overview</p><h1>Marketing Analytics</h1><p>Verified subscription activity and Meta advertising performance.</p></div></header>
    <nav className={styles.viewSwitch} aria-label="Marketing Analytics views"><button type="button" aria-pressed={view === "overview"} onClick={() => setView("overview")}>Analytics overview</button><button type="button" aria-pressed={view === "links"} onClick={() => setView("links")}>Tracking links</button></nav>
    {view === "links" ? <TrackingLinks /> : <>
      <form className={styles.dateForm} aria-label="Filter marketing reports by date" noValidate onSubmit={event => { event.preventDefault(); if (!loading) apply(draft); }}>
        <div className={styles.toolbar}>
          <label htmlFor="report-period">Reporting period<select id="report-period" value={period} onChange={event => { const next = event.target.value; setPeriod(next); if (next !== "custom") { const dates = reportPeriods()[next as keyof ReturnType<typeof reportPeriods>]; setDraft(dates); apply(dates, null); } }}>
            {Object.entries(reportPeriods()).map(([key, dates]) => <option key={key} value={key}>{dates.label}</option>)}<option value="custom">Custom date range</option>
          </select></label>
          {(["start", "end"] as const).map(key => <label key={key} htmlFor={`report-${key}`}>{key === "start" ? "Start date" : "End date"}<input id={`report-${key}`} type="date" max={new Date().toISOString().slice(0, 10)} value={draft[key]} aria-invalid={Boolean(dateError)} aria-describedby={dateError ? "date-error" : undefined} onChange={event => { setDraft({ ...draft, [key]: event.target.value }); setPeriod("custom"); setDateError(null); }} /></label>)}
          <button type="submit" className={`${styles.actionButton} ${styles.loadingButton}`} disabled={loading} aria-busy={loadingAction === "apply"}>
            {loadingAction === "apply" && <LoaderCircle size={20} className={styles.spinner} aria-hidden="true" />}
            {loadingAction === "apply" ? "Applying…" : "Apply dates"}
          </button>
          <button type="button" className={`${styles.actionButton} ${styles.loadingButton}`} disabled={loading} aria-busy={loadingAction === "refresh"} onClick={() => { setLoadingAction("refresh"); setLoading(true); setRefresh(value => value + 1); }}>
            {loadingAction === "refresh" && <LoaderCircle size={20} className={styles.spinner} aria-hidden="true" />}
            {loadingAction === "refresh" ? "Refreshing…" : "Refresh"}
          </button>
        </div>
        {dateError && <p id="date-error" role="alert" className={styles.error}>{dateError}</p>}
        {range && <p className={styles.reportContext}>Showing {range.start} – {range.end} · Inclusive dates in UTC · Maximum 366 days{draft.start !== range.start || draft.end !== range.end ? " · Date changes not yet applied" : ""}</p>}
        <p className={styles.reportContext}>Filters apply to recorded activity and Meta advertising reports. Current periods run through today. Store financial reports use their own month selectors below.</p>
      </form>
      {loading && <p role="status" className={`${styles.empty} ${styles.loadingStatus}`}><LoaderCircle size={24} className={styles.spinner} aria-hidden="true" />Loading report…</p>}
      {error && <div role="alert" className={styles.empty}><p>{error}</p><button type="button" className={styles.actionButton} onClick={() => setRefresh(value => value + 1)}>Retry</button></div>}
      {report && <>
        <div className={styles.notice}><p><strong>Recorded activity, with limited coverage.</strong> Payments come from store-verified production records. Sandbox, free payments, test accounts and deleted accounts are excluded. Historical purchases may be missing until verified and processed. These totals are not a complete store financial statement.</p></div>
        {!report.measurementEnabled && <p className={styles.empty}>Payment measurement is disabled in the backend configuration. Previously recorded payments can still appear; new payment processing must be enabled and verified separately.</p>}
        <p className={styles.reportContext}>Retrieved {new Date(report.generatedAt).toLocaleString("en-US", { timeZone: "UTC" })} UTC · All currencies included in account and payment counts.</p>
        <section className={styles.metrics} aria-label="Marketing summary">
          {[
            ["Verified registrations", report.verifiedRegistrations, "Currently verified accounts created during this period; not app installs."],
            ["Paying accounts recorded", report.summary.payingAccounts, "Distinct accounts with a recorded payment in this period; not active subscriptions."],
            ["Verified paid transactions", report.summary.payments, "Initial payments and renewals recorded in the selected period."],
            ["Recorded renewal payments", report.summary.renewalPayments, "Successful paid renewals recorded; not a renewal success rate."],
          ].map(([label, value, note]) => <article className={styles.metric} key={label}><div className={styles.metricTitle}>{label}</div><strong>{number(value as number)}</strong><p>{note}</p></article>)}
        </section>
        {!report.summary.payments && <p className={styles.empty}>No verified production payments are recorded for these dates. This does not establish that there were no subscriptions or revenue; check payment processing and historical coverage.</p>}
        <section className={styles.card} aria-labelledby="subscription-title"><h2 id="subscription-title">Subscription breakdowns</h2><p className={styles.description}>Payment dates determine this report. A subscriber can have multiple transactions. Amounts are gross, before platform fees and refunds.</p>
          {selectedCurrency && <label htmlFor="report-currency">Revenue currency <select id="report-currency" value={selectedCurrency} onChange={event => setCurrency(event.target.value)}>{report.currencies.map(code => <option key={code} value={code}>{code}</option>)}</select></label>}
          <p className={styles.reportContext}>Revenue and tables below use {selectedCurrency || "no recorded currency"} only. Currencies are never combined or converted.</p>
          <div className={styles.tableScroll} role="region" aria-label="Verified payments by plan" tabIndex={0}><table className={styles.table}><thead><tr><th scope="col">Plan</th><th scope="col">Initial payments</th><th scope="col">Renewal payments</th><th scope="col">Total payments</th><th scope="col">Gross revenue</th></tr></thead><tbody>
            {(["monthly", "yearly"] as const).map(plan => { const total = paymentTotals(groups.filter(row => row.plan === plan)); return <tr key={plan}><th scope="row">{plan === "monthly" ? "Monthly" : "Annual"}</th><td>{number(total.initialPayments)}</td><td>{number(total.renewalPayments)}</td><td>{number(total.payments)}</td><td>{money(total.gross)}</td></tr>; })}
          </tbody><tfoot><tr><th scope="row">Total</th><td>{number(totals.initialPayments)}</td><td>{number(totals.renewalPayments)}</td><td>{number(totals.payments)}</td><td>{money(totals.gross)}</td></tr></tfoot></table></div>
          <h3 className={styles.pricingHeading}>Promotional and full-price payments</h3>
          <p className={styles.description}>Pricing is classified for each payment, so a subscription can begin with an offer and renew at full price. Totals below reconcile to the plan totals above.</p>
          <div className={styles.tableScroll} role="region" aria-label="Subscription payments by plan and pricing" tabIndex={0}><table className={styles.table}>
            <thead><tr><th scope="col">Plan / pricing</th><th scope="col">Initial payments</th><th scope="col">Renewal payments</th><th scope="col">Total payments</th><th scope="col">Gross revenue</th></tr></thead>
            <tbody>{(["monthly", "yearly"] as const).flatMap(plan => (["promotional", "full_price", "unknown"] as const).map(pricing => {
              const total = paymentTotals(groups.filter(row => row.plan === plan && (row.pricing ?? "unknown") === pricing));
              const label = pricing === "promotional" ? "Promotional" : pricing === "full_price" ? "Full price" : "Unclassified";
              return <tr key={`${plan}-${pricing}`}><th scope="row">{plan === "monthly" ? "Monthly" : "Annual"}<small className={styles.recordId}>{label}</small></th><td>{number(total.initialPayments)}</td><td>{number(total.renewalPayments)}</td><td>{number(total.payments)}</td><td>{money(total.gross)}</td></tr>;
            }))}</tbody>
            <tfoot><tr><th scope="row">Total</th><td>{number(totals.initialPayments)}</td><td>{number(totals.renewalPayments)}</td><td>{number(totals.payments)}</td><td>{money(totals.gross)}</td></tr></tfoot>
          </table></div>
          <p className={styles.footnote}>Promotional includes paid introductory, promotional, offer-code and win-back offers verified by Apple. Full price means no offer was reported on the verified transaction; it does not compare against today’s list price. Older records and Google payments without verified pricing evidence are unclassified. Free trials and complimentary access are excluded from these paid-payment totals.</p>
        </section>
        <section className={styles.card}>
          <h2>Revenue by store</h2>
          <div className={styles.tableScroll} role="region" aria-label="Revenue by store" tabIndex={0}>
            <table className={styles.table}>
              <thead><tr><th scope="col">Store</th><th scope="col">Initial gross</th><th scope="col">Renewal gross</th><th scope="col">Total gross</th></tr></thead>
              <tbody>{(["ios", "android"] as const).map(store => {
                const total = paymentTotals(groups.filter(row => row.store === store));
                return <tr key={store}>
                  <th scope="row">{store === "ios" ? "Apple App Store" : "Google Play"}</th>
                  {total.payments > 0 ? <><td>{money(total.initialGross)}</td><td>{money(total.renewalGross)}</td><td>{money(total.gross)}</td></> :
                    <td colSpan={3}>No recorded payments for this period{selectedCurrency ? ` in ${selectedCurrency}` : ""}.</td>}
                </tr>;
              })}</tbody>
            </table>
          </div>
          <p className={styles.footnote}>Purchase totals are gross, before fees and refunds. Use the Apple financial report below for settled amounts and net proceeds.</p>
        </section>
        <section className={styles.card} aria-labelledby="net-revenue-title">
          <h2 id="net-revenue-title">Net revenue after fees and refunds</h2>
          <p className={styles.description}>Published store financial reports show settled proceeds after reported deductions and returns. Select a reporting month below; these totals are separate from the purchase-date filters and gross payment totals.</p>
          <AppleFinancialReport />
          <GoogleFinancialReport />
        </section>
        <MetaDeliveryStatus report={report} />
        <SubscriberRetention groups={groups} currency={selectedCurrency} renewingAccounts={report.summary.renewingAccounts ?? 0} start={report.range.start} end={report.range.end} />
        <div className={styles.columns}>
          <section className={styles.card}><h2>Acquisition by source</h2><p className={styles.empty}>Unavailable</p><p className={styles.description}>Paid advertising, organic social, website referrals, ambassador referrals and email marketing require attribution connected to installs and subscriptions. Tracking links are available, but do not yet provide this attribution.</p></section>
        </div>
      </>}
      <MetaAdvertisingReport key={`${range?.start}:${range?.end}:${refresh}`} report={metaReport} loading={loading} error={metaError} onRetry={() => setRefresh(value => value + 1)} />
    </>}
  </div>;
}
