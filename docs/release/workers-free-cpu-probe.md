# Workers Free CPU acceptance — approval package

**PROBE READY, NOT DEPLOYED.** Prepared 2026-11-15 on
`integration/ml004-personal-beta`, starting at clean `b83bd8b`. Native-fetch repair: `de01522`.
This package is source/test readiness, not permission to deploy, CPU acceptance,
Personal Beta GO, or migration approval.

## Verified baseline and live read-only evidence

- 1MiB UTF-8 request cap; 1032192-byte state cap leaves 16KiB recovery envelope space.
- Exact schema, verified identity, CAS, recoveryGeneration, SQL transaction/receipt,
  legacy-writer rejection and final-write checks remain in place.
- Task Core, task schema, taskWriteVersion=1, modelVersion=2, Vault and production
  hosting/protocol are unchanged. Real migration manifests remain disabled.
- Wrangler OAuth was independently read back and matched account
  `8223cdedc9036d82470fcf2207ac05a0`.
- Live `aetiva-staging` deployment: `6130c737-4caf-4501-be1a-88534b35d47f`;
  version `bb2ce58f-387d-4084-bb1d-11716e550af1`, 100%; bindings=[];
  script etag `460238a1becb8acecdf6980957ed468d4eea3b94ab0b4c41ef9d0a614c3712bc`.
  It is the previously reviewed fixed-403 bootstrap. No replacement occurred.
- This round made only whoami/deployment/version metadata reads. No remote SQL,
  Worker settings, Access, D1, secrets, routes, plans or production resources changed.
- Existing ingress/Access and Free evidence is historical; fresh All traffic,
  effective hostname-vs-Worker AUD, A/B/C and subscription confirmation remain
  deployment preconditions. `usage_model=standard` is **not** proof of Free.
  The recovery-drill Worker is outside the change target and was not modified.

## Probe boundary

`staging/cpu-probe/worker.ts` reuses the actual AccessVerifier, stateSchema,
canonicalization, exactState and hash code. It never imports a repository, task
execution writer, Vault, model provider, training or UI. It refuses any runtime
binding, including unexpected vars/secrets/assets/DB, before authenticating.
The only allowed future request is **POST on the existing staging root `/`**;
no new hostname, URL path, route, preview, CORS exception or identity helper exists.
All other methods/paths/query strings return 403.

The body is at most **128 UTF-8 bytes**, with exactly:

```json
{"scenario":"medium","phase":"exact","sample":0}
```

All fields are finite enums/integers. No task, prose, file, accountId, input JSON,
behavior history or model output is an accepted workload. Unknown/invalid/oversize
controls are refused. Workload text is generated **offline at build time** from
SYNTHETIC fixtures, frozen into the bundle and never returned by the endpoint.

| Scenario | Frozen canonical JSON bytes | Meaning |
| --- | ---: | --- |
| small | 51291 | Small synthetic account |
| medium | 600001 | Synthetic capacity/export-shaped state, above 504222 |
| large | 900001 | Larger bounded synthetic state |

Each has a known SHA-256. Phases are baseline (auth/control only), schema
(JSON parse + stateSchema), canonical (JSON parse + canonicalization), digest
(SHA-256 of already canonical frozen bytes), and exact (actual exactState + hash).
There is no D1 stand-in or fabricated transaction in the probe. It measures only
these CPU-related paths, **not** the full state/timer/restore endpoints.

Bounds: one workload in flight per isolate; 30 admitted unique samples per isolate;
40,000,000 weighted byte-passes per isolate; a compiled activation window no longer
than 20 minutes; consumed sample/budget is never refunded after failure. The manual
runner allows at most 30 requests, concurrency 1, two samples per batch, 65s between
batches, 10s timeout, no automatic next batch/retry and an explicit stop function.
The complete planned matrix reserves 37,231,032 weighted byte-passes. These weights
are conservative planning units, **not** measured CPU time or instruction counts.

**Quota limitation:** isolate counters reset with a new isolate. Neither the HTTP
handler nor a refreshed browser is a durable global counter. Global deployment-wide
30-request enforcement cannot be claimed without shared coordination. The reviewed
scope therefore combines per-request/per-isolate hard limits, a bounded trusted
A/B runner and a short activation window. Approval must explicitly accept this
scope; if a strict distributed global cap is mandatory, deployment stays NO-GO.
No new storage/infrastructure was introduced to conceal this limitation.

## Closed artifact vs future activation

`node scripts/build-cpu-probe.mjs` creates `work/cpu-probe-review/closed/`.
It is deterministic and **deny-all**, with access=null and a zero activation window.
The exact config source is `staging/cpu-probe/wrangler.review.json`.
The bundle, config, browser helper and input hashes are recorded in
`docs/release/workers-free-cpu-probe-manifest.json`. No large generated bundle or
private plan is committed. The offline package verifier refuses to treat closed
or synthetic-local artifacts as deployable.

