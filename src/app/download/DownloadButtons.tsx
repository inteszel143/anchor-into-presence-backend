"use client";

import { useEffect, useState } from 'react';
import Image from 'next/image';
import { ArrowRight } from 'lucide-react';
import styles from './download.module.css';

export default function DownloadButtons() {
  const [token, setToken] = useState<string | null>(null);
  const [choice, setChoice] = useState<'ask' | 'allowed' | 'off'>('ask');
  const [withdrawalFailed, setWithdrawalFailed] = useState(false);
  useEffect(() => {
    const ids = new URLSearchParams(window.location.search).getAll('aip_link');
    if (ids.length !== 1 || !/^[a-f\d]{24}$/i.test(ids[0])) return;
    const controller = new AbortController();
    fetch(`/api/marketing/link-measurement?${new URLSearchParams({ linkId: ids[0] })}`, { cache: 'no-store', credentials: 'omit', signal: controller.signal })
      .then(async response => {
        if (response.status !== 200) return;
        const result = await response.json();
        if (!controller.signal.aborted && typeof result.token === 'string') setToken(result.token);
      }).catch(() => { /* Downloads remain available when optional measurement fails. */ });
    return () => controller.abort();
  }, []);

  const send = async (event: 'visit' | 'app_store' | 'google_play' | 'withdraw') => {
    if (!token) return false;
    try {
      const response = await fetch('/api/marketing/link-measurement', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'omit',
        body: JSON.stringify({ token, event, consent: event !== 'withdraw' }), keepalive: true,
      });
      return response.ok;
    } catch { return false; }
  };
  const stop = async () => {
    setChoice('off');
    setWithdrawalFailed(!await send('withdraw'));
  };
  return <>
    <div className={styles.downloads} id="begin" aria-label="Download the app">
      <a className={styles.store} href="https://apps.apple.com/app/id6751270555" onClick={() => { if (choice === 'allowed') void send('app_store'); }} aria-label="Download Anchor Into Presence on the App Store">
        <Image src="/assets/images/apple-icon.svg" alt="" width={28} height={32} />
        <span><small>Download on the</small><strong>App Store</strong></span><ArrowRight size={19} aria-hidden="true" />
      </a>
      <a className={styles.store} href="https://play.google.com/store/apps/details?id=com.mediation.mindfullyevolve.mindfully_evolve_app" onClick={() => { if (choice === 'allowed') void send('google_play'); }} aria-label="Get Anchor Into Presence on Google Play">
        <svg width="28" height="32" viewBox="0 0 28 32" fill="none" aria-hidden="true">
          <path d="M3 2.2 15.5 16 3 29.8c-.7-.4-1-1.1-1-2V4.2c0-.9.3-1.6 1-2Z" fill="#4285F4" />
          <path d="M3 2.2 20.1 12l-4.6 4L3 2.2Z" fill="#34A853" />
          <path d="M3 29.8 15.5 16l4.6 4L3 29.8Z" fill="#EA4335" />
          <path d="m15.5 16 4.6-4 5.1 3c1.1.6 1.1 1.4 0 2l-5.1 3-4.6-4Z" fill="#FBBC05" />
        </svg>
        <span><small>Get it on</small><strong>Google Play</strong></span><ArrowRight size={19} aria-hidden="true" />
      </a>
    </div>
    {token && <div className={styles.measurementChoice}>
      {choice === 'ask' ? <>
        <p>May we count this visit and your app-store button clicks to understand which campaign brought you here? This is optional. These measurement records last up to 90 days and are not linked to your app account.</p>
        <div><button type="button" onClick={() => { setChoice('allowed'); void send('visit'); }}>Allow measurement</button><button type="button" onClick={() => setChoice('off')}>Not now</button></div>
      </> : choice === 'allowed' ? <p>Measurement is on for this visit. <button type="button" onClick={() => void stop()}>Stop measurement</button></p> : <p role="status">Measurement is off for this visit.</p>}
      {withdrawalFailed && <p role="alert">We could not confirm removal of this visit’s earlier measurement. <button type="button" onClick={() => void stop()}>Retry removal</button></p>}
    </div>}
  </>;
}
