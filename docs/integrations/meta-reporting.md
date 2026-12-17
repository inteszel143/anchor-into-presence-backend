# Meta reporting in Marketing Analytics

Update 2026-12-17: the replacement reporting credential is installed in production
and fresh authenticated Meta report retrieval passed (HTTP 200, no app-linked
ad sets or report rows). Reporting connectivity is resolved. Event delivery and
attribution remain separate validation work. See the
[deployment record](../deployments/2026-12-17-dashboard-feedback.md); earlier
unresolved/local-only notes below describe the investigation before this release.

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

Latest follow-up from Tina, relayed by the user on 2026-12-17: the Meta Access
Token Debugger reported that the original session was invalidated following a
password change or security reasons. This identifies invalidation rather than
scheduled expiration according to Tina's check; it was not independently
confirmed through our rejected debug request.

Tina reports a replacement with Valid=True, type System User, expiration Never,
data-access expiration Never, App ID `1594524162430820`, and permissions
`ads_read` and `public_profile`. No token is recorded in this document.
The replacement was shared in chat, so recommend revoking it and placing a fresh
replacement directly in secure server configuration, not in chat or source.

Current status: cause identified; production reporting connection not yet fixed
or retested with a replacement. Next: securely update `META_ADS_ACCESS_TOKEN`,
confirm the intended app ID and the system user's assigned ad-account access,
reload the application environment as needed, then test account/ad-set/Insights
retrieval and dashboard refresh. A valid token and ads_read scope alone do not
establish access to the configured ad account. Keep this reporting credential
separate from `META_APP_ACCESS_TOKEN`, used for event delivery. No production
credential or setting was changed by recording this follow-up.

On 2026-12-17 (Asia/Manila), a read-only account request using the production
release environment returned HTTP 401, OAuthException code 190, with no subcode.
This confirms rejection of that configured reporting credential, not time-based
expiry or the validity of the originally generated token. The configured token
has no embedded whitespace or surrounding quotes and differs from the delivery
token. The running process environment was not independently inspected.
No credentials, server settings, or campaigns were changed. After explicit user
approval, token metadata inspection was attempted with the configured app access
token authorizing the debug request. Meta rejected that request with HTTP 401 and
code 190, returning no token metadata. This is a request authorization failure,
not a debugger result proving reporting-token expiry. A repeated account request
also returned code 190 with the message "Got unexpected null" and no subcode.
The cause remains unresolved. Next: inspect the configured reporting credential
through Meta's authenticated Access Token Debugger or obtain a valid debugger
authorization credential, then verify ads_read and assigned ad-account access.
The local error message now describes rejection without inferring expiry. This
wording change is tested locally and has not been deployed.

Paused at the user's request on 2026-12-17 while they follow up with Tina.
Issue remains unresolved. Ask Tina to inspect the configured reporting token in
https://developers.facebook.com/tools/debug/accesstoken/ while signed in and
share only validity, expiration, and permissions results, never the token itself.
Resume by reviewing those results and confirming the server uses the intended
credential. The local wording correction passed all 15 Meta reporting tests;
it has not been committed or deployed. No further production action is pending
execution while this work is paused.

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
