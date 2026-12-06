# Google Play financial reporting

Implemented locally, not deployed or verified with the user's real report bucket.
The user supplied gs://pubsite_prod_6115855511464264058/earnings/. A read-only check authenticated with Google but received access_denied for Cloud Storage; permissions/URI still require verification. No account permissions, server
configuration, purchase processing or advertising delivery are changed.

## Configuration

Server-only environment variables:

```dotenv
GOOGLE_PLAY_FINANCE_BUCKET=pubsite_prod_6115855511464264058
GOOGLE_PLAY_PACKAGE_NAME=com.mediation.mindfullyevolve.mindfully_evolve_app
GOOGLE_PLAY_FINANCE_SERVICE_ACCOUNT_PATH=/home/ubuntu/.secrets/google-play-finance.json
```

The package name above matches the current Android applicationId; confirm it against
Play Console before configuration. Bucket accepts a bare name, gs://bucket/ URI, or gs://bucket/earnings/ URI. Both pubsite_prod_ and pubsite_prod_rev_ names are accepted. Arbitrary object paths are rejected. The finance key path falls back to
GOOGLE_PLAY_SERVICE_ACCOUNT_PATH if the dedicated variable is not supplied. Keep
JSON keys outside public directories and source control, readable only by the
backend account. This connector requires python3 (also used by deployment scripts)
for bounded ZIP/CRC verification and UTF-16 decoding; it never extracts to disk.

## Locate credentials

In Play Console, go to Manage account → Play apps reports → Financial. Copy Cloud
Storage URI next to Earnings reports. Do not create a new empty storage bucket:
Google generates the private pubsite_prod_rev bucket for the developer account.
Confirm an existing earnings month and the package name shown in Play Console.

Create or select a service account in Google Cloud Console → IAM & Admin → Service
Accounts. Invite its email in Play Console → Users and permissions, granting the
account-level read-only/bulk-report and financial-data permissions required for
financial exports. Google Cloud project membership alone does not grant access to
this Play-generated report bucket. Download a JSON key from the service account's
Keys → Add key → Create new key → JSON, then upload it securely to AWS. Do not paste
its private key into chat or commit it. An existing authorized service account can
be reused rather than creating a redundant key.

The connector requests only the devstorage.read_only OAuth scope, uses a fixed
Google Storage host and does not modify Google Play or Cloud Storage resources.

## Report behavior

Admin-only GET /api/admin/marketing-analytics/google-finance?month=YYYY-MM.
Select a month under Marketing Analytics → Net revenue after fees and refunds →
Google Play financial report. Reports load on demand and are private/no-store.
Monthly earnings are independent of dashboard purchase-date filters.

The connector lists earnings/earnings_YYYYMM*.zip, downloads the base and additive
adjustment files, decodes one CSV per archive, and filters Package ID exactly.
Only documented earnings files are accepted; sales and invoice-billing formats are
not substituted. Compare source files and totals against Play Console before using
live values. Additional report types must be explicitly supported, not guessed.

Amounts use the signed Amount (Merchant Currency), never exchange-rate estimates:

- Charges includes Charge and Charge rebill.
- Refunds shows the positive deduction for Charge refund (including partial refunds).
- Fees nets Google fee, fee refund, and fee rebill signed lines.
- Taxes nets Tax, tax refund, and tax rebill signed lines.
- Adjustments includes Adjustment, Chargeback, and Chargeback fee signed lines.
- Net earnings sums all included signed amounts. Equivalently:
  charges − refunds − fees − taxes + adjustments.

Currencies stay separate. Integer millionths prevent line-by-line rounding drift.
No individual order IDs, private credentials, buyer data or raw upstream errors are
returned. Other-app lines are excluded; lines without a package ID are explicitly
counted as unallocated and excluded. App totals can therefore omit account-level
adjustments and are not the final bank payout. Unknown in-scope transaction types,
malformed CSV, unexpected signs, unsafe amounts, duplicate objects, incomplete
pagination and corrupt archives fail the entire request instead of returning a
partial financial total. Missing reports display a neutral not-ready state, not 0.

Limits: 10 archives, 10 listing pages, 20 MiB per compressed archive and 20 MiB
combined decoded CSV, 45-second network deadline, 15 seconds per ZIP decoder.
UTF-16 with/without BOM and UTF-8 are supported. Multi-CSV archives are explicitly
rejected pending a verified format; files are not extracted to the filesystem.

## Validation

Local tests cover reconciliation, refunds/fee reversals, exact decimals, negative
net, app/currency isolation, unallocated lines, additive adjustments, UTF encoding,
ZIP errors, permissions, absent reports, configuration, and admin authentication.
Live validation awaits the bucket, authorized credentials, and a published report.

Sources:
- https://support.google.com/googleplay/android-developer/answer/6135870?hl=en
- https://support.google.com/googleplay/android-developer/answer/2482017?hl=en
- https://docs.cloud.google.com/iam/docs/keys-create-delete

## Setup check (2026-12-06)

The downloaded JSON matched service account
play-financial-reports@mindfull-yoga-project-511707.iam.gserviceaccount.com.
OAuth authentication succeeded, but the earnings bucket listing returned access
denied. This is not a missing-month result and does not prove zero revenue.
Confirm global Play Console read/bulk and financial permissions and the Earnings
report bucket URI before retrying. Do not request a replacement key merely for
this permission error.
