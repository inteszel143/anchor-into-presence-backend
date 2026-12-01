# Marketing Analytics tracking links

Status: local implementation, not deployed. Analytics use backend account and verified payment records; attribution is not yet connected.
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

Before client use, deploy the code and verify shared database access with the
actual admin accounts. Confirm the public landing-page URL and store buttons, and
finish measurement/consent integrations before promising campaign performance or
install/subscription attribution. Do not put private recipient information into
campaign tags. No campaigns, newsletters or external links are sent by this UI.
