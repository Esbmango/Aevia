# ML-002 schema additions

The encrypted snapshot remains backward compatible at version 1. Existing strict event types remain; `task_reopened` is added for an explicit completion undo. New optional `observation` is strict: `{scope:'action_only', actionId:UUID, cycleId:bounded ID, taskRevision:nonnegative integer}`. Legacy events without it remain inspectable but cannot form a cycle-qualified M2 cohort. No titles, notes, passphrase or inferred sensitive context are collected. `execution` identifies a whole-task blocked/resumed action, not a generated subtask.

Task records (ordinary cloud data) gain `execution:ready|running|blocked`, `executionRevision`, `executionCycle`. Browser receipts are written only after successful account-bound saves, under a current collection lease. Reopening/recurrence resets the execution cycle. Store batches are atomic and idempotent. Collection and training stay independent.

DecisionTrace adds bounded optional `{taskId,cycleId}` scope and `predictionTarget:start|conditional_completion`. Contextual `blocked-task-v2` recomputes only this cycle's seven-day blockage count. `outcome-unavailable-v1` records explicit probability unavailability with no history inputs, no invented confidence, no external transfer. All versions pass the same mandatory audit.

Offline dataset/label/feature schemas are separately versioned in `lib/prediction/data.ts`. Synthetic complete-coverage intervals cannot be attached to a real local export. Real collection is action-only: missing outcomes remain censored. Lineage includes account, data epoch, consent revision, source digest and event IDs; source changes invalidate any offline artifact. See [evaluation protocol](model-evaluation.md).

The following is the retained M1 / Privacy Gate schema reference; ML-002 additions above supersede its future-integration statements.

---

# Behavioral data schema v1

Executable source of truth: `lib/behavior/schema.ts`. Unknown fields are rejected, not silently retained. Demo events are marked `source: synthetic`; production features exclude them by default. Adversarial tests additionally use explicitly labeled synthetic fixtures with live-shaped provenance to exercise the eligibility gate; these are never real user evidence.

## Event envelope

| Field | Rule |
| --- | --- |
| `schemaVersion` | Literal `1`, added by the store |
| `eventId` | UUID supplied by the producer; reuse the same ID for a retry |
| `userId` | `u_` plus 64 lowercase hex characters; added by the store, never accepted in input |
| `timestamp` | UTC ISO timestamp when the action happened; not after ingestion |
| `recordedAt` | UTC ISO ingestion timestamp from the injected/store clock |
| `type` | One of the 13 events below |
| `taskId` | Opaque task **instance** ID; required except for general interventions |
| `stepId` | Opaque immutable step ID; required for step events and always needs a task ID |
| `context` | Strict allowlist below; defaults to `{}` |
| `interventionId` | UUID identifying one offered intervention; required for intervention events |
| `interventionType` | Required for intervention events; allowlist below |
| `policyVersion` | Required for intervention events; otherwise optional when relevant |
| `modelVersion` | Optional; only supply an actual model's version when applicable |
| `breakdownRevision` | Required for step generation and task breakdown modification |
| `parentStepId` | Optional reference to the original/replaced step; retain old records |
| `source` | Required: `user_action`, `system`, or `synthetic` |

Task, step, parent and revision IDs use 1–120 ASCII letters, digits, `_:@.-`. They must not encode user text, names or email addresses. Version strings are bounded to 80 characters. Schema validation checks event shape and references' presence, not referential existence: referenced events may already have expired or been deleted. M5 must enforce task state transitions and task ownership at the producer boundary.

| Event | Meaning |
| --- | --- |
| `task_created` | A task instance was committed |
| `task_started` | Explicit observed start, not an editor opening |
| `task_completed` | Explicit completion |
| `task_abandoned` | Explicit abandonment, not inactivity or missing data |
| `step_generated` | A generated step with revision/step IDs |
| `step_started` | Observed step start |
| `step_completed` | Observed step completion |
| `step_blocked` | Explicit blocked state |
| `step_resumed` | Observed recovery/resumption |
| `intervention_shown` | An actual intervention was presented |
| `intervention_accepted` | User accepted; this does not imply task success |
| `intervention_dismissed` | User dismissed |
| `task_breakdown_modified` | A committed breakdown revision; history remains intact |