An activated package is intentionally **not built** yet. Before it can be built:

1. User completes isolated real A/B/C acceptance on the two existing bootstraps.
2. Fresh control-plane review confirms target account, Free plan, precise Access
   All traffic + hostname precedence, OTP, 1h and exact A/B-only policies.
3. Effective issuer/AUD and genuine verified A/B subjects are obtained through a
   separately approved supported mechanism. Do not extract/request Cookie or JWT.
4. Create an explicit private local plan matching `approvedPlanSchema`; include the
   fixed short window, verified identity config and actual operator evidence.
   Boolean evidence flags are review attestations, not cryptographic proof.
   SYNTHETIC identities/issuer cannot be promoted through the approved-plan path.
5. Build/verify the activated artifact, publish its **new** exact hashes for review,
   and obtain separate user approval for that artifact and bounded test run.

The closed artifact's hashes cannot authorize a later, differently configured bundle.
No approval or real identity evidence is manufactured by these tools.

## Actual local checks and limits

- Probe tests: 14/14, including real RSA on SYNTHETIC JWT/JWKS; C/anonymous/forged/
  issuer/audience/expiry rejection; root/same-origin/strict body guards; UTF-8,
  streamed oversize cancellation; three sizes/five phases; replay/busy/byte budgets;
  zero-binding rejection; no prose/credential logs; generic errors; package hash
  tampering; stopped/failed runner and retained partial observations.
- Existing staging/capacity suite: 37/37 (35 prior + two native-fetch regressions).
- Native local workerd smoke: 1/1 at **2026-05-22 compatibility only**, with synthetic
  identities, pinned mocked JWKS and actual outbound network disabled.
- The installed workerd cannot start the target **2026-11-01** compatibility date.
  The initial exact-date test failed for that tooling limitation. No package was
  downloaded and the target config was not downgraded. Exact-date runtime acceptance
  remains unverified; the older-date smoke is not a substitute.
- Full `npm test`: 244/244 (PWA 4, behavior/intelligence 228, compatibility 12).
  `npx --no-install tsc --noEmit`, production build and local staging bundle PASS;
  existing framework size/classification warnings remain. `git diff --check` PASS.
  The clean-commit release check remains blocked; it is not a push/deployment bypass.
  Local test execution time is never labeled Workers CPU.

Native smoke exposed two real P1 availability defects in the reused AccessVerifier:
`redirect:error` is unsupported by native Workers fetch, and storing unbound fetch
as an instance method supplies an invalid receiver. Minimal fixes use manual
redirect handling (all 3xx still refused) and a global-receiver-preserving default
wrapper. Signature/issuer/AUD/sub/expiry/JWKS pinning and no credential forwarding
remain intact. Red tests and native failures preceded fixes; the final native smoke
passes. The independent `edac5de` checkout and deployed bootstraps remain untouched.

## CPU / wall / failure / first-use evidence plan

Worker responses explicitly contain `workerCpuMs:null` and `workerWallMs:null`.
There is no console logging or persistent invocation logging in the probe config.
It never serializes incoming requests, credentials, identities, exceptions or fixtures.
The browser helper retains only allowlisted metadata, statuses and client round-trip
latency; it separates client-observation failures from unknown Worker outcomes.

