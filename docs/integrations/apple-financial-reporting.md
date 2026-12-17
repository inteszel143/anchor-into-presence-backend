# Apple financial reporting

Deployment update 2026-12-17: the fiscal-period mapping and label correction is
live. Authenticated API checks confirmed September and November coverage and
December's unavailable-report response. See the
[deployment record](../deployments/2026-12-17-dashboard-feedback.md). This
supersedes the local-only/pending deployment status in the investigation below.

The connector is deployed and live report-period retrieval was checked on
2026-12-17. A fiscal month mapping correction is tested locally but not deployed;
see the investigation below. Financial amounts have not been reconciled against
App Store Connect during this check. The existing purchase ledger continues to report initial and
renewal gross by purchase date. The new financial report reads Apple directly,
without modifying purchases or sending advertising events.

## AWS configuration

Configure these server-only values in the production environment:

```dotenv
APPLE_FINANCE_VENDOR_NUMBER=
APPLE_FINANCE_ISSUER_ID=
APPLE_FINANCE_KEY_ID=
APPLE_FINANCE_PRIVATE_KEY_PATH=
APPLE_FINANCE_PRODUCT_IDS=
```

Use an App Store Connect **Team API key** with Sales and Reports access (for example,
a Finance role), not an In-App Purchase signing key or Individual API key. The vendor
number is in Payments and Financial Reports. Store the downloaded private `.p8` key
outside public directories and source control, readable by the backend account only.
Use an absolute server path for APPLE_FINANCE_PRIVATE_KEY_PATH.

APPLE_FINANCE_PRODUCT_IDS is the comma-separated list of exact Product IDs from
this app’s In-App Purchases/Subscriptions. It must match Vendor Identifier in the
financial report. Include retired products if historical revenue is wanted. This
explicit allowlist prevents adding unrelated vendor products to this app’s totals.
Do not use the numeric app ID as a substitute for subscription Product IDs.

After deploying and restarting, open Marketing Analytics → Net revenue after fees and refunds → Apple
financial report, select a published Apple fiscal month and click Load financial
report. Confirm the fiscal dates, products, currencies and amounts against the
original Apple report before relying on the totals. No new cron job is required:
this report is fetched on demand. The existing payment worker remains separate.

## Definitions and limits

The endpoint downloads the consolidated FINANCIAL report, region ZZ, for one
Apple fiscal month. It requires the existing admin session and never returns keys
or unfiltered report contents. Responses are private and not cached. Unsupported
formats, malformed money, oversized reports and API failures produce errors,
never fabricated zero totals. Download and decompression are capped at 20 MiB.

- Settled gross: sale units multiplied by absolute Customer Price.
- Refunds: absolute returned units multiplied by absolute Customer Price.
- Net proceeds: signed Extended Partner Share, including returns.
- Fees & taxes: gross minus refunds minus net proceeds, calculated only for rows
  sharing the same customer and proceeds currency. This is a **combined deduction**,
  not commission alone. The detail table preserves currency pairs. Net-revenue summary cards combine
  only net proceeds with the same settlement currency, including proceeds from
  different customer currencies. No currency conversion is performed. Returns are
  already included in net proceeds and are not deducted again.
- Arithmetic uses integer millionths with safe-integer checks before formatting.
- Report periods are fiscal/settlement periods, not the dashboard’s UTC purchase
  date filter. Initial/renewal classification is not present in this financial
  report and is retained only in the separate verified purchase table.
- Net proceeds are not the final bank transfer. Banking adjustments, withholding,
  exchange rates and payment thresholds may affect payout.
- No report/permission/key is not evidence of zero revenue. No matching products
  is displayed as an explicit coverage message.
- Google financial reporting remains unconnected while the user focuses on iOS.

References:
- https://developer.apple.com/documentation/appstoreconnectapi/sales-and-finance
- https://developer.apple.com/documentation/appstoreconnectapi/get-v1-financereports
- https://developer.apple.com/help/app-store-connect/reference/reporting/financial-report-fields/
- https://developer.apple.com/help/app-store-connect/reference/reporting/financial-report-regions-and-currencies/

## Net-revenue display update

The dedicated net-revenue section and per-settlement-currency summary cards are
implemented locally, not deployed. No new fee estimates or percentage assumptions
are used. Negative net proceeds remain visible, and missing reports are never
shown as zero revenue. Google continues to show its unconnected setup state.

## Month mapping investigation — 2026-12-17

Status: cause confirmed, local fix tested, production deployment pending.

The month input provides calendar notation such as `2026-12` for December 2026.
The old connector sent this value unchanged as Apple's `filter[reportDate]`.
Apple interprets it as fiscal year 2026, period 12 (September), not December.
The running production endpoint reproduced Tina's observation: selecting
`2026-12` returned report dates `2026-08-30` through `2026-09-26`. The label echoed
the requested month while the dates were parsed correctly from Apple's file.
This is a report-selection mapping bug, not a date-parsing or timezone bug.

The local correction maps named months to Apple's fiscal year and period:
January–September map to periods 04–12 of the same fiscal year;
October–December map to periods 01–03 of the next fiscal year.
Validation of future selections still uses the original calendar-month input,
so next-fiscal-year API codes are not incorrectly rejected. The response retains
the selected month and actual coverage dates from the file. The UI now labels
the report with a month name and identifies coverage dates separately.

Read-only live checks using the corrected mapping in memory, with no deployed
file changes, returned:

| Selected report month | Apple API reportDate | Result |
| --- | --- | --- |
| September 2026 | 2026-12 | August 30–September 26, 2026 |
| November 2026 | 2027-02 | November 1–28, 2026 |
| December 2026 | 2027-03 | HTTP 404, report not available |

December must therefore show the existing unavailable-report state, not silently
fall back to September or show zero revenue. No financial amounts, credentials,
or transaction details were printed. No production configuration was changed.

Validation: all 18 financial-report tests passed, including all twelve month
mappings, fiscal/calendar year transitions, the exact September reproduction,
unavailable December behavior, currency separation and refund reconciliation.
TypeScript checks and git diff whitespace checks passed. Deployment and browser
acceptance remain outstanding; do not tell Tina the live issue is already fixed.

References checked:
- [Apple finance report API](https://developer.apple.com/documentation/appstoreconnectapi/get-v1-financereports)
- [Apple report date fields](https://developer.apple.com/help/app-store-connect/reference/reporting/financial-report-fields/)
- [Fiscal-period mapping discussion](https://stackoverflow.com/questions/77456038/app-store-connect-api-to-download-financial-reports-c)
