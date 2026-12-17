"use client";

import { useEffect, useRef, useState } from 'react';
import { buildMarketingLink, marketingChannels, type LinkInput, type MarketingChannel, type SavedMarketingLink } from '@/lib/marketing/links';
import styles from './advertising.module.css';
import { appDownloadUrl } from '@/lib/marketing/download';
import TrackingLinkActivity from './TrackingLinkActivity';

const initial: LinkInput = {
  name: '', destination: appDownloadUrl, channel: 'email',
  source: 'newsletter', campaign: '', content: '',
};
type LinkList = { items: SavedMarketingLink[]; total: number; pages: number; measurementEnabled?: boolean };

export default function TrackingLinks() {
  const [form, setForm] = useState<LinkInput>(initial);
  const [generated, setGenerated] = useState<ReturnType<typeof buildMarketingLink> | null>(null);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [list, setList] = useState<LinkList>({ items: [], total: 0, pages: 1 });
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState('');
  const [activityLink, setActivityLink] = useState<string | null>(null);
  const titleInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setListError('');
    fetch(`/api/admin/marketing-links?q=${encodeURIComponent(query)}&page=${page}`, { signal: controller.signal, cache: 'no-store' })
      .then(async response => {
        const data = await response.json();
        if (!response.ok || !Array.isArray(data.items)) throw new Error(data.error ?? 'Saved links are unavailable.');
        if (!controller.signal.aborted) setList(data);
      })
      .catch(error => { if (!controller.signal.aborted) setListError(error instanceof Error ? error.message : 'Could not load saved links.'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [query, page, revision]);

  function change(values: Partial<LinkInput>) {
    setForm(previous => ({ ...previous, ...values })); setGenerated(null); setError(''); setFeedback('');
  }
  async function copy(url: string) {
    try { await navigator.clipboard.writeText(url); setFeedback('Link copied.'); }
    catch { setFeedback('Clipboard unavailable. Select the displayed URL and copy it manually.'); }
  }
  async function save() {
    if (!generated || saving) return;
    setSaving(true); setError(''); setFeedback('');
    try {
      const response = await fetch('/api/admin/marketing-links', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(generated) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? 'Could not save the link.');
      setFeedback(result.existing ? 'This link is already in the shared library.' : 'Link saved to the shared library.');
      setSearch(''); setQuery(''); setPage(1); setRevision(previous => previous + 1);
    } catch (error) { setError(error instanceof Error ? error.message : 'Could not save the link.'); }
    finally { setSaving(false); }
  }
  function reuse(link: SavedMarketingLink) {
    setForm({ name: `${link.name.slice(0, 100)} (copy)`, destination: link.destination, channel: link.channel,
      source: link.source, campaign: link.campaign, content: link.content });
    setGenerated(null); setError(''); setFeedback('Details loaded. Change the campaign or placement for the new promotion, then generate a new link.');
    titleInput.current?.focus();
    titleInput.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  return <div>
    <section className={styles.card} aria-labelledby="tracking-links-title">
      <h2 id="tracking-links-title">Create a tracking link</h2>
      <p className={styles.description}>Create links for newsletters, ambassador promotions, social posts and other campaigns. Reuse a saved link as the starting point for your next promotion.</p>
      <p className={styles.linkNotice}>Generated links carry campaign tags. {list.measurementEnabled ? 'For saved links to our download page, copy the measurement link to count consented visits and store-button clicks.' : 'Download-link click measurement is not enabled.'} App installs and subscriptions are not yet connected to these campaigns. Account and verified payment totals are available in Analytics overview.</p>
      <form onSubmit={event => { event.preventDefault(); setError(''); setFeedback(''); try { setGenerated(buildMarketingLink(form)); } catch (error) { setGenerated(null); setError(error instanceof Error ? error.message : 'Check the link details.'); } }} noValidate>
        <fieldset className={styles.linkFields} disabled={saving}>
          <legend className={styles.srOnly}>Marketing link details</legend>
          <label htmlFor="link-name">Link name<input ref={titleInput} id="link-name" value={form.name} maxLength={120} placeholder="January 2027 newsletter - app feature" onChange={event => change({ name: event.target.value })} /><small>A label for your shared library.</small></label>
          <label htmlFor="link-channel">Marketing channel<select id="link-channel" value={form.channel} onChange={event => { const channel = event.target.value as MarketingChannel; change({ channel, source: marketingChannels[channel].source }); }}>{Object.entries(marketingChannels).map(([key, value]) => <option key={key} value={key}>{value.label}</option>)}</select></label>
          <label className={styles.wideField} htmlFor="link-destination">Destination URL<input id="link-destination" type="url" value={form.destination} maxLength={1800} onChange={event => change({ destination: event.target.value })} /><small>Defaults to the app-download landing page. You can choose another public HTTPS page. Check the destination before sharing.</small></label>
          <label htmlFor="link-source">Source<input id="link-source" value={form.source} maxLength={80} placeholder="newsletter, instagram or ambassador label" onChange={event => change({ source: event.target.value })} /><small>Where the link will be shared.</small></label>
          <label htmlFor="link-campaign">Campaign<input id="link-campaign" value={form.campaign} maxLength={80} placeholder="january_2027_newsletter" onChange={event => change({ campaign: event.target.value })} /><small>Use a new campaign for each newsletter edition or initiative.</small></label>
          <label htmlFor="link-content">Placement or creative (optional)<input id="link-content" value={form.content} maxLength={80} placeholder="app_button, footer or story_01" onChange={event => change({ content: event.target.value })} /><small>Distinguishes links within the same campaign.</small></label>
          <div className={styles.linkHelp}><strong>Consistent naming</strong><p>Campaign tags use lowercase letters and underscores. Use public campaign labels, not customer names, email addresses or private information.</p><p>Example: keep <b>newsletter</b> as the source and change <b>january_2027_newsletter</b> to <b>february_2027_newsletter</b> next month.</p></div>
          <div className={styles.linkActions}><button className={styles.actionButton} type="submit">Generate link</button></div>
        </fieldset>
      </form>
      {error && <p className={styles.error} role="alert">{error}</p>}
      {generated && <div className={styles.generatedLink}>
        <label htmlFor="generated-url">Campaign-tagged URL<textarea id="generated-url" readOnly value={generated.url} rows={3} onFocus={event => event.target.select()} /></label>
        <dl className={styles.tagSummary}><div><dt>Source</dt><dd>{generated.source}</dd></div><div><dt>Medium</dt><dd>{marketingChannels[generated.channel].medium}</dd></div><div><dt>Campaign</dt><dd>{generated.campaign}</dd></div><div><dt>Placement</dt><dd>{generated.content || 'Not set'}</dd></div></dl>
        <div className={styles.linkActions}><button type="button" className={styles.actionButton} onClick={() => copy(generated.url)}>Copy generated link</button><button type="button" className={styles.actionButton} disabled={saving} onClick={save}>{saving ? 'Saving…' : 'Save to shared library'}</button><a href={generated.url} target="_blank" rel="noopener noreferrer" className={styles.textButton}>Open destination</a></div>
        <p className={styles.footnote}>Existing UTM campaign tags in the destination are replaced. Other query parameters and page anchors are preserved. A tagged link alone does not provide deferred app-install attribution.</p>
      </div>}
      <p role="status" className={styles.linkFeedback}>{feedback}</p>
    </section>
    <section className={`${styles.card} ${styles.drilldown}`} aria-labelledby="saved-links-title">
      <h2 id="saved-links-title">Shared link library</h2>
      <p className={styles.description}>Saved links are available to authorized admins. Copy an existing link or reuse its details for a new promotion.</p>
      <form className={styles.toolbar} onSubmit={event => { event.preventDefault(); setQuery(search.trim()); setPage(1); setRevision(previous => previous + 1); }}>
        <label htmlFor="link-search">Find a link<input id="link-search" value={search} maxLength={120} placeholder="Name, campaign, source or placement" onChange={event => setSearch(event.target.value)} /></label>
        <button type="submit" className={styles.actionButton}>Search links</button>
        {query && <button type="button" className={styles.textButton} onClick={() => { setSearch(''); setQuery(''); setPage(1); }}>Clear search</button>}
      </form>
      {loading ? <p role="status">Loading saved links…</p> : listError ? <div className={styles.empty}><p role="alert">{listError}</p><button type="button" className={styles.actionButton} onClick={() => setRevision(previous => previous + 1)}>Retry loading links</button></div> : <>
        <p className={styles.reportContext}>{list.total} saved {list.total === 1 ? 'link' : 'links'}{query ? ` matching “${query}”` : ''}</p>
        {!list.items.length ? <p className={styles.empty}>{query ? 'No matching links. Try a different name or campaign.' : 'No links saved yet. Generate your first campaign link above.'}</p> : <ul className={styles.savedLinks}>{list.items.map(link => <li key={link.id}>
          <div className={styles.detailHeading}><h3>{link.name}</h3><span className={styles.badge}>{marketingChannels[link.channel].label}</span></div>
          <p className={styles.description}>{link.source} · {link.campaign}{link.content ? ` · ${link.content}` : ''}</p>
          <label className={styles.srOnly} htmlFor={`saved-${link.id}`}>URL for {link.name}</label><input id={`saved-${link.id}`} className={styles.savedUrl} value={link.url} readOnly onFocus={event => event.target.select()} />
          <div className={styles.linkActions}><button type="button" className={styles.actionButton} onClick={() => copy(link.url)}>Copy link<span className={styles.srOnly}>: {link.name}</span></button><button type="button" className={styles.textButton} disabled={saving} onClick={() => reuse(link)}>Reuse details<span className={styles.srOnly}>: {link.name}</span></button><span className={styles.reportContext}>Saved {new Date(link.createdAt).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' })}</span></div>
          {link.measurementUrl && <div className={styles.generatedLink}>
            <label htmlFor={`measured-${link.id}`}>Measurement link<input id={`measured-${link.id}`} className={styles.savedUrl} value={link.measurementUrl} readOnly onFocus={event => event.target.select()} /></label>
            <button type="button" className={styles.actionButton} onClick={() => copy(link.measurementUrl!)}>Copy measurement link<span className={styles.srOnly}>: {link.name}</span></button>
            <p className={styles.footnote}>Use this URL for consented download-page and store-button counts. The original URL above remains available without this measurement.</p>
          </div>}
          <button type="button" className={styles.textButton} aria-expanded={activityLink === link.id} onClick={() => setActivityLink(current => current === link.id ? null : link.id)}>{activityLink === link.id ? 'Hide activity' : 'View activity'}<span className={styles.srOnly}>: {link.name}</span></button>
          {activityLink === link.id && <TrackingLinkActivity linkId={link.id} />}
        </li>)}</ul>}
        {list.pages > 1 && <nav className={styles.linkActions} aria-label="Saved links pages"><button type="button" className={styles.actionButton} disabled={page <= 1} onClick={() => setPage(previous => previous - 1)}>Previous</button><span>Page {page} of {list.pages}</span><button type="button" className={styles.actionButton} disabled={page >= list.pages} onClick={() => setPage(previous => previous + 1)}>Next</button></nav>}
      </>}
    </section>
  </div>;
}
