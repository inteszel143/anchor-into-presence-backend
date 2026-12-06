# Meta reporting in Marketing Analytics

Status: implemented locally, not deployed. This reads advertising reports only;
it does not enable event delivery, create ads, or change mobile consent.

## Server configuration

Configure these in the backend deployment secret manager. Never expose them to
client bundles, URLs, logs or source control:

- `META_ADS_ACCESS_TOKEN`: user/system-user reporting token with `ads_read` and
  access to the selected account. This is separate from `META_APP_ACCESS_TOKEN`.
- `META_AD_ACCOUNT_ID`: numeric ad account ID (an `act_` prefix is also accepted).
- `META_APP_ID`: the promoted Anchor Into Presence app ID used to scope results.
- `META_ADS_GRAPH_VERSION`: reporting Graph version, defaults to `v27.0`.

No new Mongo collection, scheduler or migration is required for this first version.
Reports load on page entry, Apply dates, presets and Refresh. Explicit Refresh
and Retrieve latest Meta data requests bypass the successful-report cache while
coalescing identical in-flight requests. A bounded in-process
cache reuses successful reports for up to two minutes and coalesces identical
concurrent requests. The fetched timestamp remains unchanged on cache hits. Token
rotation changes the hashed cache key. Errors are not cached. This is not a durable
historical importer; refresh after expiry retrieves Meta's latest revised figures.

## Data path and scope

`GET /api/admin/marketing-analytics/meta?start=YYYY-MM-DD&end=YYYY-MM-DD[&refresh=true]`
requires an admin session and validates inclusive ranges of at most 366 days.
Responses are private/no-store. This route is independent of the Mongo-backed
registration/payment endpoint and returns no token or raw Meta error payload.

1. Read the configured account currency and time zone.
2. Enumerate active, paused, campaign-paused and archived ad sets with pagination.
   Include only sets whose promoted object's application ID matches `META_APP_ID`.
   Meta rejects deleted-object enumeration on this edge. Deleted ad-set history,
   website campaigns without explicit app association, and other apps are excluded.
   Consequently historical coverage may be incomplete; the UI states this.
3. Fetch ad-level Insights with `publisher_platform` as a breakdown (not a field),
   scoped to the app-linked ad-set IDs, in bounded batches. Follow cursors by
   rebuilding requests on Graph's fixed host, never by following supplied next URLs.
4. Reject wrong account/currency/ad-set/campaign scope, duplicate rows and incomplete
   pagination. A truncated response must never become a successful complete total.
5. Group the returned ad/platform rows into platforms, campaigns and advertisements
   for drill-down. Other Meta placements remain distinct from Facebook/Instagram.

Maximum 20,000 rows, 100 pages per query, a 45-second overall fetch deadline and
15-second per-request deadline. Oversized/failed queries show actionable errors.
Use shorter ranges when necessary; a future large-account importer should use
asynchronous Insights jobs and durable aggregates.

## Metric definitions and limits

- Spend, impressions and clicks come directly from Meta.
- Attributed installs use only `mobile_app_install` actions.
- Attributed purchases and value use only `app_custom_event.fb_mobile_purchase`.
  Do not add `purchase` or `omni_purchase` aliases (they can overlap).
- Purchases are events, potentially including renewals, not unique subscribers.
- Missing metrics stay null and display as a dash. Explicit reported zero stays 0.
  If a group contains a missing value, its aggregate stays unknown rather than
  presenting a partial subtotal as complete. Empty reports are not financial zeros.
- ROAS = app purchase value / spend only when both exist and spend is positive.
- Dates use the ad account time zone; backend verified-payment tables use UTC.
- Default Meta attribution/report-time settings apply. No fixed window or exact
  person-level attribution is claimed. Results can be modeled, delayed or limited
  by privacy/breakdown availability. Compare matching settings in Ads Manager.
- These results are separate from verified backend revenue; do not add them together.
  They do not assign Facebook/Instagram/organic labels to individual users.
- TikTok/Google/YouTube and newsletter/ambassador/organic attribution remain separate
  integrations. The self-service tracking-link library is unchanged.

## Verification

On 2026-12-03 (Asia/Manila), read-only live checks confirmed access to the configured
ad account and its Insights endpoint. The account reported USD and America/New_York.
No app-linked ad sets or November 2026 Insights rows were returned. This verifies
connectivity, not actual install/purchase attribution or mobile event delivery.
Non-empty reports and drill-down must also be reconciled against Ads Manager once
real app campaigns have activity. Local automated tests use synthetic responses
outside production code to cover populated reports and failure paths.

References:
- https://developers.facebook.com/docs/marketing-api/insights/
- https://developers.facebook.com/docs/marketing-api/insights/breakdowns/
- https://developers.facebook.com/docs/marketing-api/insights/best-practices/

## Retrieval visibility update

Implemented locally, not deployed: connected/loading/error indicators, cache versus
fresh-fetch labeling, explicit fresh retrieval, account/app identifiers and ad-set
coverage disclosure. Responses include retrieval source and served time; fetchedAt
continues to represent the upstream report fetch, including on cache hits. No new
Meta permissions, event delivery, scheduled import or advertising campaign changes
are enabled by this update. Live connection and non-empty data have not been
revalidated during this update.
