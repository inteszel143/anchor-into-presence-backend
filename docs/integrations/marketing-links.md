# Marketing Analytics tracking links

Deployment update 2026-12-17: the origin-check fix is live. Save, duplicate save,
fresh listing and rejection of unrelated origins passed through the public site's
authenticated API. The temporary verification link was removed. Click-measurement
code is also deployed but explicitly disabled; installs/subscriptions remain
unconnected. See [release details](../deployments/2026-12-17-dashboard-feedback.md).
This supersedes earlier local-only status notes below.

Update 2026-12-17: consented visit/store-click measurement is now implemented
locally as an optional, disabled-by-default feature. Original links still work;
measurement requires a separately copied first-party measurement URL and visitor
opt-in. Installs/subscriptions remain unconnected. See the
[implementation and release notes](tracking-attribution.md). The deployed behavior
and earlier audit below do not imply that this new feature has been activated.

Status checked 2026-12-17: link generation/library implementation is deployed.
Analytics use backend account and verified payment records; attribution is not yet
connected. The reported "Invalid request origin" saving error has been reproduced
in production: a local fix is tested but not yet
deployed (see the origin-error investigation below).
The UI label is now Marketing Analytics; `/admin/advertising` is retained so
existing bookmarks continue working. The page has Analytics overview and Tracking
links views.

## Self-service workflow

1. Open Marketing Analytics > Tracking links.
2. Enter a library name and public HTTPS destination. The editable default is
   `https://admin.anchorintopresence.com/#begin`, the app-download landing section.
3. Choose newsletter/email, ambassador, organic social, paid advertising, website
   referral or other marketing. Set the source and campaign; optionally specify
   a placement/creative to distinguish a newsletter button from its footer.
4. Generate and copy the URL, then save it to the shared library if desired.
5. For the next promotion, search for an existing link and choose Reuse details.
   Change the campaign (for example `january_2027_newsletter` to
   `february_2027_newsletter`) or placement and generate a new link.

The shared library requires an existing authorized admin account. Existing links
remain stable: reuse creates a new link if the URL's campaign tags change, rather
than rewriting a previously published campaign. Identical URLs deduplicate and
retain their original library label. Search covers name, campaign, source and
placement with ten records per page. There is no deletion or link expiry.

## Implementation and boundaries

- `src/lib/marketing/links.ts` validates and normalizes inputs on client and server.
  UTM source, medium, campaign and optional content are included. Old `utm_*`
  parameters are replaced; unrelated parameters and fragments are preserved.
- `marketing_link` stores the destination, tags, generated URL, label and timestamps.
  The SHA-256 URL key is unique. No subscriber identity or conversion data is stored.
- `GET /api/admin/marketing-links` lists/searches saved links; `POST` saves them.
  Both verify an admin JWT. Writes require same-origin JSON. Responses are private
  and uncached. Saving uses a unique-index-backed upsert; retries reuse the record.
- No destination is fetched by the server. Copying and opening generated links
  uses the original destination directly, with no redirect or short-link service.
- Tagged links do **not** collect clicks, preserve attribution through store
  installation, grant ambassador offers, or connect to subscription purchases.
  The landing page has no acquisition ingestion added by this change. A website
  analytics/consent integration and mobile/MMP attribution are still required.
- Source names in links are explicit marketing labels, not verified evidence.
  An ambassador tag does not prove an offer redemption or discounted payment.
- The paid medium is `cpc` for this initial builder; destination-specific ad
  platform macros and integration-specific tracking templates are not generated.

Before client use, verify shared database access with the
actual admin accounts. Confirm the public landing-page URL and store buttons, and
finish measurement/consent integrations before promising campaign performance or
install/subscription attribution. Do not put private recipient information into
campaign tags. No campaigns, newsletters or external links are sent by this UI.

## Attribution audit — 2026-12-17

Review complete; end-to-end attribution remains incomplete. The production
release is `3611f724afbd728eb860d005bfe82000f97619fc`. SHA-256 comparisons confirmed
the inspected local link builder, link model, download redirect, download page,
advertising worker and Meta adapter match the deployed source. No settings were
changed, events sent, or campaigns launched during this audit.

