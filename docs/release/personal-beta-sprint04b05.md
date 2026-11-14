# Sprint 04B–05 execution record — 2026-11-14

## Subsequent approved Phase 2 update

After the initial preparation commit, the user separately approved the two exact protected workers.dev entrances and anonymous/forged-header checks. Enabled only production workers.dev for `aetiva-staging` and `aetiva-recovery-drill` through the dashboard. Previews remain false; routes/custom domains/bindings remain empty. No Worker code or business deployment. Account-wide Access remains off.

Live, credential-free probes: **12/12 Access login redirects** (each origin: `/`, `/api/state`, nonexistent SYNTHETIC path × anonymous/forged headers). Redirects pointed to the configured team login; no bootstrap marker observed. Raw redirect queries/cookies/tokens were not saved. This verifies those anonymous paths were intercepted, **not** that real A/B/C or all possible edge cases passed. Evidence: `staging-anonymous-live.json`, `drill-anonymous-live.json`, `phase2-worker-control-plane.json` and ingress screenshots in the local evidence directory.

Actual OTP tests for A/B/C remain **NOT RUN**: no six-item results were supplied. Both URLs are bootstrap security test endpoints, not an AETIVA app. No subject helper, D1/SQL/secret, frontend or business deployment is approved. Personal Beta remains NO-GO; later sections describe the earlier preparation state and authorization plan.

**Personal Beta: NO-GO for important personal data.** 04B control-plane configuration and local adapter work are complete; public ingress, real identities, remote writes/restores and physical-device acceptance are not authorized/completed. Production v14 has not been accessed or modified.

## Actual delivery

| Phase | Status / evidence |
| --- | --- |
| 04B Worker Access | Saved and reopened both Worker-specific All traffic applications; exact original A/B Allow policies, OTP only, 1h. No account-wide change. URLs remain off. |
| Protected entry / A/B/C | Preparation only. No HTTP probes, OTP, tokens or subject discovery. Separate approval required. |
| 04C local adapter | `385a5db`: opt-in transport, explicit initialization UI, existing TaskAccountSession, separate UI and recovery generations, UTF-8 limits, Vault identity injection. Actual reviewed backend contract tested locally. |
| 04C remote backend | NOT deployed/bound. edac5de remains a clean independent checkout. |
| 04D complete app | Existing Today/Flow composed with adapter in loopback SYNTHETIC QA. No staging build profile or remote frontend release enabled. Same-origin static/API assembly remains to be reviewed. |
| 04E remote recovery | NOT executed. Local SQLite/handler tests cannot prove remote D1 recovery. |
| 05 Mac / iPhone / PWA | Mac Chrome synthetic workflows operated. Real Access Mac, physical iPhone, installed PWA, real A/B/C and cross-device sync NOT accepted. |

## Cloud changes and readback

Account: `8223cdedc9036d82470fcf2207ac05a0`; official Wrangler logged in and matched. Node 22.16.0 / Wrangler 4.92.0 reused. Workers Free Active and Teams Free Base read from subscription rows. No plan changes.

| Worker | New Worker-level application | New AUD | Reused Allow policy |
| --- | --- | --- | --- |
| aetiva-staging | 9d1645f3-7b01-438c-bed5-2b4d16d78b5b | f8d4a048f55b8a70eda9f973d955f676fd05f922075093b6612c572c903cd910 | 52fde28a-6898-4d0a-9983-5192ad65c670 |
| aetiva-recovery-drill | adcc669c-bee9-42bc-a8d0-322185d00ea3 | 160048555e9e0c45fa0cc57815fa7b4b886a868394f3da88f2976673058ec030 | a31f6063-671e-47d5-8fc2-efe30824173c |

The platform created these applications on Apply Access. Both initially accepted all available IdPs; explicitly restricted them to One-time PIN, saved and reopened. Cloudflare One Client authentication is off. Policy session inherits application 1h. Policies each contain one Include Emails rule with only `esbmango@gmail.com` and `ethashan@bu.edu`. C has not been added; actual C rejection is pending.

