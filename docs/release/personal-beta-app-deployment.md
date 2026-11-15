# Actual application rollout — staging only

Reuses Home/Today/Flow, StagingWorkspace/Connection, TaskAccountSession, Task Core, AccessVerifier and staging repository. No probe, model service, Sites API fallback or task protocol change. Static assets are built with the existing Vite/React stack; no new dependencies. The Worker runs before **every** asset and independently verifies Access JWTs. API requests go to the existing authenticated/fenced handler. Only session/state/explicit initialization/timer APIs are exposed; migration/backup restore remains unavailable in this first app deployment. Existing offline-page-only Service Worker is copied unchanged.

## Exact requested mutation (pending approval)

- Account `8223cdedc9036d82470fcf2207ac05a0`; Worker **aetiva-staging only**.
- Existing D1 `6d84ee25-5f45-4c9c-ad4d-8d9d76c25096` only. Read schema metadata; stop for unexpected existing application tables. Execute reviewed `staging/schema.sql` (four CREATE TABLE statements; no destructive/reset SQL). Provision one resource row and two recovery guard rows using actual A/B Access subjects and random initial generations. No task state is initialized until an authenticated user explicitly confirms.
- Bind that D1 as DB and the bundled static assets as ASSETS. Set exact nonsecret vars in `staging/web.wrangler.json`. Server-only `ACCESS_SUBJECTS_JSON` contains the two verified real subjects; `RECOVERY_SIGNING_KEY` is a fresh random 32-byte HMAC key, never printed or committed. No real tasks/Vault import.
- Keep existing hostname/Worker All traffic Access, exact A/B whitelist, OTP, 1h, existing workers.dev origin, previews off, routes/custom domains absent, logs disabled. No Access or plan change. No recovery-drill changes.
- Build: `node scripts/build-staging-app.mjs`. Deployment (only after approval): `node node_modules/wrangler/bin/wrangler.js deploy --config staging/web.wrangler.json --no-bundle`.
- Immediately read back deployment/version, DB UUID and bindings. Anonymous/forged identity requests must still be intercepted by Access. User A/B/C then exercise actual login; test only disposable SYNTHETIC task records. CPU-limit failures are app blockers, not permission to weaken checks or upgrade plans.

## Identity evidence and access to SQL

2026-11-15 dashboard readback confirms hostname app `628f7c50-c538-4861-8baa-253466bffc53` matches exact origin and takes priority over Worker-level app. Its AUD is the value in the config; issuer is the Worker Access JWKS team. A has an actual OTP session for this hostname application; B must log in to establish its real stable identity. No token/cookie is read, exported or fabricated. Backend cryptographically checks issuer/AUD/subject on every request, including static requests. A control-plane user UUID still requires successful runtime authentication before declaring acceptance.

Existing Wrangler OAuth supports Workers scripts but lacks D1 scope. Approved SQL may use the signed-in dashboard console, with exact statements and resource visible. Do not extract dashboard credentials or silently expand OAuth permissions.

## Stop / rollback

On unexpected identity/resource, anonymous access, data corruption or Free-plan blocker, stop writes. Roll the staging Worker back to known bootstrap version `bb2ce58f-387d-4084-bb1d-11716e550af1` using official Wrangler rollback; read back effective bindings/routes/Access. Preserve new D1 schema/rows; rollback of code is not database rollback. No DROP/DELETE/reset. The original v14, production release gate, main, and drill remain unchanged.

## Acceptance (not yet executed remotely)

Mac A → explicit initialization → task create/start/decompose/complete step/pause/restart → reload; Mac B separate data; C edge denial; iPhone same A → reads Mac task → updates step → Mac reload sees update → close/reopen. Physical iPhone must be user-operated. No declaration of delivered Beta until these are recorded. Use only disposable tasks until separate backup/restore and capacity acceptance.
