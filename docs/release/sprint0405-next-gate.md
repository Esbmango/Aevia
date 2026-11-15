# Sprint 04/05 next gate — smallest authorized steps

2026-11-14 (America/New_York). Product baseline `5f410af`; backend remains clean `edac5de`. This is a local plan + read-only audit, not deployment approval. Current read-back artifacts are in ignored `work/next-gate/`; private export QA stays outside Git. Do not treat old README “not authenticated” text as current Cloudflare state.

## Cloudflare live read-back

Account `8223cdedc9036d82470fcf2207ac05a0`: Wrangler4.92.0 OAuth whoami succeeded and matched the account. Workers Free is **Current plan** in the dashboard ($0; 100k requests/day, 10ms CPU/request). No billing/plan/Access/resource setting was changed. D1 quota dashboard showed2/10 databases and5GB total limit. CLI D1 list was permission-denied; dashboard metadata below was read independently, no OAuth scope expansion or SQL.

| Resource | Live deployment | Live100% version | Current bindings |
| --- | --- | --- | --- |
| aetiva-staging | 6130c737-4caf-4501-be1a-88534b35d47f | bb2ce58f-387d-4084-bb1d-11716e550af1 | [] |
| aetiva-recovery-drill | c0101ad9-6fe2-427e-82a0-2ddf587fc0f0 | 2aa584d2-05bf-474a-a6cf-866c826b0103 | [] |

Read-only CLI operations used: `whoami --json`, `deployments list --name <exact-worker> --json`, `versions view <current-version> --name <exact-worker> --json`, and attempted `d1 list --json`, with the reviewed bootstrap configs selecting only this account. No deploy/rollback/secret/query command ran remotely.

Both live script ETags are `460238a1becb8acecdf6980957ed468d4eea3b94ab0b4c41ef9d0a614c3712bc`, matching the approved bootstrap control-plane identity. An ETag is **not** asserted to be a SHA-256 of the local source/bundle. Deployment/version/ETag identity and local deny-all handler tests support unchanged bootstrap code; actual authenticated Worker403 still requires A/B acceptance.

- Both production workers.dev endpoints are **already enabled**, as separately approved earlier. No new opening is needed. Preview URLs are off; no custom domains or routes. Worker Access is **All traffic**, exact Worker scope covering production/previews.
- Full Access application inventory contained4 apps: two exact-hostname apps and two Worker apps, no visible wildcard/account-wide destination. UI priority is **hostname → Worker → account**. Each app had exactly one applicable Allow policy, shared by its hostname/Worker pair.
- A/B only: `esbmango@gmail.com`, `ethashan@bu.edu`. Policies `52fde28a-6898-4d0a-9983-5192ad65c670` (staging), `a31f6063-671e-47d5-8fc2-efe30824173c` (drill); one Emails Include rule, no Everyone/Bypass/domain/team-wide Allow. Policy session inherits application.
- All4 apps: only One-time PIN selected; accept-all-IdPs off; One Client authentication off; application session1h. This is configuration evidence, not proof of actual expiry/OTP behavior.
- Hostname app IDs: staging `628f7c50-c538-4861-8baa-253466bffc53`; drill `6f5ac151-cc36-448a-b4f9-94f7ea38dda7`.
- Worker app IDs: staging `9d1645f3-7b01-438c-bed5-2b4d16d78b5b`, AUD `f8d4a048f55b8a70eda9f973d955f676fd05f922075093b6612c572c903cd910`; drill `adcc669c-bee9-42bc-a8d0-322185d00ea3`, AUD `160048555e9e0c45fa0cc57815fa7b4b886a868394f3da88f2976673058ec030`.
- Issuer/JWKS team observed: `https://holy-night-dac6.cloudflareaccess.com`. **Effective signed-token AUD/sub is not yet verified**. Because hostname policies win, never blindly configure the backend with the Worker-app AUD shown here. No JWT/Cookie/OTP was collected.

D1 dashboard resource IDs, same account, distinct:

- aetiva-staging: `6d84ee25-5f45-4c9c-ad4d-8d9d76c25096`
- aetiva-recovery-drill: `692fbddd-faa0-46e1-817d-6a2af4db2b6f`

