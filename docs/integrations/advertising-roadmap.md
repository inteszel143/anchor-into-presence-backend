# Advertising attribution and analytics roadmap

## Agreed direction

Project memory recorded on 2026-11-26: finish and validate the Meta integration in
the mobile app and backend first, then expand to TikTok and Google Ads. YouTube
uses the Google Ads connector and is a reporting channel where supported.
Prepare shared backend interfaces now so future integrations reuse verified
business events rather than duplicate purchase or subscription logic.

The original assessment was read-only. The subsequent user request authorizes
saving this plan and preparing the shared backend structure. It does not itself
authorize enabling new destinations, changing store/account settings, migrating
production data, launching campaigns, or deployment.

## Current architecture

- 2026-12-17 deployment: release `b4f9321f5998f0ddb6891a3933ecc27c2de357f6`
  is live on the preserved Next 15.5.20 runtime. Meta reporting connects with the
  replacement credential; tracking-link save/reload/deduplication and corrected
  Apple month mappings passed live API checks. Click-measurement code is deployed
  but explicitly disabled; installation/subscription attribution remains absent.
  This supersedes local-only statuses below for these fixes. See
  [deployment record](../deployments/2026-12-17-dashboard-feedback.md).

- 2026-12-17 tracking implementation: provider-independent consented download-page
  visits and store-button counts are implemented locally, disabled by default and
  not deployed. Includes separate measurement URLs, duplicate/withdrawal handling,
  90-day retention and an admin activity view. Install/subscription attribution
  remains unconnected. User has no provider and requested a recommendation;
  AppsFlyer pilot recommended subject to export access/pricing, not selected or
  purchased. See [tracking attribution](tracking-attribution.md).