Intervention types: `gentle_encouragement`, `direct_action`, `smaller_step`, `short_session`, `break`, `replanning`, `neutral_reminder`, `none`. A small explicit-request blocked-step rule now exercises the privacy gate; full M3 policy learning/delivery is not implemented. Avoid emitting a `shown` event for a `none` decision that never presented anything. Decision evidence follows the separate bounded `DecisionTrace` schema; it does not create synthetic behavior events.

## Context allowlist

| Field | Meaning / bounds |
| --- | --- |
| `category` | `work`, `study`, `household`, `creative`, `personal`, `other` |
| `estimatedMinutes` | Positive, at most 10,080 minutes |
| `actualMinutes` | Observed duration, 0–525,600 minutes; only on task completion/abandonment or step completion/blockage |
| `complexity` | Explicit `low`, `medium`, `high` |
| `localHour` | 0–23 at the time of the event |
| `utcOffsetMinutes` | -840–840; local time minus UTC, supplied rather than inferred from location |
| `deadlineMinutes` | Signed remaining minutes at event time; -525,600–525,600 |
| `energy` | Optional, voluntary `low`, `medium`, `high` |
| `energySource` | Must be `voluntary` and present iff energy is supplied |
| `granularity` | `micro`, `balanced`, `coarse` |

Never store task titles, notes, raw prompts, email, health inference, location or free-text state. Missing data remains missing. Actual time must be measured/observed, not substituted with estimated time. Interruption counts and prior completion history are derived from earlier events; producers cannot assert fabricated historical totals in context.

Example (entirely synthetic):

```json
{
  "schemaVersion": 1,
  "eventId": "00000000-0000-4000-8000-000000000001",
  "userId": "u_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  "type": "step_blocked",
  "taskId": "synthetic-task-1",
  "stepId": "synthetic-step-1",
  "timestamp": "2026-10-28T11:59:00.000Z",
  "recordedAt": "2026-10-28T12:00:00.000Z",
  "context": {"complexity": "high", "granularity": "balanced"},
  "source": "synthetic"
}
```

## Storage, retries and deletion

Snapshot v1 contains `userId`, `createdAt`, `preferences`, `historyTruncated`, `events`, `decisions`, `dataEpoch` and `consentRevision`. The additive privacy fields default to empty/zero for compatible injected M1 snapshots. Preferences independently declare `collectionEnabled`, `personalizationEnabled`, `interventionsEnabled`, `trainingEnabled` and `externalTransferEnabled` (all default false), `retentionDays` (90) and `maxEvents` (2,000). Training/transfer cannot be enabled in this release. Production browser storage wraps this snapshot in an authenticated encrypted vault envelope; old plaintext is never silently migrated. The store binds the envelope's identity and ingestion time. A duplicate ID with identical normalized input is idempotent; the same ID with different content produces `conflict`. Deduplication lasts only as long as retained events. Do not replay erased history or maintain a hidden analytics backup.

Retention prunes by occurrence time, not ingestion time. Events older than retention are refused as `expired`. A late backfill outside an already full count-limited window reports `outside_retained_window`. Reads and mutations prune data before exposing it. Deletion of a task removes its task, step and attached intervention events. `deleteAll` removes the entire account partition and consent. Unattached general interventions require full deletion or natural retention. There is no external analytics export or automatic synchronization.

## Shared features v1

`extractBehavioralFeatures` accepts validated events, a user ID, an `asOf` cutoff and optional task ID. Both `timestamp <= asOf` and `recordedAt <= asOf` are required: a later-imported past event was not available at an earlier decision. It filters other users, deduplicates event IDs and excludes synthetic data unless explicitly included for tests/demo.

