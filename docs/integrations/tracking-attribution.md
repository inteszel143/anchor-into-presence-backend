# Tracking attribution implementation

Deployment update 2026-12-17: code is deployed in release
`b4f9321f5998f0ddb6891a3933ecc27c2de357f6`, with click collection explicitly
disabled and verified inactive. No provider was selected or mobile app released.
Install/subscription attribution remains unconnected. See
[release details](../deployments/2026-12-17-dashboard-feedback.md). The initial
local-only status below records the implementation stage before deployment.

## Status — 2026-12-17

The user requested implementation of Tina's second feedback item. The first,
provider-independent step is implemented locally: consented download-page visits
and App Store / Google Play button counts for saved first-party download links.
It is disabled by default, uncommitted, not deployed, and not live-validated.
Installation and subscription attribution remain unconnected. No provider account,
subscription, SDK, external destination, campaign or production setting was added.

The user confirmed they have no attribution provider and asked for a recommendation.
They have not selected a custom implementation or authorized a paid provider.

## Implemented flow

1. An admin saves a normal tagged link. Its original URL and existing URL key are
   retained. When measurement is explicitly configured, the library also offers
   a measurement URL for the `.com`/`.net` first-party download destination.
   Legacy first-party root destinations map to `/download`; unrelated external
   destinations are not presented as measurable. The additional `aip_link` query
   parameter identifies the saved campaign record. Reusing a measurement URL
   strips the old record ID before generating the new campaign link.
2. The download page requests a short-lived signed session for a valid saved link.
   This request creates no event record. It uses a separate server signing secret
   and purpose from admin authentication. Existing store URLs remain unchanged.
3. Only after the visitor chooses Allow measurement does the page record a visit
   and subsequent store-button clicks. Downloads work without consent, JavaScript,
   or a successful measurement request. The choice is for this page visit only;
   no cross-visit cookie/local-storage identifier is created.
4. A random per-page identifier deduplicates concurrent and repeated events.
   The first timestamp for each event type is retained. Store clicks do not imply
   downloads, installs, or purchases. Reloading the page can create another visit.
5. Stop measurement turns off future client events and removes that visit's event
   timestamps. A withdrawal marker prevents delayed requests from recreating them.
   Withdrawal also works after collection is disabled if the signing key remains
   configured, and after the 30-minute collection session expires (up to retention).
6. Authorized admins can view the last 30 days of visits and each store's clicks
   for a saved link. Queries use UTC event dates, exclude expired/withdrawn records,
   and do not return visit identifiers. Failures do not appear as zero totals.

## Data and boundaries

New collection: `marketing_visits` (Mongoose model `marketing_visit`). Records
contain only a random per-page ID, saved-link reference, first event timestamps,
expiry, and optionally a withdrawal marker. No account ID, IP, user agent, device
ID, raw URL, arbitrary event parameters or purchase data is stored in these
measurement records. Existing web-server access logging is separate.

Retention is 90 days from session creation, enforced by a TTL index and explicit
expiry filtering in reports. No backfill or modification of existing link/payment
records is needed. Review collection/index creation and available disk capacity
with deployment. Expiry means reports are a rolling view, not a permanent archive.

These are consented, browser-reported counts, not unique-human or fraud-verified
statistics. Token signing prevents editing the campaign/session in an issued
token; it does not prove a real human clicked or prevent bots requesting sessions.
Add appropriate public-endpoint rate controls at the reverse proxy before enabling
collection, and monitor volume. The endpoint bounds request size and event types,
requires the site's own origin, and caps each session at one count per event type.
People declining consent, old URLs without the measurement parameter, external
destinations, blocked/failed requests and expired sessions are not measured.

## Configuration and release

Server-only configuration (not set by this change):

```dotenv
MARKETING_CLICK_MEASUREMENT_ENABLED=false
MARKETING_CLICK_MEASUREMENT_SECRET=
```

