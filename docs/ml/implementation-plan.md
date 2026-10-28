# AETIVA-ML-001 implementation plan

This change implements **Milestone 1 only**, after auditing existing components. Each later milestone requires its own implementation, verification and review. No speculative services, ML dependencies or UI redesign are included.

## Exact M1 file scope

Added:

- `lib/behavior/schema.ts`, `identity.ts`, `storage.ts`, `store.ts`, `features.ts`, `index.ts`
- `tests/behavior/foundation.test.ts`, `fixtures.ts`
- `scripts/run-behavior.mjs`, `scripts/behavior-demo.mjs`
- `docs/ml/architecture.md`, `behavioral-data-schema.md`, `model-evaluation.md`, `implementation-plan.md`

Updated: `package.json` (test/demo commands), `README.md` (scope and documentation links). No existing task logic, database schemas, APIs, UI files, package dependencies or Laurentina files are modified.

## Milestone gates

| Milestone | State | Deliverable and exit gate |
| --- | --- | --- |
| 1. Data foundation | Implemented | Strict 13-event schema, atomic local persistence adapter, point-in-time features, opt-in, retention/deletion, synthetic tests/demo; lint/type/build checks pass |
| 2. Task prediction | Pending | Distinct start/conditional completion interfaces, transparent unavailable/rule/statistical fallback, mature censored cohorts, reproducible lightweight supervised training/evaluation and calibration |
| 3. Intervention | Pending | Explainable deterministic policy, preferences/quiet hours/burden controls, observable outcome attribution, offline comparison; optional experimental bandit behind disabled flag |
| 4. Decomposition | Pending | Provider-neutral candidate generation, deterministic mock, replaceable selection, revision-preserving user-approved resizing and feedback |
| 5. End-to-end | Pending | Trusted browser identity, consent/deletion controls, stable task/step/action IDs, committed-action tracking, restart/device tests and prediction → action → feedback demonstration |

## M1 verification record

Verified: 25 behavioral foundation tests and 4 existing PWA tests pass (29 total, zero failures). TypeScript checking and ESLint pass. The synthetic demo completes successfully. See the accompanying delivery report for production build and publication results; these checks do not imply trained model quality.

Tests use synthetic data only. Reopening an injected persistence adapter verifies serialization and state restoration at the storage boundary. Full browser reload, account switching, mobile device behavior and task execution flow remain M5 acceptance checks. M1 has no automatic collection and no user-facing behavior change.

## Next step: M2 design prerequisites

Before creating training examples, define explicit decision/observation coverage, stable recurrence-instance IDs, undo/reopen semantics and matured outcome windows. Existing snapshots cannot supply trustworthy historical negatives. A cold-start interface should return unavailable probabilities or transparent rules, without inventing learned confidence. Build the training/evaluation harness on labeled synthetic scenarios for correctness, but keep production learned inference unavailable until real authorized data meets adequacy checks.

Preserve independent AETIVA operation throughout. Laurentina integration stays an optional adapter; do not duplicate behavioral records or modify its repository.
