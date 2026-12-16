import { createHash } from 'node:crypto';
import type { DateRange } from './report';
import type { MetaAdRow, MetaReport } from './metaReport';

type Configuration = { token: string; accountId: string; appId: string; version: string };
type Raw = Record<string, unknown>;
export class MetaReportingError extends Error {
  constructor(public code: string, message: string, public status = 502) { super(message); }
}
export function metaReportingConfiguration(env: NodeJS.ProcessEnv = process.env): Configuration {
  const token = env.META_ADS_ACCESS_TOKEN?.trim() ?? '';
  const accountId = (env.META_AD_ACCOUNT_ID ?? '').replace(/^act_/, '');
  const appId = env.META_APP_ID ?? '';
  const version = env.META_ADS_GRAPH_VERSION || 'v27.0';
  if (!token || !/^\d+$/.test(accountId) || !/^\d+$/.test(appId) || !/^v\d+\.0$/.test(version)) {
    throw new MetaReportingError('not_configured', 'Meta reporting is not configured on this server.', 503);
  }
  return { token, accountId, appId, version };
}
function record(value: unknown): Raw {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new MetaReportingError('invalid_response', 'Meta returned an incomplete report. Please retry.');
  return value as Raw;
}
function numeric(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value !== 'string' && typeof value !== 'number') throw new MetaReportingError('invalid_response', 'Meta returned an invalid metric.');
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) throw new MetaReportingError('invalid_response', 'Meta returned an invalid metric.');
  return n;
}
function action(value: unknown, type: string): number | null {
  if (value === undefined || value === null) return null;
  if (!Array.isArray(value)) throw new MetaReportingError('invalid_response', 'Meta returned an invalid conversion metric.');
  const matches = value.map(record).filter(row => row.action_type === type);
  // Never add omni_purchase/purchase aliases to app purchases, or treat absent
  // actions as confirmed zeros. Missing breakdowns can be privacy-limited.
  if (matches.length > 1) throw new MetaReportingError('invalid_response', 'Meta returned ambiguous conversion metrics.');
  return matches.length ? numeric(matches[0].value) : null;
}
function id(value: unknown): string {
  if (typeof value !== 'string' || !/^\d+$/.test(value)) throw new MetaReportingError('invalid_response', 'Meta returned incomplete campaign identifiers.');
  return value;
}
function label(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.length ? value.slice(0, 500) : fallback;
}
function responseError(status: number, body: Raw): MetaReportingError {
  const error = body.error && typeof body.error === 'object' ? body.error as Raw : {};
  // A rejected credential does not establish time-based expiry, even for a
  // token created without an expiration date. Do not infer expiry from code 190.
  if (error.code === 190 || status === 401) return new MetaReportingError('token_invalid', 'Meta rejected the reporting credential. This does not confirm that the token expired. Verify the configured reporting token and its authorization in Meta.', 502);
  if ([10, 200, 294].includes(Number(error.code)) || status === 403) return new MetaReportingError('access_denied', 'Meta denied reporting access. Verify ads_read and access to the assigned ad account.', 502);
  if ([4, 17, 32, 613, 80004].includes(Number(error.code)) || status === 429) return new MetaReportingError('rate_limited', 'Meta is limiting reporting requests. Please retry in a few minutes.', 429);
  // Never return Meta's raw message, paging URL or request headers to the client.
  return new MetaReportingError('meta_rejected', 'Meta could not provide this report. Check reporting access or try a shorter date range.');
}