Neither is bound to either target Worker. Metadata/zero recent query counts are not evidence of empty schema/data. Production Sites DB UUID/mapping remains unknown; no inference of source DB isolation merely from names/domains. No D1 SQL or source DB reads occurred in this audit.

## Supported source-account / freshness verification (not performed on v14 here)

- Use the original site's normal interactive login; never move browser cookies/tokens to localhost. In inspected v14 code, authenticated same-origin `/api/behavior-identity` is a pure identity GET returning a pseudonymous account ID, with no task/DB initialization. A user-approved read in the source origin can establish the current session's identity if that deployed endpoint exists; 401/404 stops the check, not a search for hidden routes. Do not print that identity or guess a Cloudflare subject from an email.
- Such a response alone does **not** bind an older downloaded file to that account. The JSON lacks account/revision/signature, and filename time/UI “已同步” cannot prove server freshness or complete history. SHA-256 only pins the existing bytes. No new export, production API call or browser-storage access occurred here.
- The inspected `/api/state` GET initializes a missing row, so it is not blindly authorized as a strict read-only freshness check. A supported non-initializing source snapshot/version interface is needed (or a separately reviewed source/platform change) to bind trusted account + revision + canonical-state hash + as-of observation. Canonical content hash and original-file byte hash are different evidence. No such new endpoint is invented or invoked here.
- Then explicitly approve the Sites-account→verified-Access-account mapping and final private diff. Keep the original export and independently verified recoverable backup; single-account JSON is not whole-DB disaster recovery. Cutover must include automatic/cross-device writers and final-delta reconciliation, not assume “no manual edits” proves quiescence.

## Actual HTTP and remaining A/B/C acceptance

Existing credential-free probe ran on both already-open exact origins: **12/12** anonymous/forged-header GETs returned302 Access-login interception; no bootstrap marker. Paths `/`, `/api/state`, synthetic unknown path, each plain/forged. Redirects not followed, no credential flags. This does not validate A/B/C, a signed AUD or every possible endpoint.

Real tests remain **NOT RUN**. For **each** of these origins:

- `https://aetiva-staging.esbmango.workers.dev/`
- `https://aetiva-recovery-drill.esbmango.workers.dev/`

Use independent clean Chrome profiles for A/B/C, not Incognito windows sharing cookies. User enters OTP personally. Record only actor A/B/C, origin, status, Worker marker present/absent, and result; no tokens, Cookie, OTP, callback URL or full HAR/headers.

| Actor | Expected proof |
| --- | --- |
| Anonymous / forged headers | Access interception, **no** `X-Aetiva-Bootstrap` |
| A, B separately | OTP permits; then status403 + body `Access denied.` **and** response header `X-Aetiva-Bootstrap: deny-all` |
| C (outside A/B) | Access rejects; no Worker marker; an A cookie cannot be reused as C evidence |

User can inspect only status and that non-secret response header in browser Network. Bare403/text alone is inconclusive. Real1h expiry/relogin and physical iPhone/PWA tests remain pending. Disabled preview/version entries were audited in control-plane inventory, not opened or claimed HTTP-tested. Do not enable them to “test” without approval. An unexpected anonymous Worker marker stops progression; no business rollout or silent Access weakening.

## Local readiness / uncovered blockers

- Existing `StagingConnection` → original `TaskAccountSession` → existing state/timer logic retained. UI epoch and server generation are separate. Explicit initialize only; all state/timer writers handshake identity/namespace/generation/revision and enforce UTF-8 bytes. CAS conflict/lost response requires re-read/receipt reconciliation, never blind overwrite. Vault follows verified account and remains local/origin-bound.
- Backend `edac5de`: strict Access signature/issuer/audience/time/sub whitelist; resource UUID/namespace guard; generation+CAS inside writers; HMAC/preimage-bound restore; atomic receipt/state/fence transaction. Current real token subjects and effective AUD are missing, so it is not ready to deploy with real auth parameters. No synthetic JWT result is real acceptance.
- **Capacity blocker:** current client and backend limits are256000 UTF-8 bytes. The selected export's redacted minimum-write estimate exceeds this limit (value kept in private local report). Preserve the cap; no truncation or attempted real upload. Larger data needs separately reviewed capacity/CPU tests, not automatic limit increase or paid upgrade. A schema-valid large SYNTHETIC state is now tested to be rejected before transfer.
- Free10ms CPU: signature verification and full-state hash/JSON/restore must be measured remotely in small SYNTHETIC batches. Local SQLite/Node success is not proof of Workers Free viability. PBKDF2/AES backup encryption stays on user device; no passphrase in Worker.
- Full UI/assets are not deployed; standalone staging API isn't a complete Personal Beta. Do not deploy the default Sites `dist/server` bundle to these Workers or use permissive CORS/fallback identity. Same-origin frontend/PWA integration needs separate approval.