Existing hostname applications `628f7c50-c538-4861-8baa-253466bffc53` / `6f5ac151-cc36-448a-b4f9-94f7ea38dda7` remain distinct, exact-hostname, A/B-only, OTP-only, 1h. Do not substitute new Worker AUDs for hostname AUDs without verifying the actual matching application. Hostname/path overrides Worker, which overrides account fallback: [official hierarchy](https://developers.cloudflare.com/workers/configuration/cloudflare-access/). The account-wide Workers switch remained off.

| Worker | Unchanged active deployment | Unchanged active version |
| --- | --- | --- |
| aetiva-staging | 6130c737-4caf-4501-be1a-88534b35d47f | bb2ce58f-387d-4084-bb1d-11716e550af1 |
| aetiva-recovery-drill | c0101ad9-6fe2-427e-82a0-2ddf587fc0f0 | 2aa584d2-05bf-474a-a6cf-866c826b0103 |

Official CLI readback: one deployment each, 100%, bindings=[]; identical approved script etag. Dashboard Domains: production and preview switches false, no custom domains or routes. No new Worker deployment, code edit, D1 binding, SQL, secret or business endpoint.

D1 inventory read ONLY from dashboard metadata: staging `6d84ee25-5f45-4c9c-ad4d-8d9d76c25096`; drill `692fbddd-faa0-46e1-817d-6a2af4db2b6f`; different UUIDs, same intended account. No database content queried. Local evidence (outside Git): sibling `work/sprint04b05-evidence/access-control-plane.json`, `worker-control-plane.json`, application readback text and screenshots.

## Verification and corrected issue

- Full `npm test`: 4 PWA + 205 behavior/prediction + 12 v14/v15/candidate compatibility = **221 pass, 0 fail** (207 baseline + 14 adapter tests).
- `node --test tests/staging-access.test.mjs`: **2 pass**, entirely synthetic response classification, no HTTP.
- `node scripts/verify-staging-contract.mjs ../release0032`: **29 pass** = 26 existing staging cases + 3 new composed adapter/actual-handler cases. Uses real edac5de validation/repository code, synthetic signed JWT/JWKS and disposable SQLite; not real Access/D1. New tests overall: 19; combined local executions: 252.
- TypeScript and production build pass. Existing build warnings: >500kB chunks and vinext static route classification; no new dependency. `git diff --check` passes.
- Actual-source review found `/api/session.namespace = repository.site = STAGING-<UUID>`, not the raw config UUID. Correcting fixtures first reproduced 12 failures; fixed client comparison without changing backend/schema, then all passed.
- Local Chrome: explicit initialize → title/Enter → Start → rule preview/edit → injected failed save (draft/error retained) → retry → start step → complete one (1/2, parent still open, points 0) → Stuck preview/reject → Pause/manual checkpoint → reload → explicit recovery choice → resume. Synthetic A→B→A clears unsaved B draft, keeps A saved state. 390px viewport: document width/scroll width both 390; primary action 300×44. Not physical iPhone.
- No model calls, training, real task/history/credential access, protocol upgrade or release-gate bypass.

## Engineer handoff

1. Production `Home()` still uses the original Sites transport by default; staging composition is **not** imported by that page. `TaskAccountSession`, Task Core, state/timer APIs, schema, taskWriteVersion=1/modelVersion=2, Vault format, consent and release scripts are unchanged. Privacy source guard now checks the injected same-origin identity call; original runtime privacy tests remain.
2. Staging composition: a **stable, origin/namespace-pinned** `StagingConnection` → `StagingWorkspace` → `Home({transport})` → original TaskAccountBoundary/Session → original writes. Select target only in reviewed build code; never from query/localStorage/email. Recreate the composition when changing target, do not hot-swap a live connection prop.
3. Transport maps only `/api/behavior-identity` to verified `/api/session`; it never decodes a browser JWT. Backend edac5de verifies issuer/audience/signature/sub. Namespace must equal `STAGING-<configured UUID>`. generation comes from the server, not UI epoch.
4. Every state/timer writer gets fresh handshake, exact body revision/account/version and byte limit before transfer; never auto-retries. A detected account/generation change invalidates requests, remounts UI and clears device navigation hints. Unknown identity hides same-account drafts; network recovery can reveal them after verification. A committed write with lost response needs reread/CAS reconciliation; it cannot be undone by cancelling fetch.
5. Task and Vault operations share the injected identity transport; unlocking/erase/revalidation all use it. Nothing copies checkpoint text into behavioral records. Vault remains device/origin-local, not server backup or automatic cross-device Vault sync. An unlocked compromised browser remains outside encryption's protection.
6. Local QA: Node22 `node scripts/dev-integration.mjs`, visit `http://127.0.0.1:5186/tests/browser/staging.html`. Fixture uses the real task API and synthetic session/transport, sessionStorage disposable data. Delete only this QA origin's synthetic storage to reset; never clear an existing real Vault/origin. No credentials needed.
7. Debug identity/initialization first (`StagingView`, metadata/error codes only), then inspect lease epoch, server generation, revision and exact snapshot. Never log prose, JWT/OTP/Cookie or passphrases. CAS conflicts require reread and deliberate reconciliation. Do not weaken frozen-core tests to bypass integration failures.
8. Existing Settings JSON download is a plain account-state export; **not** verified encrypted backup/restore, Vault recovery, or whole-DB disaster recovery. Important personal data remains NO-GO until remote drill and device acceptance.

## Next approval and remaining gates

Next request is **only** enable production workers.dev URL on the two already protected deny-all Workers (exact origins in acceptance checklist); previews=false, routes=[], custom domains=[], zero bindings and original 403 code. No D1/SQL/secret/subject/front-end changes included. On anonymous Worker reachability, stop and close only the just-approved ingress; never delete unknown resources or disable Access.

After A/B/C bootstrap acceptance, separately review verified-subject discovery and exact effective AUD; then exact two-D1 schema/guards/bindings, HMAC secret handling and business deployment. No synthetic identity may stand in for real subjects. Then same-origin static frontend/API composition with no Sites fallback, permissive CORS or private caching; then remote encrypted backup/independent restore drill and device checklist. All remain separate authorization gates.

Release check remains `compatibility_review_required`; production approval, real recovery and physical-device evidence are absent. Sprint 06 should focus on observed friction after real trials (Today density, one-action visibility, recovery wording), not new models or infrastructure.