export async function fetchMetaReport(config: Configuration, range: DateRange, request: typeof fetch = fetch): Promise<MetaReport> {
  const deadline = AbortSignal.timeout(45000);
  const get = async (path: string, params: Record<string, string>): Promise<Raw> => {
    const url = new URL(`https://graph.facebook.com/${config.version}/${path}`);
    for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
    let response: Response;
    try {
      response = await request(url, { headers: { Authorization: `Bearer ${config.token}` }, cache: 'no-store', redirect: 'error', signal: AbortSignal.any([deadline, AbortSignal.timeout(15000)]) });
    } catch { throw new MetaReportingError('network_error', 'Meta reporting could not be reached or timed out. Please retry.', 503); }
    let body: Raw;
    try { body = record(await response.json()); }
    catch { throw new MetaReportingError('invalid_response', 'Meta returned an unreadable report. Please retry.'); }
    if (!response.ok || body.error) throw responseError(response.status, body);
    return body;
  };
  const pages = async (path: string, params: Record<string, string>): Promise<Raw[]> => {
    const rows: Raw[] = []; const seen = new Set<string>(); let after = '';
    for (let page = 0; page < 100; page++) {
      const body = await get(path, { ...params, limit: '200', ...(after ? { after } : {}) });
      if (!Array.isArray(body.data)) throw new MetaReportingError('invalid_response', 'Meta returned an incomplete report.');
      rows.push(...body.data.map(record));
      if (rows.length > 20000) break;
      if (!body.paging) return rows;
      const paging = record(body.paging);
      if (!paging.next) return rows;
      // Rebuild requests on the fixed Graph host; never follow token-bearing URLs.
      const cursor = paging.cursors ? record(paging.cursors).after : undefined;
      if (typeof cursor !== 'string' || !cursor || seen.has(cursor)) throw new MetaReportingError('pagination_error', 'Meta report pagination was incomplete. Please retry.');
      seen.add(cursor); after = cursor;
    }
    throw new MetaReportingError('report_too_large', 'This Meta report is too large to load completely. Use a shorter date range.');
  };
  const accountPath = `act_${config.accountId}`;
  const account = await get(accountPath, { fields: 'id,name,currency,timezone_name' });
  if (account.id !== accountPath || typeof account.currency !== 'string' || !/^[A-Z]{3}$/.test(account.currency) || typeof account.timezone_name !== 'string') {
    throw new MetaReportingError('invalid_account', 'Meta returned unexpected account settings. Check the configured ad account.');
  }
  // Include archived sets. Meta rejects deleted-object queries on this edge.
  // Only explicit promoted app IDs
  // qualify; generic website ads and other apps are never assumed to be this app.
  const adSets = await pages(`${accountPath}/adsets`, {
    fields: 'id,promoted_object,campaign_id',
    effective_status: JSON.stringify(['ACTIVE', 'PAUSED', 'CAMPAIGN_PAUSED', 'ARCHIVED']),
  });
  const matching = new Map<string, string>();
  for (const set of adSets) {
    if (set.promoted_object && record(set.promoted_object).application_id === config.appId) matching.set(id(set.id), id(set.campaign_id));
  }
  const rows: MetaAdRow[] = []; const unique = new Set<string>();
  const ids = [...matching.keys()];
  for (let offset = 0; offset < ids.length; offset += 100) {
    const chunk = ids.slice(offset, offset + 100); const allowed = new Set(chunk);
    const rawRows = await pages(`${accountPath}/insights`, {
      level: 'ad', time_increment: 'all_days',
      time_range: JSON.stringify({ since: range.start, until: range.end }),
      breakdowns: 'publisher_platform',
      fields: 'account_id,account_currency,campaign_id,campaign_name,adset_id,adset_name,ad_id,ad_name,spend,impressions,clicks,actions,action_values',
      filtering: JSON.stringify([{ field: 'adset.id', operator: 'IN', value: chunk }]),
    });
    for (const raw of rawRows) {
      const adSetId = id(raw.adset_id); const campaignId = id(raw.campaign_id); const adId = id(raw.ad_id);
      if (raw.account_id !== config.accountId || raw.account_currency !== account.currency || !allowed.has(adSetId) || matching.get(adSetId) !== campaignId) {
        throw new MetaReportingError('scope_mismatch', 'Meta returned results outside the selected app or account. No totals were displayed.');
      }
      const platform = typeof raw.publisher_platform === 'string' && raw.publisher_platform ? raw.publisher_platform : 'unknown';
      const key = `${adId}:${platform}`;
      if (unique.has(key)) throw new MetaReportingError('duplicate_rows', 'Meta returned overlapping rows. No totals were displayed.');
      unique.add(key);
      rows.push({ campaignId, campaignName: label(raw.campaign_name, campaignId), adSetId, adSetName: label(raw.adset_name, adSetId), adId, adName: label(raw.ad_name, adId), platform,
        spend: numeric(raw.spend), impressions: numeric(raw.impressions), clicks: numeric(raw.clicks),
        installs: action(raw.actions, 'mobile_app_install'), purchases: action(raw.actions, 'app_custom_event.fb_mobile_purchase'),
        purchaseValue: action(raw.action_values, 'app_custom_event.fb_mobile_purchase'),
      });
      if (rows.length > 20000) throw new MetaReportingError('report_too_large', 'Use a shorter date range to load the full Meta report.');
    }
  }
  return { range, fetchedAt: new Date().toISOString(), account: { id: config.accountId, name: label(account.name, 'Meta ad account'), currency: account.currency, timezone: account.timezone_name },
    appId: config.appId, matchingAdSets: matching.size, excludedAdSets: adSets.length - matching.size, rows,
    attribution: 'Meta default attribution and reporting-time settings. Results may be delayed or modeled; compare matching settings in Ads Manager.' };
}

// Short-lived, bounded process cache reduces API requests without storing tokens
// or raw user data in a database. Credential rotation changes the cache key.
const cache = new Map<string, { expires: number; report: MetaReport }>();
const pending = new Map<string, Promise<MetaReport>>();
export async function getMetaReport(range: DateRange, refresh = false): Promise<MetaReport> {
  const config = metaReportingConfiguration();
  const key = createHash('sha256').update(JSON.stringify([config, range])).digest('hex');
  const cached = cache.get(key);
  if (!refresh && cached && cached.expires > Date.now()) return { ...cached.report, retrieval: { source: 'cache', servedAt: new Date().toISOString() } };
  const ongoing = pending.get(key); if (ongoing) return ongoing.then(report => ({ ...report, retrieval: { source: 'meta' as const, servedAt: new Date().toISOString() } }));
  if (pending.size >= 10) throw new MetaReportingError('busy', 'Several Meta reports are loading. Please retry shortly.', 429);
  const work = fetchMetaReport(config, range).then(report => {
    if (cache.size >= 20) cache.delete(cache.keys().next().value!);
    cache.set(key, { expires: Date.now() + 120000, report }); return report;
  }).finally(() => pending.delete(key));
  pending.set(key, work);
  return work.then(report => ({ ...report, retrieval: { source: 'meta' as const, servedAt: new Date().toISOString() } }));
}