Actual local results: `npm test` **244 pass** (PWA4 + behavioral/prediction/integration228 + release12); dedicated pure-file verifier **11 pass**; actual `edac5de` composed backend contract **29 pass** with synthetic JWT/disposable SQLite; probe unit tests **2 pass**; targeted local bootstrap handler tests **4 pass**. TypeScript passed. No UI changes; production build not rerun in this audit. No real export was supplied to any SQL/HTTP/model test. No trained ML, paid provider or release-gate activation.

## Smallest next cloud approval — read-only schema preflight only

**First complete A/B/C with existing URLs; that requires no cloud change.** The smallest following cloud operation to approve is **one metadata-only SQL statement per exact D1 below**, not schema creation/binding/deployment:

```sql
SELECT name,type FROM sqlite_master
WHERE type IN ('table','index') AND name NOT LIKE 'sqlite_%'
ORDER BY type,name;
```

Targets: staging `6d84ee25-5f45-4c9c-ad4d-8d9d76c25096`, drill `692fbddd-faa0-46e1-817d-6a2af4db2b6f`, account above. It reads no task rows, writes nothing, opens no endpoint and creates no resource/key. Do not execute before explicit approval. Use supported authorized tooling; current CLI D1 permission failure must be resolved by the user or an approved dashboard path, never by extracting credentials. Capture only schema names/types; unexpected existing application tables stop the plan. Stopping requires no rollback because this step has no writes.

## Later business-deployment proposal — NOT execution-ready/approved

After schema preflight and verified real A/B subjects/effective AUD, submit exact generated configs/provision SQL and hashes for a **new separate approval**:

1. Reuse only these two Workers/D1s; no source/production bindings, domains or new paid resources.
2. If preflight proves appropriate, execute reviewed `edac5de:staging/schema.sql` (SHA256 `0fad47c6eafc1c09e3a95bd45167bf17e600714e3c7af66ef2be82fbdb117f8f`): `life_states`, `recovery_guards`, `restore_receipts`, `staging_resource`. No DROP/DELETE/reset. Preexisting/unexpected schema requires review, not blind CREATE retry.
3. Per DB, provision one exact resource/namespace metadata row and two verified A/B guard rows with fresh generation. No real tasks; task state inserted only by later explicit SYNTHETIC initialization. No provision file with fake subjects is generated now.
4. Add exactly one `DB` binding to its matching UUID, reviewed identity/namespace vars, separate server-only32-byte `RECOVERY_SIGNING_KEY` per Worker via secure tooling. No keys in chat/Git/argv/client. Secrets and safe subject-discovery support each require explicit scope; neither happened here.
5. Deploy only reviewed `staging/worker.ts` API bundle, keeping existing Access, preview-off and route/custom-domain absence. Actual config/bundle hash and AUD must be reviewed before approval. Endpoint/code change from403 bootstrap is material and not authorized by this report.
6. A/B real isolation: A create small SYNTHETIC state; B cannot read/write A; forged body/headers, stale UI epoch/generation/CAS reject. Export A→client encryption→validation→private diff→explicit approved restore into drill A. Check source A/B unchanged, exact fields/points/checkpoint, new fence, duplicate/lost-response/concurrent/failed-transaction behavior. Separate remote drill authorization required; no v14 copy.
7. Stop on auth/binding/namespace/Free quota/CPU/capacity failure. Within any future approved rollback scope, restore the exact deny-all Worker versions above and read back entries/bindings; **retain DB schema/data/receipts**. Stopping API access is not DB rollback. Data recovery requires separately verified preimage + logical restore with new generation, never Git reset or clearing rows.

No approval is requested for unknown parameter values or a bundled all-phases rollout. All steps after the metadata-only proposal remain conditional. Real migration stays **NO-GO** until source provenance/freshness/recoverable backup, account mapping, capacity, remote restore, device acceptance and user-approved private preview are satisfied.
