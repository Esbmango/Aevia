# Sprint 04/05 — bounded migration capacity prototype

Date: 2026-11-14. Product branch: `integration/ml004-personal-beta`.
Starting clean HEAD: `f0dfbfd`; implementation: `646922e`.
**Local transport/recovery prototype PASS; real migration and Workers Free acceptance NO-GO.**
No real export was opened, uploaded or imported. No Cloudflare control-plane calls,
SQL, bindings, Access, deployed code, production origin or permissions were changed.

## Decision and complete capacity chain

| Option | Fit and cost | Decision |
| --- | --- | --- |
| A: bounded whole request | Existing snapshot/CAS + atomic receipt/generation transaction; no upload tables; enough transport headroom for the reported 504222-byte minimum | Implement locally, gated from deployment |
| B: bounded chunks then atomic finalization | Requires owner/generation-bound manifests, chunk digests, quotas, expiry and garbage collection. Final whole-state schema checks, Task Core merge and digest verification still cost CPU | Does not solve this CPU blocker by itself; not implemented |
| C: compression or incremental state storage | Compression adds decompression limits/CPU; incremental storage/validation changes persistence, writer fencing and recovery design | Not justified for this slice; requires a separate design if Free CPU remains unattainable |

Previous chain: `StagingConnection.fetch` UTF-8 guard → Access-verified
`createStagingHandler` → `boundedText` (256000 bytes, including streamed bodies) →
`exactState` → original `createTaskStateAPI` → generation-bound lease/CAS.
`/api/timer` additionally bounded its resulting full state. Backup preview/restore
used the same HTTP bound, then `RecoveryService` digest/owner/HMAC/preimage checks
and `RecoveryRepository.restore` transactional receipt/state/generation update.
The backup codec's existing 2MB logical bound and Task Core's 2M-character bound
were different inner checks; neither overrode the earlier 256000-byte refusal.

New **local candidate** bounds in `lib/staging-capacity.ts`:

- Full HTTP request: **1048576 UTF-8 bytes**, client and server share one constant.
- Persisted state: **1032192 bytes**; 16KiB reserved for source/intent/restore metadata.
- Strict schema, field preservation, JWT verification, account/namespace/generation,
  CAS, confirmation, digest, signing and receipt checks remain in place.
- Oversized/truncated/invalid bodies fail without a state write. Nothing is truncated,
  filtered or removed to make a payload fit. Drafts remain caller-owned.
- The staging repository also checks actual initialize/CAS/restore bytes before SQL.
  This catches retained server timers and post-restore revision increments, which
  cannot be bounded by checking incoming state alone. Request-local translation
  preserves a 413 response even though Task Core safely catches storage errors.
- Signed preview expires after the existing 5 minutes. There are **no chunk uploads,
  temporary upload rows or upload TTL/quota subsystem** to claim as implemented.

## Reuse, protocol and storage boundary

Selectively reused the AETIVA-owned, locally reviewed `edac5de` backend:
`staging/{access,config,handler,repository,worker}.ts`, its schema and synthetic tests.
This is not a merge of the release/cloud branch and includes no deployment config,
real resource metadata, subject identifiers, secrets or provisioning generator.
The existing backup repository gains the already-reviewed explicit `access-staging`
mode; its default remains synthetic-only. Backup source identifiers require a valid
STAGING UUID. Real migration manifests remain refused by `syntheticRestorePackage`.

**No new database schema, task schema, taskWriteVersion, modelVersion, Vault format,
dependency or production writer change.** `staging/schema.sql` is byte-identical to
`edac5de` (SHA-256 `0fad47c6eafc1c09e3a95bd45167bf17e600714e3c7af66ef2be82fbdb117f8f`).
The deployed deny-all Workers are untouched. Their eventual backend installation
would still require separate binding, existing schema SQL, provisioning and secret
approvals; copying a schema into Git does not execute it.
Task Core intentionally retains server timer history on ordinary PUT. Therefore
**PUT is not a complete timer-history migration API**. The synthetic recovery test
seeds its source timer fixture explicitly and uses the real export/restore routes;
it does not claim that ordinary PUT imports timer history.

## Synthetic evidence and actual checks

`tests/staging/capacity-fixture.mjs` creates all records from scratch. Only public
aggregate shape informed it; no actual export bytes, IDs, prose or hashes were read.
The large HTTP write is **600126 bytes**, preview **600634**, restore **601366**.
A v14-shaped conversion separately verifies 112 records, 55 todos, 89 substeps,
505 historical mission snapshots, 55 days, 52 claims, 93 timer sessions and 617
explicit checkpoint additions. Non-null SYNTHETIC checkpoints are also preserved
in the current-schema round trip. The final state equals the approved preview
exactly; comparison to source differs only in documented execution revision fencing.

Eleven new capacity cases cover: UTF-8/exact limit/stream cancellation; partial
upload and retry; lost PUT acknowledgement; actual TaskAccountSession + transport;
A/B isolation; legacy and concurrent writes; wrong owner/source/digest; preview TTL;
transaction failure at all three statements; lost restore receipt and reopening the
same disposable SQL file; duplicate restore/old generation rejection; final-state
headroom including retained timers and revision fencing; large v14 conversion.
A storage-guard-disabled mutation reproduces the retained-timer overflow (200 vs
required 413); restoring the guard passes. No payload or credential is logged.

