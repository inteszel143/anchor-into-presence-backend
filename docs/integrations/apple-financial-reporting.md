# Apple financial reporting

Implementation prepared locally; live credentials, report verification and deployment
are still required. The existing purchase ledger continues to report initial and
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
