# Model evaluation and current verification

**No model is trained, deployed or evaluated on real behavioral data in M1.** No outcome probabilities, population priors, learned personalized ranking, bandit exploration or LLM calls are available. A deterministic explicit-request rule and mandatory audit gate now provide traceable no-probability decisions. `npm test` verifies the data foundation; it is not evidence of predictive performance.

## Runnable M1 checks

```sh
npm test                 # Existing PWA tests + behavioral foundation tests
npm run test:behavior    # Foundation tests only
npm run demo:behavior    # Explicitly synthetic, offline demonstration
npx tsc --noEmit
npm run lint
npm run build
```

The runner compiles TypeScript using the existing dependency into ignored `work/behavior-build`, then runs Node's test runner or demo. The fixture clock is fixed and there is no randomness, network call, user database access or external analytics. The demo uses an in-memory implementation of the persistent-storage contract, reopens the store/adapter, and demonstrates opt-in, observation counts, partition isolation and deletion. This is a restart **simulation**, not a physical-browser restart test. The production browser adapter uses localStorage and Web Locks; UI/device and authentication acceptance tests belong to M5.

Coverage includes all required event shapes; strict privacy allowlists; no/limited history; repeated explicit abandonment and high completion observations; dismissal versus acceptance/success; tracking/intervention preferences; blocked/resumed/revised-step lineage; adapter reopening; per-user isolation; concurrent writes; idempotency; retention/capacity; deletion; corrupt/unsupported snapshots; unavailable/quota-limited storage; and point-in-time feature filtering. Synthetic events are excluded from ordinary feature queries.

## M2 evaluation plan — not implemented

Start with transparent rules and optional statistical baselines; leave probabilities unavailable if unsupported. Keep `P(start | context)` separate from `P(complete | started, context)`. A heuristic reason is not a calibrated ML probability.

Proposed first protocol, to be finalized before training:

| Target | Decision time and cohort | Label/window |
| --- | --- | --- |
| Start | A task presented for action; features known at that decision | Explicit start within 24 hours |
| Conditional completion | Explicit start of that task instance; features known then | Explicit completion within 7 days of the observed start |

These are proposed task-instance windows, not shipped labels. A negative label requires a full, observable window. Data lost to deletion, retention, disabled collection, account/device changes or unobserved intervals must be censored/excluded, not labeled failure. Explicit abandonment remains a distinct observation; whether it maps to a negative depends on the declared target/window. Tasks that are still open within a window are pending. Current events alone do not prove continuous coverage: M2/M5 must add observation/consent interval metadata before supervised negative labels are trustworthy. Define undo, reopening, recurrence and repeated starts before building cohorts.

Use chronological train/validation/test partitions and a window-length purge at boundaries so training outcomes cannot extend into the next partition. Freeze features at decision time using **occurrence and ingestion cutoffs**. Exclude future outcomes, target actual duration, future interventions and revised estimates from inputs. Keep repeat occurrences identifiable and prevent duplicated events/examples across splits. Save schema/feature versions, dataset consent/provenance, split boundaries, label definition, preprocessing parameters, seed and model artifact version.

Start with intercept-only and frequency baselines, then regularized logistic regression. Fit preprocessing and model only on training data. Evaluate held-out Log Loss, Brier Score, ROC-AUC only when both outcome classes exist, and probability calibration (reliability bins with counts; calibration fit only on an earlier validation split). Report per-target sample counts, outcome balance and uncertainty. Avoid tuning on the final test split. Compare against simple baselines; do not claim adequate performance from tiny samples or synthetic fixtures. More complex models require an observed improvement worth their maintenance cost.

Personalization should use real authorized individual history with shrinkage/regularization; do not fit isolated tiny user models. No global population dataset exists in this repository. Introduce one only with legitimate collection, explicit authorization and documented provenance. Training/evaluation commands and model loading/fallback tests are deliverables of M2, not included as nonfunctional placeholders in M1.

## M3 and M4 evaluation plans — not implemented

Interventions: measure task starts, resumes and completions after a shown intervention within predeclared windows; also measure dismissals and prompt burden per active day. Acceptance is a separate event, never a success surrogate. Account for overlapping prompts, quiet hours, recency, opt-out and missing observations. Observational associations do not establish causal effects. Offline simulation uses clearly labeled synthetic scenarios. Contextual-bandit exploration must remain off unless the user opts in and rate limits/preferences are enforced.

Decomposition: evaluate start and conditional completion separately by candidate granularity, actual task difficulty/duration, interruptions and accepted overrides. Generation and selection are separate adapters. Test deterministic mocks and LLM-unavailable fallback before any provider integration. Compare revision-aware outcomes while preserving original goals and history; do not force resizing. Learned ranking requires suitable real outcomes and held-out evaluation.

## Remaining user-requested acceptance tests

The ten requested scenarios span multiple milestones. M1 tests cover the data behavior for empty/small/repeated-abandonment/high-completion/dismissal histories, opt-out, trace preservation, adapter reopening and isolation. Policy behavior, actual dynamic decomposition, full task execution restoration and predictor/LLM fallback tests require M2–M5. They are **pending**, not counted as completed by storage-only tests.


## Mandatory privacy gate before M2

The [threat model](privacy-threat-model.md), [decision contract](decision-traces.md) and [verification matrix](privacy-verification.md) define the new prerequisite. Model training and inference are hard-disabled in `RELEASE_CAPABILITIES`; there is no model registry entry that can enable them. Automated fault-injection tests exercise consent, account isolation, timestamp/provenance, model version, schema, deletion and evaluation-regression failures. Evaluation-report preflight validates metadata and metric thresholds only; it cannot prove dataset authorization, adequacy or calibration. Nondeterministic LLM explanations are not supported.

Before M2 enables training, implement observable consent/coverage intervals, matured targets, dataset provenance and deletion lineage. Before any learned prediction reaches Today, register a reviewed artifact and feature pipeline with held-out metrics/calibration, pass the decision audit path, and verify UI/account/device behavior. Passing unit tests alone is not a security, compliance or full-auditability guarantee.
