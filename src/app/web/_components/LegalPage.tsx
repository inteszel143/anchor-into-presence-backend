import Image from "next/image";
import Link from "next/link";
import styles from "./legal.module.css";

export default function LegalPage({ kind, html }: { kind: "privacy" | "terms"; html: string }) {
  const isPrivacy = kind === "privacy";
  const title = isPrivacy
    ? { display: "Privacy policy", lowercase: "privacy policy" }
    : { display: "Terms & conditions", lowercase: "terms and conditions" };
  // The editor stores spaces as NBSPs. Allow normal wrapping without changing wording.
  const content = html.replace(/&nbsp;|&#160;|&#x0*a0;|\u00a0/gi, " ");

  return (
    <div className={styles.page} id="top">
      <a className={styles.skipLink} href="#legal-content">Skip to {title.lowercase}</a>
      <header className={styles.header}>
        <Link href="/" className={styles.brand} aria-label="Anchor Into Presence home">
          <Image src="/assets/images/anchor-into-presence-logo.png" alt="" width={44} height={44} />
          <span>Anchor Into<br />Presence</span>
        </Link>
        <nav aria-label="Main navigation" className={styles.navigation}>
          <Link href={isPrivacy ? "/web/terms" : "/web/privacy"}>{isPrivacy ? "Terms" : "Privacy"}</Link>
          <Link href="/web/support">Support <span aria-hidden="true">↗</span></Link>
        </nav>
      </header>

      <main className={styles.main}>
        <div className={styles.intro}>
          <span className={styles.eyebrow}>Anchor Into Presence · Legal</span>
          <h1>{title.display}</h1>
          <p>{isPrivacy ? "How we collect, use, and protect your information." : "The terms and conditions for using Anchor Into Presence."}</p>
        </div>
        <div className={styles.layout}>
          <aside className={styles.sidebar} aria-label="Related information">
            <span className={styles.eyebrow}>Legal & support</span>
            <nav aria-label="Legal navigation">
              <Link href="/web/privacy" aria-current={isPrivacy ? "page" : undefined}>Privacy policy <span aria-hidden="true">↗</span></Link>
              <Link href="/web/terms" aria-current={!isPrivacy ? "page" : undefined}>Terms of use <span aria-hidden="true">↗</span></Link>
              <Link href="/web/support">Help & support <span aria-hidden="true">↗</span></Link>
            </nav>
            <div className={styles.help}>
              <h2>Have a question?</h2>
              <p>Get in touch with our team for help with your {isPrivacy ? "privacy" : "terms and conditions"} questions.</p>
              <Link href="/web/support">Contact support <span aria-hidden="true">→</span></Link>
            </div>
          </aside>
          <article id="legal-content" tabIndex={-1} className={styles.policy}
            aria-label={title.display} dangerouslySetInnerHTML={{ __html: content }} />
        </div>
        <div className={styles.backToTop}><a href="#top">Back to top ↑</a></div>
      </main>

      <footer className={styles.footer}>
        <span>© {new Date().getFullYear()} Anchor Into Presence</span>
        <nav aria-label="Footer navigation">
          <Link href="/web/privacy" aria-current={isPrivacy ? "page" : undefined}>Privacy</Link>
          <Link href="/web/terms" aria-current={!isPrivacy ? "page" : undefined}>Terms</Link>
          <Link href="/web/support">Support</Link>
        </nav>
      </footer>
    </div>
  );
}
