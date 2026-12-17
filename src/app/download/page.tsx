import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight, Leaf, Heart, Sun, Smartphone } from 'lucide-react';
import styles from './download.module.css';
import DownloadButtons from './DownloadButtons';

export const metadata: Metadata = {
  title: 'Download the app | Anchor Into Presence',
  description: 'Make room for a moment of presence. Download Anchor Into Presence for iPhone, iPad, or Android.',
  alternates: { canonical: 'https://admin.anchorintopresence.com/download' },
};

export default function DownloadPage() {
  return <div className={styles.page} data-download-page>
    <a className={styles.skip} href="#begin">Skip to downloads</a>
    <header className={styles.header}>
      <Link className={styles.brand} href="/" aria-label="Anchor Into Presence home">
        <Image src="/assets/images/anchor-into-presence-logo.png" alt="" width={48} height={48} priority />
        <span>Anchor Into<span>Presence</span></span>
      </Link>
      <Link className={styles.support} href="/web/support">Need a little help? <ArrowRight size={16} aria-hidden="true" /></Link>
    </header>
    <main className={styles.main}>
      <section className={styles.hero} aria-labelledby="download-title">
        <div className={styles.copy}>
          <span className={styles.eyebrow}><span /> YOUR DAILY MOMENT OF PRESENCE</span>
          <h1 id="download-title">A quieter moment.<br /><em>Always with you.</em></h1>
          <p className={styles.intro}>Come back to your breath, find your steadiness, and make a little space for yourself. Your daily practice starts here.</p>
          <DownloadButtons />
          <p className={styles.devices}><Smartphone size={15} aria-hidden="true" /> Available for iPhone, iPad & Android</p>
          <p className={styles.membership}>Free to download. Full access to meditations, Community, and Track requires a paid subscription. View plans and pricing in the app before subscribing.</p>
        </div>
        <div className={styles.art} aria-hidden="true">
          <div className={styles.orbit} />
          <span className={styles.artLabel}>BREATHE. ARRIVE. BEGIN AGAIN.</span>
          <Image className={styles.heroImage} src="/assets/images/landing/wellness-hero.png" alt="" fill sizes="(max-width: 800px) 90vw, 48vw" priority />
          <div className={styles.artNote}><Leaf size={22} /><span>A little space.<br /><strong>Just for you.</strong></span></div>
        </div>
      </section>
      <section className={styles.rituals} aria-label="Inside your practice">
        <div><Sun size={22} aria-hidden="true" /><span><strong>Begin with intention</strong><small>Guided meditations for your daily ritual.</small></span></div>
        <div><Heart size={22} aria-hidden="true" /><span><strong>Feel a little more connected</strong><small>A community to share the journey.</small></span></div>
        <div><Leaf size={22} aria-hidden="true" /><span><strong>Grow at your own pace</strong><small>Reflect, check in, and follow your practice.</small></span></div>
      </section>
    </main>
    <footer className={styles.footer}>
      <span>Begin anchored. Move through your day aligned.</span>
      <nav aria-label="Legal and support"><Link href="/web/privacy">Privacy</Link><Link href="/web/terms">Terms of Use</Link><Link href="/web/support">Support</Link></nav>
    </footer>
  </div>;
}
