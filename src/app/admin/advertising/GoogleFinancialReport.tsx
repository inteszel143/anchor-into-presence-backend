"use client";

import { useEffect, useRef, useState } from 'react';
import { FileSearch } from 'lucide-react';
import styles from './advertising.module.css';

/** Layout only. No report request is made until the Google source is connected. */
export default function GoogleFinancialReport() {
  const [month, setMonth] = useState('');
  const [showSetup, setShowSetup] = useState(false);
  const monthInput = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    const now = new Date();
    setMonth(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)).toISOString().slice(0, 7));
  }, []);

  return <div className={styles.detail}>
    <h3>Google Play financial report</h3>
    <p className={styles.description}>Sales, refunds and net earnings reported by Google Play. Choose a reporting month; the purchase-date filter above does not apply to this report.</p>
    <form className={styles.toolbar} onSubmit={event => { event.preventDefault(); setShowSetup(true); }}>
      <label htmlFor="google-report-month">Google Play reporting month<input ref={monthInput} id="google-report-month" type="month" required min="2008-01" value={month} onChange={event => { setMonth(event.target.value); setShowSetup(false); }} /></label>
      <button className={styles.actionButton} type="submit" disabled={!month} aria-describedby="google-finance-setup">Load financial report</button>
    </form>
    {!showSetup && <p id="google-finance-setup" className={styles.reportContext}>Connect Google Play reports to load monthly earnings, refunds, fees and taxes.</p>}
    {showSetup && <div className={styles.financeEmpty}>
      <FileSearch size={30} strokeWidth={1.5} aria-hidden="true" />
      <div role="status">
        <h4>Google Play reports aren’t connected yet</h4>
        <p id="google-finance-setup">Connect your Google Play financial reports to load earnings for the selected month. No financial data has been requested.</p>
        <p>You can find your earnings reports in Google Play Console under Play apps reports → Financial.</p>
      </div>
      <div className={styles.financeEmptyActions}>
        <button type="button" className={styles.actionButton} onClick={() => monthInput.current?.focus()}>Choose another month</button>
        <a href="https://play.google.com/console/" target="_blank" rel="noopener noreferrer">Open Google Play Console<span className={styles.srOnly}> (opens in a new tab)</span></a>
      </div>
    </div>}
  </div>;
}