[Workers timers](https://developers.cloudflare.com/workers/runtime-apis/performance/)
freeze across pure computation on the edge. Do not use performance.now deltas as
Workers CPU, inject artificial I/O to obtain timing, or equate network RTT with wall/CPU.
Use existing [platform Metrics](https://developers.cloudflare.com/workers/observability/metrics-and-analytics/)
for real CPU/wall quantiles, invocation counts/outcomes and version/time-window
correlation. No Paid Tail Worker, Analytics Engine binding or logging setting is needed.
Do not enable raw invocation/header logging merely to collect timings.

After future approval, run one scenario/phase batch at a time in separate metric
windows, recording the exact deployed version, UTC interval and client observations.
If platform aggregation/sampling cannot distinguish batches or match request counts,
mark that phase **INSUFFICIENT EVIDENCE**. Do not invent per-request CPU or subtract
quantiles to assert precise component costs. Two samples are diagnostic, not a stable
statistical performance claim. Missing platform CPU/wall/outcome records stay null.

Responses include an ephemeral instance ID, request ordinal and first-workload flag.
Same-instance later requests can be grouped as warm observations. First-in-isolate
is only a first-observed-request marker; it does not prove a forced infrastructure
cold start. If eligible platform-linked cold/warm samples are unavailable, leave the
comparison unverified. Do not create deployments or extra invocations to force cold
samples without another explicit approval.

No real Worker CPU/wall, remote failure rate, cold/warm result, D1 transaction or
restore performance was measured this round. Even a future CPU probe PASS cannot
replace real D1/CAS/receipt/generation/recovery and device acceptance.

## Exact later deployment and rollback plan — DO NOT EXECUTE NOW

Use the existing Node22.16.0 / Wrangler4.92.0. Set these non-secret process options
for each authorized command: `CLOUDFLARE_ACCOUNT_ID=8223cdedc9036d82470fcf2207ac05a0`,
`WRANGLER_SEND_METRICS=false`, `WRANGLER_WRITE_LOGS=false`, `CI=true`.
Run only in this product checkout. No command below ran against Cloudflare this round
except the read-only whoami/deployments/version metadata checks above.

Prepare locally **after evidence exists**:

```sh
node scripts/build-cpu-probe.mjs --plan work/cpu-probe-review/approved-plan.json
node scripts/verify-cpu-probe-package.mjs work/cpu-probe-review/approved
```

Stop on either failure. Compare the activated hashes with the separately approved
hashes, re-read current deployment/bindings/Access/Free and stop on drift or paid plan.
Only after explicit approval of that exact activated artifact:

```sh
node node_modules/wrangler/bin/wrangler.js deploy --config work/cpu-probe-review/approved/wrangler.json --no-bundle
```

Config target is only aetiva-staging; account pinned; existing workers_dev=true;
preview_urls=false; routes=[]; observability=false; zero D1/assets/services/vars/
secrets/limits/paid bindings. Preserve existing Worker-level Access unchanged.
The recovery-drill Worker, Sites/v14, main and all databases are outside this operation.

Immediately read back (replace VERSION_FROM_DEPLOY with the actual returned ID):

```sh
node node_modules/wrangler/bin/wrangler.js deployments list --name aetiva-staging --json
node node_modules/wrangler/bin/wrangler.js versions view VERSION_FROM_DEPLOY --name aetiva-staging --json
```

Also inspect actual Domains/Routes/Bindings/Access in the control plane. Confirm 100%
approved version, zero bindings, unchanged sole protected workers.dev, previews off,
no other URLs or routes, and exact Access A/B-only/OTP/1h. Check anonymous/forged/C
rejection at Access **before** any synthetic workload. Worker 403 alone is not Access
proof. No body/credential/header capture is required or allowed.

Stop on mismatch, anonymous reachability, unexpected binding/URL, non-200 workload,
CPU resource termination, unknown/missing metrics, quota anomaly or paid requirement.
No auto retry, limit increase, provider switch, weakened validation or database writes.
If the separately approved rollback contingency is invoked, restore exactly:

```sh
node node_modules/wrangler/bin/wrangler.js rollback bb2ce58f-387d-4084-bb1d-11716e550af1 --name aetiva-staging --yes
```

Read back the resulting deployment/version and zero bindings; verify fixed bootstrap
403 behind unchanged Access, no extra URL, and recovery-drill unchanged. A rollback
creates a new deployment ID referencing the original version. This is code rollback,
not database rollback; there is no database in the probe. If the pinned version is no
longer available or any resource differs, stop for review rather than overwriting an
unknown version/config. The activation window also fails closed automatically.

Browser test helper, only after login and exact artifact approval: paste the built
`browser-runner.js` in DevTools on the existing authenticated staging origin, then
`const probe = AETIVASyntheticProbe.manualRunner()` and explicitly call, for example,
`await probe.batch('small','baseline')`. It starts nothing on load. Use `probe.stop()`
to cancel, `probe.snapshot()` for redacted counts/rows; no Cookie/JWT extraction.
Wait at least 65s between batches and correlate platform metrics as above.

## Review and publication boundary

A separate static/data-flow review pass in this Codex session checked source imports,
control-to-workload flow, native auth, actual artifact/config hashes, async reservation,
error/log sinks, runner cancellation/partial results and unchanged core protocols.
This is not an independent human/third-party security audit. Open limitations are
explicit global-quota scope, pending real identity/Free evidence, exact-date runtime,
remote CPU attribution and all D1/device acceptance. None is silently marked PASS.

Only reviewed source, synthetic tests and engineering reports may be pushed to the
existing Private development branch, after scanning outgoing history and checking
remote ancestry/automation. No main/force push, deployment or production integration.
The release gate remains `compatibility_review_required`.

## Scope freeze

Stopped expansion at user request. Source-only review artifact remains closed and
unpublished to Cloudflare. Remaining real identity, global-quota scope, Free CPU
and target-date runtime gates are explicitly unverified; no release approval.
