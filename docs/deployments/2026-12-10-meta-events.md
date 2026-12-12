# Backend and admin deployment — December 10, 2026 (Asia/Manila)

Deployed with explicit user authorization.

- Live release: `3611f724afbd728eb860d005bfe82000f97619fc`.
- Application source: `8fb4671f009d4de360ad541370d469eea6e6fa53`.
- Current: `/var/www/meditation-deploy/releases/3611f724afbd.uXuLHjMv`.
- Rollback: `/var/www/meditation-deploy/releases/0a0c89eea17d.aDhExr41`.
- Local release checkout: `/private/tmp/anchor-live-release-20261210`.
- Server log: `/home/ubuntu/meditation-deploy/backend-20261210/deploy.log`.
- Archive SHA-256: `388acbbe56f35ba92d4667b187e6a3e2073bfa515ddc2b059f4d82ced43e4c05`.

Changes include registration completion markers from successful new email/social
account creation, atomic legacy OTP consumption, and a non-monetary Subscribe
alongside initial verified paid Meta purchases. Renewals remain purchase-only.
The current download-page/icon styling changes are included as well.

Production remains on Next.js 15.5.20 and Node 22.23.2. The isolated release uses
byte-identical production package.json/package-lock.json. Because disk space was
limited, its deployment script compares both manifests, requires at least 1 GiB
free before build, and links the existing identical dependency tree instead of
installing another copy. Build, tests, release switching and rollback checks remain.
The dependency target is
`/var/www/meditation-deploy/releases/c1edb6c2e05a.vWP0cRcm/node_modules`;
retain that release while it is referenced. No framework upgrade was performed.
Next 15 changed the release tsconfig JSX option to preserve during its build.

Validation:
- Local and server backend suites: 255 passed, 1 opt-in integration test skipped.
- Four release-script tests passed with fixtures for dependency reuse.
- Production compilation, lint/type checks and build completed successfully.
- Post-restart social-login validation health check passed.
- Public /download and /admin/login returned 200.
- Anonymous /admin/advertising, /api/admin/marketing-analytics and
  /api/admin/marketing-links returned 401.
- Deployed SHA and runtime version verified; MongoDB active.
- Existing environment files, Firebase credentials and both dependency manifests
  match the previous release. Public upload target is unchanged.
- About 863 MB free remains on the 38 GB root volume (98% used).

Authenticated admin workflows and real social authentication were not exercised.
No integration flags were enabled, no test purchase/event was sent to Meta, and no
mobile release was built or published. Live Meta receipt and financial/attribution
reconciliation remain separate validation work. Backend deployment does not enable
mobile registration tracking in previously released apps.

Retain current, rollback, dependency and upload target releases. Use the existing
recovery procedure and recorded previous-release path if rollback is needed.