- 2026-12-17 Apple financial report investigation: month-picker values were sent
  as fiscal period codes, so December 2026 selected September's report. Correct
  fiscal-year/period conversion and clearer labels are tested locally, not
  deployed. Read-only corrected requests confirmed September/November coverage
  and no available December report. See [investigation](apple-financial-reporting.md#month-mapping-investigation--2026-12-17).

- 2026-12-17 attribution audit: deployed link generation and download handoff
  still do not collect clicks or join installations/subscriptions to campaigns.
  Release configuration now enables measurement and Meta delivery, but runtime,
  scheduler, mobile release and actual Meta receipt remain unverified. Meta
  reporting credential rejection is separately unresolved. See
  [tracking attribution audit](marketing-links.md#attribution-audit--2026-12-17).

- Deployment update, 2026-12-10: backend/admin source `8fb4671` is live as
  `3611f724afbd728eb860d005bfe82000f97619fc`, preserving production Next 15.5.20
  dependencies and settings. Earlier local-only status notes below describe prior
  validation milestones; deployment does not establish live Meta event receipt,
  financial reconciliation or acquisition attribution. Mobile changes still need
  a separate release. See [deployment record](../deployments/2026-12-10-meta-events.md).

- 2026-12-10 local event completion: consent-gated mobile registration events now
  follow new email verification/social creation, and initial verified paid purchases
  batch a non-monetary Subscribe event with purchase. Existing logins/recovery and
  renewals do not add registration/Subscribe respectively. Explicit mobile release
  opt-in is available. Not deployed; Events Manager receipt remains unverified.
  See the mobile and backend Meta measurement guides for coverage and limitations.

- Google Play financial reporting is now implemented locally via read-only private
  earnings-bucket access, app-scoped CSV parsing, signed fee/refund/tax/adjustment
  reconciliation, and per-merchant-currency net earnings. The report card calls an
  admin-only endpoint and distinguishes setup, missing-report and failure states.
  Live access remains unconfigured: the user will provide the bucket URI later.
  See [Google financial setup](google-financial-reporting.md). Not deployed.

- Meta purchase delivery visibility is implemented locally, not deployed: outcomes
  aggregate by store for the selected purchase dates, with initial/renewal accepted
  counts and safe configuration flags. Future successful worker acknowledgements
  persist metaAcceptedAt only after HTTP success and response success:true. Legacy
  sent rows retain unknown acceptance timestamps. API acknowledgement is not proof
  of attribution or Events Manager reconciliation. No event replay is added.
- Read-only AWS check on 2026-12-06 (Asia/Manila): loading the release environment
  reported AD_MEASUREMENT_ENABLED=true, META_DELIVERY_ENABLED=false, and incomplete
  delivery credentials. The production payment collection returned no eligible
  owner-linked positive production monthly/yearly payments across all dates.
  Therefore successful backend purchase receipt by Meta is not verified. This
  inspected release configuration and database, not the running process environment
  or mobile SDK events. No configuration was changed and no events were sent.

- Meta report retrieval now exposes connection/loading/failure status, source and
  coverage metadata, and explicit cache-bypassing refresh with in-flight request
  deduplication. These local changes do not activate event delivery or campaigns;
  live connectivity was not revalidated in this update.

- Net revenue now has a dedicated financial-report section and Apple summary cards
  grouped by proceeds currency. Reported returns are already reflected in net
  proceeds; no second refund deduction or assumed commission is applied. The
  detail table retains gross, refunds, combined fees/taxes (same-currency only),
  and net proceeds. Google financial reporting remains unconnected. This display
  enhancement is local and not deployed.

- Renewal reporting now includes distinct accounts with a recorded renewal and
  successful paid renewal counts/gross by plan and store for the chosen UTC dates.
  A separate on-demand, admin-only production Apple status snapshot aggregates
  active, grace, billing retry, expired, revoked, and auto-renew settings by plan.
  It excludes test/deleting/missing owners and incomplete/conflicting accounts;
  only aggregate data is returned. Snapshot dates are independent of report dates.
  Periods ending within 30 days are not guaranteed future renewals. Google current
  status and historical retention/churn/renewal success rates remain unsupported;
  full lifecycle history and eligible-renewal denominators are still required.
  These changes are local and have not been deployed or checked against live Apple
  data. The existing Apple lookup is limited to 2,000 stored purchase records.
  Status definitions: https://developer.apple.com/documentation/appstoreserverapi/status

- Subscription pricing breakdowns are implemented locally, not deployed. Monthly
  and annual paid transactions split into promotional, full_price and unknown
  groups, with initial/renewal counts and gross revenue per currency. Newly
  inserted Apple payments classify verified transaction offer types 1–4 as
  promotional; no offer fields means full_price (no offer, not a comparison with
  current catalog price). Unexpected offer metadata stays unknown. Historical
  records are not backfilled; Google order pricing stays unknown pending verified
  offer-phase evidence. Free trials and complimentary access remain excluded from
  paid-payment totals. Pricing fields are not added to advertising payloads.
  Reference: [Apple transaction offer fields](https://developer.apple.com/documentation/appstoreservernotifications/jwstransactiondecodedpayload).

- Individual Meta campaign/ad performance enhancements are implemented locally:
  search by campaign/ad name or ID, selected-item summaries, and CTR, CPC, CPM,
  cost per attributed install/purchase, and ROAS. Rates use summed metrics; missing
  data and zero denominators remain unavailable. Existing platform filters and
  campaign-to-ad placement breakdowns are retained. These enhancements have not
  been deployed or verified against live campaign data.

- Mobile: Flutter/Dart, BLoC and Provider; not React Native or Expo.
- Backend/admin: TypeScript Next.js App Router, React admin, MongoDB/Mongoose.
- Repository dependencies request Next 16; the earlier production deployment used
  Next 15.5.20. Reconfirm the runtime baseline before a future release.
- Authentication: email/password and OTP verification, plus Apple/Google social
  login and JWT sessions. Registration completion belongs after verification or
  new social-account creation, not an OTP request or every login.
- Purchases: Flutter in_app_purchase with Apple/Google implementations, pending
  purchase synchronization, delivery retries and restores.
- Meta: consent-gated mobile activation, backend store verification and payment
  jobs, and server purchase delivery. Flags default off. Code presence does not
  establish actual account setup, scheduling, production receipt or attribution.
- Firebase Core, Auth and Messaging exist; Firebase Analytics instrumentation is
  not present. app_links currently handles content links, not acquisition.
- Apple offer evidence recognizes ANCHORVIP and ANCHORAMBASSADOR. Complimentary
  yearly access is separate and is not proof of a store redemption.
- Marketing Analytics at `/admin/advertising` now reads the authenticated,
  no-store `/api/admin/marketing-analytics` endpoint. Fictional reports were removed.
  Reporting-period presets include today, yesterday, last 7/30/90 days, this week
  (Monday start), this/last month, this/last quarter, and this/last year, plus custom
  start/end dates. Current periods end today; all dates use UTC. These expanded
  presets are implemented locally; production deployment is not yet verified.
  UTC date ranges (maximum 366 days) filter currently verified account creation
  dates and production AdPayment purchase dates. Test/deleting/missing owners,
  sandbox and free payments are excluded. Payment delivery state does not filter
  verified revenue. Counts include distinct paying accounts and recorded renewals;
  gross revenue is grouped by store, plan and currency, never combined across currencies.
  This ledger depends on payment ingestion and is not a complete financial archive:
  deletion removes records, older payments may be absent and refunds are not deducted.
  User-level attribution, subscriber CAC and
  retention remain unavailable. Purchase-ledger totals exclude financial adjustments. DB failures
  show an error, not zero or sample totals. Local implementation is not deployed.
- Apple financial reporting now has a separate admin-only connector and fiscal-month
  control in Revenue by store. It reads consolidated Apple financial reports for an
  explicit product allowlist, displaying settled gross, returns and net proceeds.
  Fees and taxes are a combined deduction only when currencies match; commission
  alone is not supplied by the report. Implementation is local, not deployed or
  verified against a live financial report. See [setup](apple-financial-reporting.md).
- Meta platform/campaign/ad reports now use a separate read-only Insights connector
  at `/api/admin/marketing-analytics/meta`, scoped by promoted app ID. The admin
  supports platform filtering and campaign-to-ad drill-down, with Meta-reported
  installs, app purchase events/value, spend and ROAS where returned. Reports use
  account currency/time zone and short-lived caching; no durable importer or
  per-user attribution is implemented. See [Meta reporting](meta-reporting.md).
- Marketing Analytics now includes a self-service Tracking links view, with
  standardized source presets and a shared MongoDB link library. It generates
  UTM-tagged URLs for newsletters, ambassadors, social and other initiatives;
  this does not yet collect clicks or attribute installs/payments. See
  [Marketing links](marketing-links.md). Implementation is local, not deployed.

## Shared structure prepared

`src/lib/advertising/contracts.ts` defines a verified purchase event, conversion
adapter/result interface, and a separate campaign reporting interface.
`events.ts` creates an immutable, allowlisted event from an already verified
payment. Its ID separates environments/stores and remains stable on retries.
It does not accept client data as proof of payment or create attribution.
The optional future delivery key separates event, destination and account.

`adapters/meta.ts` owns the existing Meta payload and HTTP transport. The worker
still owns database claiming, ownership, consent and persistence. `payment.ts`
retains `metaEvent` as a compatibility wrapper; existing order IDs remain stable.

Only Meta is implemented and selected. TikTok and Google Ads are contract values,
not runnable adapters. There is no automatic multi-platform fan-out. Current
ledger keys and schemas remain unchanged. Money is still represented as the
existing number type; precise storage is a future schema decision.

## Assessment and reusable components

The feature is feasible without replacing the app, backend or database. Reuse
existing user IDs, store clients, purchase recovery, verified payment normalization,
job leases/retries, consent handling, deletion cleanup and admin UI/authentication.

Keep three independent sources of truth: verified business events, attribution
evidence, and advertising-platform reports. Sending a conversion does not reveal
the acquiring campaign. Platform-reported totals can overlap and must not be
summed as unique customers or verified revenue.

Prefer evaluating an MMP before custom cross-network attribution. A hybrid design
keeps business events and verified revenue in our backend while a supported MMP
provides attribution evidence/exports. Select based on Flutter support, network
coverage, permitted raw/aggregate exports, deferred links, privacy and pricing.
The provider and budget have not been selected.

## Target event and processing architecture

1. Mobile captures permitted first launch, plan selection, session/link signals
   with stable event IDs and a persistent bounded retry queue.
2. Backend produces registration-completed/login events at authenticated success
   boundaries. Anonymous installation history links only after authentication.
3. Store notifications and API checks produce verified purchases, renewals and
   lifecycle transitions; mobile catalog price is never authoritative revenue.
4. Persist canonical events and financial records independently of ad delivery.
5. Apply consent/identity/age eligibility for each destination, then send through
   its adapter using a dedicated delivery record and destination-specific policy.
6. Import campaign/spend reports separately and build indexed daily aggregates.

Events: first launch, registration completed, optional login, plan selected,
subscription purchased/renewed, auto-renew disabled, expired, refunded/revoked,
promotional redemption, and separate complimentary grants. Cancellation is not
expiry. Restores are not new paid conversions. Free and sandbox activity may be
retained internally but must not become paid production advertising revenue.

Canonical records need version, event ID, occurred/received timestamps, user and
installation references, store/environment, product/plan, verified money/currency,
transaction/lifecycle reference, consent reference, attribution reference and
verification status. Preserve campaign/account IDs; names are mutable metadata.

## Future data model

Do not duplicate user accounts, favorites or purchase history. Add references and
derived records with an explicit, separately reviewed migration plan:

| Record | Purpose |
| --- | --- |
| AnalyticsInstallation | First-seen OS/version, permitted SDK IDs and account-link history |
| AnalyticsEvent | Deduplicated canonical events with user/payment references |
| Extended AdPayment | Verified finances, precise money and adjustment history |
| AttributionAssignment | Source, model/window, evidence, campaign/account IDs and revisions |
| EventDelivery | Independent event/destination/account delivery and reconciliation state |
| AdvertisingAccount and Campaign | External IDs, currency, timezone and connection metadata |
| CampaignDailyMetrics | Spend, impressions/clicks, reported conversions, source and freshness |
| Extended consent | Device/purpose/vendor scope, version, audit and withdrawal |
| Optional subscription projection | Store-derived lifecycle state referencing existing purchases |

Current AdPayment.state is Meta delivery state. Before a second destination is
enabled, separate it from payment verification and migrate existing Meta delivery
history without replaying sent/excluded/uncertain records. A Meta timeout must not
prevent a separate destination's independently eligible delivery.

Use unique compound keys, exact money representation, bounded event retention,
secret-manager references and per-destination deletion handling. Include app and
environment identity in future persistence keys. Confirm MongoDB transaction
support before selecting an outbox strategy; the existing app supports standalone
database behavior in some cleanup paths. Start with durable Mongo jobs and a
separate worker; add managed queues or a warehouse only when justified by volume.

## Mobile and platform requirements

- Shared Flutter analytics interface, installation/session identity, consent,
  offline retries, authenticated linking and account-switch/reinstall tests.
- Extend existing content links for campaign evidence; use Android Install
  Referrer or supported MMP callbacks. UTM values are not verified attribution.
- Meta: existing SDK and App Events /activities adapter; validate Events Manager,
  anonymous-ID matching, native builds and conversion eligibility. CAPI for app
  events is a future evaluated alternative, not an additional duplicate sender.
- Meta reporting: separate Marketing API/ads_read account access and connector.
- TikTok: supported native SDK/Flutter bridge or MMP, App ID and advertiser access,
  supported app-events server API and independent reporting API authorization.
  Do not assume website Events API configuration covers native app attribution.
- Google: add Firebase Analytics/GA4, link Google Ads, configure conversion actions
  and valid Firebase app-instance IDs for server supplementation. Review automatic
  purchases so they do not duplicate backend conversion revenue.
- YouTube: Google reporting channel where supplied; otherwise retain unallocated
  Google inventory. No separate YouTube conversion sender.
- API access, quotas, approval requirements and SDK versions must be rechecked
  during implementation. Do not save credentials in this document or source.

## Admin reporting and definitions

Advertising Analytics views: Acquisition, Campaign Performance, Subscription
Conversion, Spend and CAC, Revenue and ROAS, and Integration/Data Quality.
Filters: dates, timezone, currency, platform, account/campaign, OS/store,
environment, attribution model/window and cohort. Show last sync and coverage.

Existing records support user/plan counts and some redemption reporting. Verified
payment coverage depends on completed worker processing. Campaign attribution,
install counts, spend, impressions and clicks require new data integrations.

- CPI = spend / attributed installs.
- Registration cost = spend / attributed completed registrations.
- Paid-subscriber CAC = spend / unique first-time paying subscribers.
- ROAS = attributed revenue / advertising spend.
- ROI requires profit and relevant costs, including refunds and fee treatment.
- Separate initial payments from renewals; never sum incompatible currencies.
- Separate calendar-period revenue from acquisition-cohort revenue.
- Unknown attribution is not automatically organic. Show N/A for missing data.
- Keep verified backend revenue and platform-reported/modelled conversions distinct.

## Privacy and technical gaps

ATT and consent are not bypassed by server reporting. iOS SKAdNetwork/AdAttributionKit
data may be aggregate, delayed or suppressed; never attach aggregate postbacks to
named users. Preserve initial acquisition and represent retargeting separately.
Do not infer historical attribution without evidence or use fingerprinting.
Keep mood, meditation, journal and community content out of ad payloads.

Before production analytics, review these actual code limitations:
- Social login lacks visible server verification of provider identity tokens.
- UserPurchase contains app-reported values; profile expiry uses fixed 30/365 days.
- Advertising notification coverage is focused on purchase/renewal, not the full
  cancellation/expiry/refund lifecycle. Post-delivery refunds are not subtracted.
- Consent currently has one anonymous ID per user and expires after 30 days.
- Late login, token replacement, upgrades and ownership chains need further tests.
- Current seven-day Meta eligibility and uncertain outcomes need explicit handling.
- Deletion removes advertising records; define permitted anonymous aggregate retention.
- Production storage was tight during the earlier deployment; reassess capacity.

## Rollout and estimate

First finish Meta account configuration, mobile release, worker/notification setup,
consent and controlled purchase validation. Receiving a successful API response is
not proof of campaign attribution. Then implement independent persistence and
attribution before enabling the other platforms. Google/YouTube then TikTok is a
recommended sequence; the user has not selected their relative business priority.

The assessment's complete future-system estimates, not an estimate for the small
shared refactor, are:

| Phase | Hours |
| --- | --- |
| Access audit, provider selection and data design | 20–32 |
| Canonical event/financial lifecycle and delivery persistence | 40–64 |
| Flutter identity, consent and instrumentation | 40–64 |
| Attribution integration and identity linking | 40–64 |
| Meta adapter and end-to-end validation | 24–40 |
| Meta spend/reporting imports | 20–32 |
| Admin analytics views | 48–72 |
| Firebase, Google Ads and YouTube reporting | 32–56 |
| TikTok events and reporting | 32–56 |
| Reconciliation, privacy, monitoring and release hardening | 40–64 |
| Total | 396–644 |

Planning range with 20% contingency: about 475–775 hours. Meta-first analytics
pilot: approximately 250–390 hours. These assume a supported attribution provider,
one experienced engineer, and exclude access approvals/store-review waits. They
are not a fixed quote or an estimate for simply enabling the existing Meta code.

Potential costs: MMP measurement/export features, cloud storage/workers/logs,
optional warehouse queries, test devices/purchases/campaigns and maintenance.
Firebase Analytics is listed as no-cost; related cloud services can be billable.
Obtain current provider quotes and expected volume before committing to budget.

## References

- [Meta app measurement runbook](meta-app-measurement.md)
- [Mobile Meta setup](../../../frontend/docs/meta-measurement.md)
- [Meta app activities API](https://developers.facebook.com/docs/graph-api/reference/application/activities/)
- [TikTok App Events SDK](https://ads.tiktok.com/resources/help/article/about-the-tiktok-app-events-sdk?lang=en)
- [GA4 app event verification](https://developers.google.com/analytics/devguides/collection/protocol/ga4/verify-implementation)
- [Google App campaigns](https://support.google.com/google-ads/answer/6247380?hl=en)
- [Android Install Referrer](https://developer.android.com/google/play/installreferrer)
- [Apple ad attribution](https://developer.apple.com/app-store/ad-attribution/)
- [AppsFlyer pricing](https://www.appsflyer.com/pricing/)
- [Firebase pricing](https://firebase.google.com/pricing)
