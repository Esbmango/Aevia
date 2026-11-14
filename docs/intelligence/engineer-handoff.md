# Intelligence 07/08 — engineering handoff

Local research/engineering branch from product `968d6d5`; independent from Sprint 04/05 `5cbbe44`. No main merge, deployment, protocol/DB/Vault/consent change or new dependency. Actual evaluation results are recorded separately after freezing this candidate.

```mermaid
flowchart LR
  U[Explicit task + voluntary context + full constraints] --> P[Prepared intent / exact payload disclosure]
  P --> A[One-shot authorization / pinned provider]
  A --> G[Local Qwen or synthetic adapter]
  P --> R[Independent local rules]
  G --> V[Strict schema + limited grounding boundaries]
  V --> S[Replaceable selection policy]
  R --> S
  S --> C[User review / edit / confirm]
  C --> T[Existing Task Core proposed transition]
  T --> W[Existing Session + CAS writer — caller responsibility]
  E[Existing authorized behavioral vault] --> B[Eligibility gate]
  B --> X[Real training blocked]
  D[SYNTHETIC mature outcomes] --> L[Batch logistic + delayed online replay]
  L --> H[Memory-only synthetic shadow / erase]
```

## Responsibilities and entry points

- `lib/semantic-decomposition.ts`: selectively reused ML-004 schema, payload whitelist, validator and labeled mock. No duplicate grant machinery, global nonce, old browser proxy or provider key configuration.
- `lib/intelligence/contracts.ts`: versioned intent/provider contract, bounded UTF-8 streaming, deterministic boundary rejection. Full optional constraints remain intact, up to 4000 characters; exceeding any schema/budget rejects rather than slicing. Numeric units use limited NFKC normalization. These checks are **not full semantic validation**.
- `engine.ts`: prepare → authorize → run → validate preview → approve. Per-request provider/model/runtime binding, 5-minute grant, 15-minute preview, synchronous budget debit, explicit abort, 45s default timeout. No automatic provider switch. Excludes notes, recovery checkpoint, Vault and behavior history. Provider changes require a new disclosed request.
- `providers.ts`: GPT/Doubao/Claude contract stubs are disabled; synthetic injected proxy is a test double only. No authenticated server, cloud transport, keys, endpoints or live cloud claims. Future proxy must independently validate real session/authorization; in-process types are not a server security boundary.
- `local-provider.ts`: Node-only, installed/pinned Qwen digest, fixed localhost Ollama, synthetic-only inputs, zero credentials/redirects/tools, bounded response and output tokens. No HTTP listener or public proxy is added. Seed and prompt version aid reproduction but GPU/model runtime is not guaranteed bitwise deterministic.
- `learning/policy.ts`: validated candidate policy returns a fixed Balanced default, probability=null. Start-probability training does not justify a learned granularity/intervention ranking. No bandit, OPE or causal effectiveness claims.
- `learning/pipeline.ts`: diagnostics refuse mismatched account/consent epochs before counting data. Reuses existing feature extraction, mature/censored labels, purged temporal partitions, L2 logistic and calibration. Adds actual SGD predict-before-learn replay and memory-only 50-model/7-day synthetic shadow lifecycle, lineage invalidation and deletion. No real dataset is returned by diagnostics.

## Trace and approval boundaries

`IntelligenceTrace` is ephemeral, schema-validated and bound to registered immutable preview contents. It includes actual provider/model/prompt/schema versions, hashes, timing, tokens when available, fixed feature names and exclusions. It carries no task prose. Do not persist it into the existing encrypted history schema: no new Vault format was approved. Hashes remain in memory; do not expose them as public telemetry.

`explainTrace` describes the actual rule/fallback/model mechanism. Format pass, finite boundary pass, candidate actionability and human semantic approval are separate concepts. All generated plans require review; no confidence is invented. Returned `coreApprovalReceipt` preserves the existing decomposition validation contract: its legacy `edited` flag means deviation from the Core's rule template, **not evidence that a human authored model text**. Use `intelligenceTrace` + `userOverride` for generation attribution/explanation. The Core receipt is a compatibility validation receipt, not an AI explanation.

Approval returns a proposed ordinary task + exact Undo receipt only. It does not save, start, complete, award points, alter parent status or overwrite handwritten checkpoints. A future UI must display exact payload/destination before authorization, preserve drafts, capture fresh TaskAccountSession scope and save via existing CAS. This branch does not enable the new engine in Today/Flow, and does not introduce a second task store.

## Real-data boundary (blocked, not implemented by weakening safeguards)

- `RELEASE_CAPABILITIES.training=false`; BehavioralEventStore rejects enabling training consent. No new permission is collected.
- Existing persisted observations are point actions, not verified continuous coverage. `localDataset` cannot establish negative outcomes. No inactivity-as-failure or fabricated coverage.
- Separate training consent + reviewed continuous coverage protocol + adequate mature classes + account/deletion lineage + held-out evaluation are required before any real activation. This requires separately authorized design; the current task schema/Vault must not be silently extended.
- Consequently **REAL TRAINING NOT YET RUN**. Synthetic artifacts are explicitly productionEligible=false and cannot authorize real inference or data exports.
- Deleting/changing source events or consent/data epochs invalidates shadow lineage; erase removes in-memory artifacts. Reload loses models. No unencrypted artifact database; CLI output contains synthetic fixtures only. Existing vault erasure/export behavior is unchanged. No claim that unlocked-browser compromise is protected.

## Reproduce and debug

Use Node 22.16.0 and the existing installed project dependencies (no install needed).

1. `npm test`; `npx tsc --noEmit`; `npm run build`; `git diff --check`.
2. `node scripts/intelligence-demo.mjs` after test compilation. Actual batch/SGD parameter updates, temporal held-out metrics, predict-before-learn receipts, shadow prediction/erase, and mock→policy→confirm→Core transition assertions; no actual save.
3. `node scripts/intelligence-evaluate.mjs rules --freeze=<full candidate commit>` runs the 10 development + 6 holdout fixtures.
4. Optional authorized synthetic local inference: replace `rules` with `qwen-development` (one task), then `qwen-holdout` (maximum two). Requires unchanged frozen source and exact installed model digest. Sequential, no retry; stop batch on timeout. Paid providers remain NOT TESTED.
5. For a failure: inspect trace reason/versions and synthetic evidence; do not add raw task/runtime logging. Account/task changes invalidate previews. CAS conflicts must reload/review, never auto-overwrite. Corrupt/late output falls back; original input stays in the prepared intent.
6. `npm run release:check` is expected to remain `compatibility_review_required` on a clean committed checkout. A passing unit suite never bypasses production release or database recovery requirements.

## Integration / review backlog

Before 04/05 merge: review the small additive diff against `968d6d5`, verify no changes to Task Core/Session/CAS/taskWriteVersion=1/modelVersion=2/Vault/dependencies, retain the production import boundary test, then explicitly design UI consent integration. No physical iPhone/PWA, real cloud identities or remote restoration are validated by these synthetic CLI tests.

This local engineering slice is not Personal Beta activation. Human semantic review, larger real-model holdout, independent reviewer sign-off, real coverage/consent design and safe server integration remain separate gates. Do not present a second pass by the implementation author as an independent external review. No trained real-personalization model exists.
