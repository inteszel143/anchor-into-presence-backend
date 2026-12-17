# Dashboard feedback fixes — December 17, 2026

User authorized live deployment in this session. Release completed and verified.

- Release snapshot: `b4f9321f5998f0ddb6891a3933ecc27c2de357f6`.
- Current: `/var/www/meditation-deploy/releases/b4f9321f5998.eXnKXJKg`.
- Rollback: `/var/www/meditation-deploy/releases/3611f724afbd.uXuLHjMv`.
- Local isolated checkout: `/private/tmp/anchor-release-20261217-9d0y4q14`.
- Server deployment files/log: `/home/ubuntu/meditation-deploy/backend-20261217`.
- Archive SHA-256: `f606e09a5beb0d065fcb0b225c2d9ec9e62c21d42268295925877b78a0338bec`.
- Runtime preserved: Next.js 15.5.20, Node 22.23.2. Both dependency manifests
  remain byte-identical to the previous production release.
- Dependencies reused from
  `/var/www/meditation-deploy/releases/c1edb6c2e05a.vWP0cRcm/node_modules`.
  Retain that directory while releases reference it.

## Tina's four feedback items

1. **Meta reporting resolved:** the replacement token from local configuration was
   validated against Meta, transferred via encrypted SSH stdin and installed only
   as `META_ADS_ACCESS_TOKEN` in the staged `.env.production.local`. The temporary
   transfer file was removed. A fresh request to the live authenticated reporting
   endpoint returned HTTP 200, matching App ID 1594524162430820, zero matching ad
   sets and zero rows. This confirms reporting connectivity, not event delivery
   or campaign attribution. Error wording now distinguishes rejection from a
   confirmed expiration. No credential is included in this record or archive.
2. **Attribution remains incomplete:** click-measurement code was deployed with
   `MARKETING_CLICK_MEASUREMENT_ENABLED=false`. The public session endpoint returns
   204 and the admin library reports measurement disabled. No provider was selected,
   no mobile release was performed, and installation/subscription attribution is
   not connected. See [implementation](../integrations/tracking-attribution.md).
3. **Tracking-link save resolved:** through the public HTTPS site's authenticated
   admin API, a temporary link was created (201), saved again without duplication
   (200), and found in a fresh library query. An unrelated Origin was rejected
   (403). Only the newly created verification record was then removed by exact
   ID/name/URL match; existing campaign links were not changed.
4. **Apple month mapping resolved:** live authenticated requests confirmed
   September 2026 → August 30–September 26, November 2026 → November 1–28, and
   December 2026 → HTTP 404/not_ready. December no longer selects September's
   report. Financial amounts were not independently reconciled in this check.

## Validation and operational notes

- Local and production backend suites: 270 passed, 0 failed, 2 opt-in integration
  tests skipped. The click-measurement localhost MongoDB integration test was
  separately run successfully during implementation.
- Four deployment-script tests passed with fixtures for dependency reuse,
  build failure, health-check rollback and blocked major upgrades.
- Production compilation, lint/type validation and static generation passed.
- Restart health check passed; PM2 reports the application online.
- Public `/download` and `/admin/login`: HTTP 200.
- Anonymous marketing-analytics and marketing-links API access: HTTP 401.
- These were real production API checks, not a browser acceptance test or a real
  user login. No test subscription, campaign, or Meta conversion event was created.
- Existing `.env`, `.env.local` and Firebase service-account files were preserved
  byte-for-byte. Only the reporting token and explicit disabled click flag changed
  in `.env.production.local`; all other parsed values remained unchanged.
- Existing uploads and prior release retained by the release script.
- Removed only rebuildable webpack caches from inactive releases
  `0a0c89eea17d.aDhExr41` and `79a4618821e5.qRYzsx1g` to meet build free-space needs.
  No runtime artifacts, dependencies, uploads or release source were deleted.
- Approximately 1.1 GiB free remains on the 38 GiB root filesystem. Additional
  storage capacity should be addressed before enabling new measurement storage.

For rollback, use the existing documented release-switch procedure and the
retained rollback path above. Its old reporting credential remains rejected, so
reverting code would also revert that configuration unless explicitly restored.
