# INT-001.1 staging deployment attempt — 2026-11-16

Historical blocked attempt. **Superseded by the successful approved create-only
deployment recorded in [live evidence](int0011-live-2026-11-16.md).** No claim below
that the cloud is unchanged should be read as its current status.

## Result

**BLOCKED before any cloud mutation. Integration API is NOT deployed/enabled.**
The user approved the additive metadata SQL, exact-path machine Access and staging
Worker update. Authorization to perform those actions is not missing; the current
Wrangler OAuth credential lacks the D1 permission needed for the mandatory backup.
No repeat approval of the same deployment scope is needed after that is resolved.

## Freshly verified state

- Branch `integration/ml004-personal-beta`, clean starting HEAD `99c6b29`.
- Official `wrangler whoami --json`: authenticated OAuth, correct account
  `8223cdedc9036d82470fcf2207ac05a0`. Scopes: user/account read, offline access,
  Workers scripts write; **no `d1:write`**. No credential value was extracted.
- Current deployment `03928366-3c03-481a-9b4f-342c3bff9164`, 100% version
  `241da3b3-cb38-42e5-9dfc-0d79ae09b188` (UX-002). No Worker update occurred.
- Official version readback: DB binding UUID
  `6d84ee25-5f45-4c9c-ad4d-8d9d76c25096`, ASSETS run Worker first, existing
  issuer/AUD variables and two secret binding names retained. No secret value read.
- Signed-in official Dashboard confirms that UUID is `aetiva-staging` in the
  target account. Drill has a different UUID and was not modified.
- Schema-only Dashboard query: existing `life_states`, `recovery_guards`,
  `restore_receipts`, `staging_resource` plus Cloudflare internal `_cf_KV`.
  No integration table/index exists. No task or behavioral rows queried.
- Dashboard Time Travel: 7-day restore window. Retrieved current pre-change
  bookmark ending `…651be3bb`. This is a platform recovery reference, **not a
  separately exported and restore-tested backup**. No restore operation executed.
- Reviewed `staging/integrations/schema.sql`: exactly three CREATE TABLE and one
  CREATE INDEX statements; no UPDATE, DROP, DELETE, replacement or data import.

## Exact blocker

Official command attempted, with private ignored output destination:

```sh
node node_modules/wrangler/bin/wrangler.js d1 export aetiva-staging \
  --remote --config staging/web.wrangler.json \
  --output work/int001-private-backup/pre-int001.sql
```

Cloudflare endpoint: account / D1 database UUID / `export`.
Result: **Authentication error, code 10000**, exit 1; no backup file created.
This attempt did not return the historical 7403 code. No credential, raw API
response containing data, SQL dump or personal record is included in this report.
The backup directory is ignored and permission 0700. No backup/restore success
is claimed. No workaround or hidden HTTP migration endpoint was used.

Stop condition applies: no metadata SQL, Access application, Service Token,
allowlist/session change, secret update, deployment or real/synthetic cloud task
write was attempted. No plan upgrade, v14, Vault or recovery-drill changes.
The current API paths still belong to the previously deployed app; the new
Settings integration section is not live.

## Checks rerun on this attempt

| Check | Actual result |
| --- | --- |
| `npm test` | 255/255: PWA 4, behavior 239, release compatibility 12 |
| `node scripts/run-staging-tests.mjs` | 80/80; disposable SQLite and synthetic identities only |
| `npx tsc --noEmit` | Passed |
| `npm run build` | Passed; existing chunk-size warning |
| `node scripts/build-staging-app.mjs` | Passed; local assembly only |
| `git diff --check` | Passed |
| `release:check` | Remains `compatibility_review_required`; not bypassed |

No live Integration API credential, revoked/expired-token, D1 atomicity/CAS,
idempotency, isolated-account write or device test was executed. Local tests do
not substitute for these. Normal browser login was not newly reauthenticated or
used to inspect task contents during this blocked attempt.

## Resume from this gate

Use official Wrangler OAuth reauthorization in the same execution environment,
adding only required D1 scope alongside the existing scopes. The supported command
is below; **not started in this attempt** because insufficient permission is an
explicit stop condition. The user completes the official authorization page; do
not request pasted tokens, cookies, API keys or OTPs.

```sh
node node_modules/wrangler/bin/wrangler.js login --scopes \
  user:read account:read workers_scripts:write d1:write
```

Wrangler adds `offline_access` itself; supplying it explicitly is rejected by
this installed CLI. The corrected command above was used during the later resume.

After authorization, independently read back identity/scopes and current cloud
state again. Create the approved complete SQL export in a private local directory,
verify integrity and restore into an isolated **local** SQLite database without
printing records. Capture a fresh platform recovery bookmark. Only after backup
verification proceed with the already-approved additive SQL, exact-path Access
Service Auth and Worker flag update, preserving existing secrets/bindings.
Access administration can use the already-authorized official Dashboard session;
do not extract that session into CLI/API credentials.

Record actual path application/policy/service-token identifiers and destination,
read back effective precedence, then use disposable accounts for live tests. The
existing real account is not an isolated fixture. No real-account task creation is
authorized by this deployment verification. Lack of an independently provisioned
disposable identity must be reported before write tests, not solved with a fake
JWT, changed allowlist or manual user_id.

## Rollback boundary

No rollback is needed: no cloud mutation occurred. The captured working UX-002
version above remains the code rollback point for the future approved update.
If later activated, disable/roll back the integration Worker, remove only the new
path application and revoke its machine credential; preserve task data and
receipt metadata. Code rollback does not restore the database. Database restore
must be separately controlled and must account for writes since the backup.

Official references checked:
[D1 export](https://developers.cloudflare.com/d1/best-practices/import-export-data/),
[Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/).