Outputs are observed counts: unique created/started task instances, unique completed instances **with an observed prior or same-time start**, started instances without observed completion, explicit abandonment events, per-task blocked/abandoned event count, and separately shown/accepted/dismissed intervention counts. Granularity aggregates are step event counts, not success rates or causal comparisons. `durationObservations` contains observed historical task completion durations, excluding the queried task. `taskContext` merges available context at the cutoff and deliberately excludes actual duration.

`evidence` distinguishes only `no_history` from `observed_history`; it does not assert statistical sufficiency or model confidence. No history produces zeros/empty fields, never probabilities. Missing or retained-away starts/completions remain unknown. Callers must carry the snapshot's `historyTruncated` flag into later analyses. Duplicate task events with different IDs are not automatically collapsed into one action; producers must supply stable IDs. Learning labels, observation windows, recovery-state reconstruction and undo semantics are explicitly deferred to later milestones.


## Decision evidence and derived-data deletion

See [DecisionTrace](decision-traces.md) for the strict machine-readable record. Decisions remain in the same encrypted account snapshot, capped at 50 and seven days (or shorter event retention). Consent changes invalidate all traces. Removing any events increments `dataEpoch` and clears derived traces; full deletion removes the entire encrypted snapshot and resets consent. Features are computed in memory and not independently cached. No trained artifacts exist. Future training datasets/caches/models must declare deletion lineage and cannot bypass these gates.

## P1 execution observations for future ML-005

The production event envelope remains at version 1. The prospective `executionObservationSchema` in `lib/behavior/schema.ts` narrows the existing taxonomy for execution-loop consumers. Each observation carries an event UUID, pseudonymous account, task ID, UTC event/recording timestamps, source, action ID, execution cycle, task revision and allowlisted context. A rule-driven intervention also requires its decision UUID; downstream evaluation must resolve it to audited evidence. A reference passing schema validation alone does not prove a decision valid.

| Event | Eligible evidence |
|---|---|
| `task_started`, `task_paused`, `task_resumed`, `task_completed` | Explicit transitions acknowledged by the task writer. An ordinary pause produces no step-blocked or failure label. |
| `step_completed` | One known step UUID transitioned from unfinished to finished. Bulk imports, regeneration and inactivity do not establish a completion. |
| `intervention_shown`, `intervention_accepted`, `intervention_dismissed` | One actual presentation or explicit choice, with the same decision reference, policy version and intervention type. This is a contract for future instrumentation. Mere display of a suggested next step does not establish acceptance. |

A validated plan amendment can attach its DecisionTrace UUID to `task_breakdown_modified`. Direct user actions have no decision reference unless a decision actually produced them. The operational checkpoint stays in ordinary task sync. Titles, notes, handwritten next actions and raw checkpoints never enter execution observations. Clock intervals are not copied into actual-work features.

The browser emits lifecycle observations after a successful save while the same account and vault consent lease remain current. A stable action UUID derives from account, committed account revision and task ID; event type further scopes the event ID. A repeated identical receipt is deduplicated. A lost acknowledgement, locked Vault, revoked consent or failed write may leave an observation gap. The system does not backfill outcomes from later task state. Historical events remain readable but a missing stable step or trace reference makes an event ineligible for the new contract. No real training or external transfer is activated.

The synthetic execution-choice experiment joins this existing event envelope to separate, validated decision/exposure records. Its features, action-specific outcome windows, missing and censored labels, consent constraints and source digests are defined in [ML-005B execution learning](ml005b-execution-learning.md).

## FINAL-001 prospective additions

New acknowledged step-start observations, optional lineage, visible offer and response fields, per-device eligibility and the bounded handwritten history extension are specified in [the ML-005C contract](ml005c-behavior.md). Persisted v1 records without the evidence remain readable by the candidate and are excluded from prospective counts.