| Command (existing pinned Node 22.16.0) | Actual result |
| --- | --- |
| `npm test` | 244/244: PWA 4, behavior/intelligence/etc. 228, release compatibility 12 |
| `node scripts/run-staging-tests.mjs` | 35/35: 24 reused backend cases + 11 new capacity cases |
| `node scripts/run-recovery-poc.mjs test` | 23/23 |
| `node scripts/test-export-verifier.mjs` | 11/11, synthetic files only |
| `node scripts/verify-staging-contract.mjs ../release0032` | 29/29 against unchanged, clean edac5de backend (includes overlapping backend cases) |
| `node --test tests/staging-access.test.mjs` | 2/2 offline harness cases |
| `npx --no-install tsc --noEmit` | PASS |
| `npm run build` | PASS; existing bundle-size/classification warnings |
| `node scripts/build-staging.mjs` | PASS; local bundle only |
| `git diff --check` | PASS |
| `npm run release:check` on clean implementation commit | BLOCKED: `compatibility_review_required`; not bypassed |

Counts are separate executions, not an inflated unique-test total. Core task/session,
Vault, dependencies, production hosting and release-gate files match `1d0c8d8`.
No browser/device or remote identity/D1 acceptance is asserted by these tests.

## Local performance — not Workers CPU acceptance

One sample per route, serial synthetic handler run, Node 22.16.0 on darwin/arm64.
RSA token creation and request construction occur before measurement; verified auth,
handler validation, response creation and local SQLite are inside it. JWKS is warm.
Process CPU includes Node worker/GC/native/SQLite activity; it is not isolate CPU.
These are samples, not a percentile distribution or real D1 benchmark.

| Route | Request bytes | Node process CPU ms | Wall ms | Local SQL binding calls |
| --- | ---: | ---: | ---: | ---: |
| PUT state | 600126 | 47.778 | 38.219 | 5 |
| Export | 112 | 48.879 | 44.531 | 6 |
| Preview | 600634 | 67.661 | 64.062 | 7 |
| Restore | 601366 | 85.154 | 64.862 | 9 |

[Workers limits](https://developers.cloudflare.com/workers/platform/limits/)
currently specify Free 10ms CPU/request; network/database waiting is distinct from CPU.
[D1 limits](https://developers.cloudflare.com/d1/platform/limits/) specify a 2MB
string/row limit and Free 50 binding calls per invocation. Local sizes/call counts
fit those structural bounds, but remote binding/quotas are **not verified**.
Repeated full schema parsing, canonicalization and hashing remain substantial CPU
costs. Raising the transport ceiling does not prove Free feasibility; adding chunk
transport without incremental verification would not remove the final cost.
**Do not deploy this candidate or import personal data on the basis of these tests.**
Cold JWKS, isolate CPU/memory, concurrent invocations, remote transactions and real
A/B/C authentication remain unverified. No CPU/plan limit was relaxed.

## Engineer handoff / next approval

- Reproduce locally with the commands above. Test runners compile into disposable
  `work/` folders and remove their fixtures; metrics contain route/status/bytes/time
  and call counts only. No personal-file argument or external model is involved.
- Inspect capacity constants, then handler prechecks and repository final-write
  checks. Do not duplicate or weaken Task Core's timer merge, identity or CAS logic.
- On uncertain PUT success, preserve the draft, re-read server revision/state and
  require reconciliation. On uncertain restore, refresh session/generation, query
  `/api/backup/status` with the digest and re-read state. Never blindly replay.
- A conflict needs a fresh snapshot and newly signed preview; an expired preview
  requires reapproval. Failed transactions leave state/fence/receipts unchanged.
- No new rollback migration exists. Stop writes and retain the existing export on
  a failure; do not downgrade to a protocol-unaware writer or delete data.

Next cloud change, **not authorized or executed here**: after real A/B/C acceptance,
prepare for separate review a SYNTHETIC-only CPU probe for **aetiva-staging only**,
with reviewed source/config hashes. It would replace that Worker's deny-all version
only temporarily, use its already protected origin, accept no personal content and
read aggregate CPU/outcome metrics. No D1, SQL, secret, new hostname, route, preview,
Access policy or paid-plan change. Verify anonymous/forged/C refusal before probing;
stop and restore the recorded bootstrap version on any access anomaly. Probe source
and deployment commands must be reviewed before asking for that specific approval.
The recovery-drill Worker stays unchanged. If Free CPU cannot reliably fit, stop;
a separately reviewed incremental verification design is needed before business deployment.
D1 binding/schema/provisioning, signed-subject setup, business/frontend deployment,
remote recovery and real data import remain separate, later approvals.

## Git publication boundary

Verified CLI owner `Esbmango`, repository `Esbmango/Aevia`, Private, ADMIN.
The existing remote is named **github**, not origin; no remote configuration changed.
Remote main was `8ef8ec6`; target branch absent at first read. No Actions workflows
or repository webhooks were found. Scan/review covers all outgoing history since
remote main plus staged/nonignored files, not just this patch: credential/JWT/key
patterns, forbidden artifact paths, potential state exports and private-file references.
Local pattern-scan canaries pass and no findings were detected before the code commit.
Synthetic fixture credentials are explicitly labeled, not real test account credentials.
This scan/manual review is not a comprehensive security guarantee. Final Private/head
readback, post-documentation scan and ordinary non-force branch push are still required;
the delivery message records the final remote SHA. Release remains blocked independently
of code publication. No main push, PR merge, deployment or real-data upload is authorized.
