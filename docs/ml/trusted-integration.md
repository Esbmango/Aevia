# ML-002 audit and implementation ledger

Baseline: `c003d06b7425b8cf192d3b74953161546794dfe5`. No Laurentina changes. No new runtime dependencies.

## Baseline and gaps

M1 already supplies allowlisted versioned events, atomic account partitions, consent OFF by default, retention/deletion, feature extraction and tests. Privacy Gate supplies AES-GCM/PBKDF2 vaults, account revalidation, rule trace recomputation, no-transfer/no-training release gates and Settings controls. It does not connect task actions, retain an unlocked session across sections, provide contextual explanations, or generate mature labels/train offline models.

Highest-risk integration issues: recording a failed save, recording under a newly signed-in account, delayed writes after consent revocation, falsely treating background/locked time as observation, stale recommendations after lock/deletion, and reporting synthetic metrics as model readiness.

Threat model remains in `privacy-threat-model.md`: same-origin malicious scripts and extensions in an unlocked browser are outside encryption's protection. Account IDs are pseudonymous partitions, not anonymity. Checksums and local traces are consistency evidence, not independently authenticated evidence against a compromised browser. Cloud task management remains separate from local-only behavioral history.

## Commit 1 — real behavior

Files: `app/page.tsx`, `app/api/state/route.ts`, `app/api/timer/route.ts`, `lib/life.ts`, `lib/behavior/{account,browser-session,schema,store,lifecycle}.ts`, `components/{behavior-provider,behavior-privacy}.tsx`, lifecycle/foundation tests and this document.

Explicit Start / Block / Resume state persists in ordinary tasks. Completion/undo retain points behavior. Each saved new task, start, completion, blockage, recovery or reopening produces a minimized event only when an unlocked session's collection lease is still valid. No title, notes, guessed duration, category inference or inactivity failure. Existing tasks are never backfilled. Reopened and recurring tasks start distinct execution cycles. A single `execution` step identifies the whole-task blockage/recovery action; this is not task decomposition.

The task server rejects stale-account writes even if revisions happen to match. Events use the successful task response's account; the vault rechecks identity before and after access. Batch writes are atomic and idempotent by action/event ID. Revocation/consent revisions and data epochs invalidate pending leases. A failed response, offline operation, locked vault, or unavailable storage creates a gap, not a fabricated event. Cloud task save and local vault write are intentionally not a distributed transaction: if a task saves but the vault fails, the task remains saved and behavioral observation is absent.

An app-level session survives navigation, but background/pagehide, five minutes idle, account mismatch, storage failure and cross-tab partition changes lock it. No passphrase recovery is available. Core task save is independent of tracking; identity checks have bounded timeouts. Export is explicit plaintext with a warning. Deletion of the vault removes preferences, events and traces; no persistent features/models exist. Deleting a task while unlocked also purges its behavior; deleting a task while locked cannot decrypt its history—use the separate history deletion control. Exported copies, OS backups and other devices cannot be remotely erased.

Observation provenance is `action_only`: a committed click was observed, not a continuous session. No browser heartbeat, idle inference or across-device completeness is claimed. M2 must censor negative labels without adequate coverage. Collection is independent of training; all model/training/egress release flags remain false.

## Planned sequence at the first checkpoint

Commit 2: task-scoped validated recommendation and adjacent plain-language/audit explanation, override/reject and privacy shortcut. Commit 3: separate start/conditional-completion contracts, conservative labels, temporal splits, deterministic offline logistic regression and held-out evaluation using explicitly synthetic scenarios. Production learned inference stays disabled.

## Commit 2 — contextual transparency

`components/task-guidance.tsx` places a user-requested recommendation beside each unfinished task in Today / To-Do. It reuses the existing rule, scoped to that task's current execution cycle (`blocked-task-v2`); this does not introduce M3 policy learning or M4 decomposition. `DecisionTransparency` renders the validated trace's explanation, actual count, no-transfer status, rule/reliability limitation, override/reject/correction and privacy link. An expandable JSON view preserves audit detail without being required for validation.

`decision-schema.ts`, `audit.ts`, `store.ts` add a bounded scope and an audited task-rule entry point. The gate recomputes eligible inputs, time window, consent, account, version, lineage, output and explanation. A second store read validates before presentation. Lock/consent/deletion changes remove visible traces; task revision changes remount the component. User corrections only annotate the trace, never lower points or create failure labels. Learned candidates remain rejected regardless of caller-supplied evaluation/confidence.

Verification at this checkpoint: `npm test` **62/62** (4 PWA + 58 behavioral); `npx tsc --noEmit` passed. Local in-app browser: synthetic task creation, start, block, reload recovery, resume passed while the behavioral vault stayed locked. Unlocked browser consent and recommendation workflow is pending user passphrase entry; cryptographic/trace behavior is covered by automated tests, not yet claimed as browser verified.


## Commit 3 — offline M2 infrastructure

`lib/prediction/{data,interface,metrics,offline,synthetic}.ts` supplies strict dataset/coverage contracts, separate start and conditional-completion targets, point-in-time features, mature labels/censoring, temporal purging and deterministic logistic regression with a separate calibration partition. The production interfaces always return a validated unavailable fallback with a null probability. The offline trainer rejects real exports. All synthetic artifacts are explicitly ineligible for production.

`tests/prediction/pipeline.test.ts`, `scripts/prediction-demo.mjs`, the shared test runner and package command cover reproducibility, metrics, held-out isolation, coverage gaps, tiny/single-class datasets and deletion lineage. Behavior audit/schema changes add the known, no-action outcome fallback and reject any learned candidate. Documentation and README distinguish implemented safeguards from future activation prerequisites.

Browser verification also exposed a pre-existing SSR date mismatch when the server was on October 29 and the client was still on October 28. The page heading now waits for client load before showing local time; full reload was verified without that hydration error. No layout changes were introduced.

Final automated checkpoint: **76/76 tests passed** (4 PWA + 72 behavioral/prediction), TypeScript passed, synthetic demonstration reproduced both target artifacts and rejected changed deletion lineage. See [verification details and remaining browser checks](ml002-verification.md). Production learned inference, real-data training and external behavioral transfer remain disabled.