| Stage | Confirmed implementation | Missing connection or validation |
| --- | --- | --- |
| Campaign links | UTM source/medium/campaign/content generation and library schema | Saving error is a separate open item; tags alone are not attribution |
| Clicks | Direct destination URLs; legacy home-page campaign queries redirect to `/download` with tags retained | No campaign click collection or store-button click events in this implementation |
| Store handoff | App Store and Google Play buttons use fixed store URLs | Landing-page campaign tags are not passed by these buttons to an install-attribution mechanism |
| Mobile installs | Local Flutter Meta SDK activation after measurement opt-in and iOS ATT permission | Released build configuration and real event receipt not verified; existing app links handle shared content, not acquisition |
| Subscriptions | Backend verifies payments; Meta adapter can send initial Subscribe plus purchase, and purchase-only renewals | No saved campaign/link association on verified payments; real Meta receipt and attribution not verified |
| Meta campaign reporting | Separate read-only Insights connector | Reporting credential currently rejected; see meta-reporting.md. Restoring it does not connect newsletter/ambassador/general tracking links |

The production release environment currently has `AD_MEASUREMENT_ENABLED=true`
and `META_DELIVERY_ENABLED=true`, with app ID, delivery credential and worker
secret present. This supersedes the older December 6 disabled-delivery observation
for release configuration only. Running process environment, scheduler execution,
store notification configuration, installed mobile builds, and Events Manager
receipt were not independently checked. Credential presence is not validity.

### Required next work

1. Finish Meta first: resolve the reporting credential, verify mobile release
   opt-in/configuration and actual app events, check worker scheduling and store
   notifications, then validate consented installation, signup, initial paid
   subscription and renewal against Events Manager and a controlled campaign.
2. For general tracking links, define the attribution approach and reporting
   rules before implementing it. Add consent-aware landing/store-click collection
   and a mobile attribution integration that supports the intended store handoff.
   Merely appending UTM tags does not establish installation attribution.
3. Carry supported acquisition evidence into backend records and associate it
   with verified subscription transactions, with explicit unknown/limited states,
   initial-versus-renewal definitions, consent and duplicate protections.
4. Validate the entire link-to-install-to-subscription flow on both platforms,
   including denied consent, existing installs, restores and duplicate events.
   Only then expose measured campaign conversion totals in the dashboard.

No provider was selected and no additional tracking was enabled by this review.
The user-facing attribution notice is accurate and should remain until the
connections are implemented and validated. This is a known implementation gap,
not a state that will resolve merely by starting advertising.

## Tracking-link origin-error investigation — 2026-12-17

Status: cause reproduced; fix implemented and tested locally, not deployed.

Production nginx serves `admin.anchorintopresence.com` and
`admin.anchorintopresence.net` over HTTPS and forwards requests to
`http://127.0.0.1:3022`, preserving Host and setting X-Forwarded-Proto. The old
POST handler compares the browser Origin directly with `req.nextUrl.origin`,
which need not represent the public site behind this proxy.

A request to the running production app with the public Origin/Host and proxy
protocol headers reproduced HTTP 403 "Invalid request origin." The diagnostic
used a short-lived server-local admin session and an invalid `{}` payload, which
cannot create a link. No production record was written.

The local fix accepts only the two configured HTTPS admin origins with a matching
Host header in production. It does not trust X-Forwarded-Host or arbitrary request
URLs to authorize writes. Direct same-origin local development still works.
Admin authentication, JSON validation, unique URL keys and database failure
handling remain in place. Adding another production admin domain requires an
explicit update to this allowlist after confirming proxy configuration.

All 13 marketing-link tests passed, including save/list/deduplication under the
production proxy header pattern for both domains, invalid and missing origins,
spoofed forwarded hosts, mismatched hosts and authentication failures. These
route tests use an in-memory database model; they are not a production MongoDB
save or a browser acceptance test.

Remaining: deploy the reviewed fix with authorization, then use an authenticated
admin browser to generate and save a test link, refresh the shared library, and
confirm a second save reuses the same record. A real production save has not yet
been verified. This correction does not add click/install/subscription attribution.
