# ML-005B — execution choice learning

## What runs

Task Core and the app continue to use execution-next-v1. The new pipeline runs in-process with synthetic inputs in an isolated experiment. Run `node scripts/run-behavior.mjs execution-evaluation` to compile, train and print the full per-account report, including calibration bins, source fingerprints, policy matches and held-out error. It takes no personal file, Vault or network input. No artifact is installed into the app.

| Component | Actual contract |
|---|---|
| lib/behavior/schema.ts | The persisted event v1 envelope accepts pause and resume. The stricter prospective validator requires scoped actions and a UUID for a completed step. |
| lib/behavior/lifecycle.ts and components/behavior-provider.tsx | Only an acknowledged task write in the same live account can project events. The action ID derives from account, committed revision and task. A stuck pause can emit both task_paused and step_blocked. A plain pause and an uncertain response are never failure evidence. |
| lib/behavior/store.ts | Vault lock, collection consent, account, consent revision, data epoch, bounded retention and deduplication still gate real events. Real training and external transfer remain disabled. |
| lib/behavior/decision-schema.ts | Existing Vault decisions and bounded recovery history keep their original schema. Its production intervention trace cannot attest to a seven-choice experiment. |
| lib/learning/pipeline.ts | Existing task-outcome training, real-data readiness checks and shadow artifact validation remain available independently. |
| lib/learning/execution-dataset.ts | A separate versioned synthetic decision record replays the fixture assignment. Exposures must join to the correct decision, account, task, cycle, step, revision, policy, action and event time. Missing or conflicting references cannot train a model. |
| lib/learning/execution-policy.ts | RulesPolicy, FallbackPolicy and PersonalizedPolicy share a read-only choice interface. The schema admits an action and evidence with a fallback. It has no task writer, network, rewards or timer handle. |
| lib/prediction/offline.ts and metrics.ts | Shared standardized regularized logistic regression, separate logistic calibration and the existing probability scoring functions. |

## Data, features and labels

One example is an actual intervention exposure, with stable decision/exposure IDs and a per-account consent/data epoch. Optional acceptance/dismissal is joined separately. Features are the counts of previously recorded pauses, resumes and completed steps in the same task cycle over seven days, capped at three and divided by three. Each contributing event must be ingested before the decision, within the revision bound. No duration, clock, task prose, recovery notes, voice or chat enters the feature vector. The model uses action indicators and their interaction with these three features. A step completion requires a stable UUID. A raw historical event lacking scope is counted as excluded.

| Decision | Allowed strategies | First observed endpoint after exposure |
|---|---|---|
| Start | micro-start / normal | task_started within 30 minutes |
| Granularity | micro / balanced / coarse | the specified step_completed within 24 hours |
| Recovery | direct resume / smaller step | task_resumed within 2 hours |

The earliest eligible endpoint in the same task/cycle, at a later execution revision, defines the attempt outcome. An explicit task_abandoned or matched step_blocked before success is an observed unsuccessful attempt. A dismissal is a response, not an unsuccessful attempt. Silence in a mature window is missing; an open window with no endpoint, competing exposure, reopening or contradictory endpoints is censored. Account deletion and voluntary cancellation do not supply a failure label. Late ingestion delays eligibility. A positive observation can be visible while the full window is still immature for training.

The outer source, each per-account trace, retention cutoff, stable receipts and event/recording times are checked before use. Identical duplicate receipts collapse; contradictory identity/operation reuse rejects the source. All source, training and calibration prefixes have separate SHA-256 digests over sorted validated evidence. Synthetic source kind and event source must agree. This fixture envelope cannot authenticate the origin of an arbitrary file. There is deliberately no real-file or Vault loader.

## Training and recommendation boundaries

Each account and decision area is fitted separately. Decision time partitions the exposures 60/20/20. The trainer rebuilds the evidence as known at each cutoff, purges immature labels and excludes tasks shared across partitions. Fitting requires at least 40 training records, 20 calibration records and 20 evaluation records, with at least five of each outcome in each partition, and ten training exposures per candidate action. Fixed min-support and reliability gates may abstain. The seeded data generator intentionally introduces an action/context relationship. Learning it only demonstrates engineering behavior.

The synthetic gate compares calibrated Brier and log loss against the smoothed training prevalence and rejects an increase in calibration error greater than 0.02 versus raw scores. The report additionally includes action-specific empirical rates. The actual execution-next-v1 pointer is generated with Task Core in the fixture. Its projection onto the choice sets is normal start / balanced / direct resume. Neither it nor a fixed-action policy predicts probabilities; their comparison reports matches to logged actions and observed successes on that subset. Those matches cannot estimate causal benefit or user preference. Handwritten recovery takes priority and terminal or review-only tasks get no learned action.

Only separately enabled collection and training allow fitting the synthetic fixture. Inference additionally requires personalization and the same unexpired source, account, consent revision and data epoch. Deletion, retention changes, explicit erasure, consent revocation or a changed fingerprint prevents artifact reuse. Candidate age is bounded to seven days or earlier source expiry. Runtime errors, unavailable evidence or timeout return the deterministic fallback. Offline work executes in JavaScript; its timeout does not preempt synchronous computation. The app has no import path to the trainer or candidate.

Real exposures do not yet contain validated choice-specific assignment, application/override and epoch lineage for these three areas. No production feature collection has been added to obtain them. Future real evaluation requires a separate consent/privacy review, verifiable instrumentation and coverage, representative mature outcomes, independent held-out calibration and a way to invalidate all derived artifacts after deletion. Activation requires a separate decision.

The instrumentation gap described above applies to the ML-005B commit. FINAL-001 now collects a limited set of prospective on-device observations at existing surfaces. Its coverage, attribution windows and ongoing activation limits are documented in [ML-005C](ml005c-behavior.md). The synthetic training pipeline remains separate.
