# AETIVA Behavioral Intelligence — ML-002

Status: real explicit task actions, encrypted local collection, mandatory audit, contextual rule explanations and **synthetic-only offline M2 infrastructure** implemented. Production learned inference, real-data training and external transfer remain disabled. M3/M4 are not implemented. AETIVA operates independently of Laurentina.

## Components

| Layer | Files / responsibility |
| --- | --- |
| Tasks | `lib/life.ts`, `app/page.tsx`: explicit ready/running/blocked state, completion, reopen cycles and revisions; normal server persistence works without ML |
| Account binding | State/timer APIs require the loaded account namespace as well as optimistic revision; `behavior/account.ts` derives it from trusted server identity |
| App session | `components/behavior-provider.tsx`, `behavior/browser-session.ts`: app-wide unlocked session; bounded authenticated checks; background/idle/cross-tab lock; no persistent passphrase |
| Behavior | `schema.ts`, `lifecycle.ts`, `store.ts`: minimized events, stable action IDs, atomic batch, consent/data-generation lease, retention and deletion |
| Encryption | `vault.ts`, `storage.ts`: AES-256-GCM, PBKDF2-SHA-256 600k iterations, fresh salt/IV, account-bound AAD, exclusive Web Locks |
| Audit | `decision-schema.ts`, `audit.ts`: independently rebuild eligible provenance, feature values, policy output and explanation; fail closed |
| Transparency | `task-guidance.tsx`, `behavior-privacy.tsx`: task-adjacent explanation, override/reject/correction, expandable audit and privacy controls |
| M2 inputs/labels | `prediction/data.ts`: explicit windows, event/ingestion cutoffs, execution cycles, mature outcomes, censoring, bounded synthetic coverage |
| M2 production contract | `prediction/interface.ts`: separate start / conditional completion; validated nonnumeric fallback only |
| M2 offline | `prediction/offline.ts`, `metrics.ts`, `synthetic.ts`: deterministic logistic regression, calibration, purged temporal partitions, metrics, source lineage; synthetic only |

No dependency, migration, service, analytics/LLM transport, or Laurentina repository change was introduced. Cloud task records and local behavioral records are different stores. The only behavioral network call is same-origin identity verification, without an event payload. Task status remains part of ordinary cloud task sync, as before.

## Execution and privacy

An explicit user action commits to the existing task API first. Its account must match the page's loaded account. A ticket captured from the existing unlocked, consenting session binds the eventual local write to that session, account, consent revision and data epoch. The store checks the ticket again atomically. A failed/ambiguous save, lock, account change, revocation or storage error creates missing observation. No background queue replays old actions after consent. Retries with the same event ID are idempotent. Existing snapshots, Focus timers and inactivity never create inferred start/failure/duration events.

Task save and vault write are not a distributed transaction: a successful task save survives a subsequent vault failure. Clear event gaps are preferred over fabricated evidence. New recurring tasks and reopened cycles are separate identities. `step_blocked`/`step_resumed` use one stable `execution` step for the whole-task action; no decomposition is implied.

Consent defaults OFF separately for collection, personalization, rule prompts, recovery recommendation history, training and transfer. The last two cannot be enabled in this release. Recovery history requires its own consent plus personalization; it records only validated metadata in the same encrypted vault, with 50 shared decision records / at most 7 days. See [the trace contract](decision-traces.md). Session navigation within AETIVA preserves the key; background/pagehide, five minutes idle, cross-tab writes, account mismatch or vault error locks it. The key is memory-only; reference clearing is not guaranteed zeroization. Forgetting the passphrase requires deletion; no recovery/escrow exists.

Events and traces share the encrypted account partition. Retention is lazy on unlock/access (default 90 days, max 365; default 2000 events, max 5000). Traces retain at most 50 decisions/seven days. Event deletion increments data epoch and clears derived traces; consent changes increment consent revision. Full erase resets consent. No real model or feature cache exists. Offline synthetic artifacts carry dataset digest, event IDs, account and both generations; changed source data invalidates reuse. External exports/OS backups cannot be recalled. Locked task deletion cannot decrypt behavior; the separate history deletion control remains available.

## Replaceable interfaces

```ts
store.recordAction(events, {userId, consentRevision, dataEpoch})
store.decideForTask({taskId, cycleId}) // Existing fixed rule, through mandatory gate
store.overrideDecision(id, {action:'none', correction, timestamp})
store.read() // Prunes and re-audits
store.revoke(); store.deleteTask(id); store.deleteAll()

predictTaskStart({userId, snapshot, asOf})
predictConditionalCompletion({userId, snapshot, asOf})
// Both: target, probability:null, source:'rule', reliability:'unavailable', modelVersion:null, trace

buildOutcomeRows(dataset, 'start' | 'conditional_completion')
trainSynthetic(dataset, target) // Rejects real-data datasets
validateOfflineLineage(artifact, currentDataset)
```

Contextual `blocked-task-v2` uses current-cycle task blockage count in the preceding seven days. Two or more offer a smaller next step; otherwise no adjustment. The UI requests a fresh audited decision and re-reads/revalidates before showing it. Audit details need never be opened for enforcement. The previous Settings-wide `blocked-step-v1` remains supported; `safe-none-v1` and `outcome-unavailable-v1` expose no learned probabilities. All explanatory text is deterministic mechanism output. No LLM is asked to explain a decision retrospectively.

Laurentina can later supply an optional routing/identity adapter, but canonical event IDs must remain in AETIVA, transfers need purpose/destination consent and no duplicate behavioral store should be created. Today imports no offline trainer. Future model admission requires a reviewed real-data coverage protocol, deletion/retraining handling, immutable artifact binding and independently reviewed held-out calibration. See [evaluation](model-evaluation.md), [threat model](privacy-threat-model.md) and [verification](ml002-verification.md).
