# M2 offline evaluation — ML-002

There is **no trained personalized model for real users**. `predictTaskStart` and `predictConditionalCompletion` return separate, audited unavailable probabilities (`null`). The runnable offline trainer accepts only explicitly synthetic datasets; it is not imported into Today and cannot activate production inference.

## Fixed prediction targets, labels and coverage

| Target | Anchor | Positive within window |
| --- | --- | --- |
| Start | Explicit new task / reopened execution cycle | Explicit `task_started` within 24 hours |
| Conditional completion | Explicit `task_started` | Explicit `task_completed` within seven days of that start |

Completion alone never implies a start. All labels wait until the complete horizon matures, including positives. Observed positive endpoints can establish a positive label without proving continuous observation; this introduces selection bias and is not a representative training cohort. Missing start anchors never enter the conditional denominator. Reopening within the horizon censors the older cycle. Missing cycle identity, duplicate anchors, delayed anchor/outcome ingestion over one minute, immature windows and unknown coverage are explicit censor reasons, not zeros.

Real app actions have `action_only` observation scope. The app does **not** certify that a user was continuously observed, or that all actions on other devices were recorded. No real negative labels are produced from inactivity or absent completion. Complete-window negative labels exist only in synthetic datasets with explicit, gap-free `all_task_actions` coverage certificates. Real exports reject those synthetic certificates. A production coverage/ascertainment protocol remains a prerequisite to real-data training, not an implemented security guarantee.

## Features and temporal boundaries

Ten numeric inputs: log estimated minutes and missing flag, sine/cosine local hour and missing flag, ordinal complexity and missing flag, logs of prior starts/completions/blockages on other tasks. Inputs come only from anchor context and other-task events whose occurrence **and ingestion** precede the anchor. Current UI supplies hour/offset; it does not guess estimates or complexity from titles. Missing inputs have explicit flags, not invented observations. Actual duration, task text, energy and future/target outcomes are excluded.

Versioned dataset schema rejects cross-account, duplicate event IDs, mixed synthetic/real evidence, future ingestion and impossible coverage. Datasets are capped at 5000 events/certificates. Features and labels use distinct functions. Raw snapshots are never converted into imagined history.

## Reproducible offline protocol

1. Fixed-seed synthetic event generator (seed 17, 360 tasks, deliberate missing coverage).
2. Mature cohort independently for each target.
3. Chronological 60% train / 20% calibration / 20% held-out test. Purge earlier rows whose full label evidence was unavailable at the next partition cutoff. Remove task overlap across partitions. Never randomly shuffle time.
4. Fit standardization only on train. Fit deterministic full-batch L2 logistic regression: 600 iterations, learning rate .08, L2 .02, zero initialization.
5. Fit sigmoid calibration on the separate calibration set (400 iterations). No tuning or refit uses test labels/features. Empty/small/single-class partitions are rejected (engineering minimums, not evidence of statistical sufficiency).
6. Test Log Loss, binary Brier score, tie-aware ROC-AUC (null for single class), ten-bin calibration table/ECE. Compare against train-only Laplace-smoothed prevalence and uncalibrated scores. A lower Brier score alone does not prove calibration; consult the calibration table. See [scikit-learn metric definitions](https://scikit-learn.org/stable/modules/model_evaluation.html).
7. Bind artifacts to feature/label/trainer versions, configuration, source digest, event IDs, user, consent revision and data epoch. Deletion, retention, changed consent, or source changes invalidate offline lineage. This is conservative invalidation, **not machine unlearning**, independent signed attestation or tamper-proof storage.

`productionEligible` is always false. Synthetic reports say `unvalidated_for_real_users` even if they beat baselines. ECE thresholds and passing tests cannot turn on a model. The existing real-model audit gate rejects model candidates, unknown/outdated versions, forged confidence, inadequate or regressed calibration/evaluation metadata.

## Run

```sh
npm test
npx tsc --noEmit
npm run demo:prediction
```

The existing TypeScript compiler emits ignored `work/behavior-build`; no ML library or network is needed. `demo:prediction` prints the report and writes `outputs/ml002-synthetic-evaluation.json` (ignored). No real vault, passphrase, task API, LLM or analytics service is accessed. Model artifacts stay in memory; the generated report contains synthetic aggregates only. Repeating a run with identical input produces identical coefficients, calibration and metrics. Source deletion/epoch changes are explicitly demonstrated to reject lineage.

Actual results and browser/manual limits are in [ML-002 verification](ml002-verification.md). M3 intervention learning and M4 decomposition are outside this implementation.