Use a separate randomly generated secret of at least 32 characters; never use a
Meta token or expose the signing key in client configuration. Both a valid secret
and the enabled flag are required for collection. Keep the secret when pausing
collection so existing visits can still be withdrawn. Rotating it invalidates
outstanding sessions, including their withdrawal capability.

Endpoints:
- `GET /api/marketing/link-measurement?linkId=...`: no-store session for eligible
  saved links; no database event write and no cookie dependency.
- `POST /api/marketing/link-measurement`: bounded consented event or withdrawal.
- `GET /api/admin/marketing-links/activity?linkId=...&start=...&end=...`: aggregate
  admin-only counts and explicit unsupported installation/subscription flags.

Before activation, deploy with authorization, confirm the added collection and
indexes, review the public measurement wording and existing privacy disclosure,
configure endpoint rate controls and check available storage. Then enable in a
test environment and verify save/copy, consent denial, consent acceptance, both
store buttons, repeat clicks, withdrawal, and admin counts. Production activation
and a real browser check remain outstanding. This requires no mobile release for
click counts alone; installation measurement will require a mobile release.

## Remaining provider decision

Recommendation: evaluate an AppsFlyer pilot for installation attribution while
keeping verified subscription amounts and ownership in this backend. It has a
Flutter SDK and OneLink deferred deep links. The current Welcome offering includes
12,000 measured conversions or one year, whichever ends first. The permanent Zero
plan measures engagement only and does not provide attribution. Backend Push API
and raw-data Pull API access are premium, so confirm the required export features
and total price before selecting a plan. A welcome allowance is not assurance that
all dashboard integration features are included.

Adjust is an alternative with a Flutter SDK and server callbacks; compare the
actual export entitlement and price if AppsFlyer's required package is too costly.
The custom option can cover first-party clicks and supported Android install
referrer evidence, but should not promise equivalent iOS installation matching.
Providers also remain subject to consent, platform/network restrictions and
aggregate-only data. Do not translate aggregate iOS attribution into named users.

After selection: integrate the chosen SDK with existing consent and content links,
validate permitted installation evidence and server callbacks, bind supported
acquisition records to authenticated accounts, associate them with store-verified
payments, and expose campaign metrics with explicit unknown states. Preserve
initial/renewal distinctions and duplicate protections. Decide event ownership
before sending provider revenue events so existing Meta delivery cannot double
count purchases through a second integration.

References checked 2026-12-17:
- [AppsFlyer plans](https://support.appsflyer.com/hc/en-us/articles/115000136303-Account-management-plans-payments-and-billing)
- [AppsFlyer Flutter deep links](https://github.com/AppsFlyerSDK/appsflyer-flutter-plugin/blob/master/doc/deep-linking.md)
- [AppsFlyer API availability](https://support.appsflyer.com/hc/en-us/articles/207032066-Basic-SDK-integration-guide)
- [Adjust server callbacks](https://help.adjust.com/en/article/callbacks)
- [Apple attribution limitations](https://developer.apple.com/app-store/ad-attribution/)

## Local validation

Tests cover consent, signed/expired/wrong-purpose tokens, disabled collection,
eligible versus external URLs, input limits, authentication, database errors,
original-URL preservation and client store navigation. An isolated localhost
MongoDB test exercises actual concurrent upserts, duplicate counts, withdrawal
after collection is disabled, delayed events, retained-data expiry, campaign
isolation and admin aggregates. It starts and cleans up its own temporary MongoDB;
it never loads production database configuration.

```sh
node --test tests/marketing-clicks.test.cjs tests/marketing-links.test.cjs tests/marketing-report.test.cjs
RUN_MARKETING_CLICK_INTEGRATION=true node --test tests/marketing-clicks.test.cjs
./node_modules/.bin/tsc --noEmit --incremental false
```

The integration test requires `mongod` on PATH and a free localhost port 27249.
The client test exercises React handlers with a hook harness, not a real browser.
