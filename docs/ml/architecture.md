# AETIVA Behavioral Intelligence Engine — architecture

Status: **Milestone 1 implemented. Milestones 2–5 planned.** No trained model, outcome predictor, intervention policy, LLM integration, or automatic task collection exists yet. AETIVA continues to function independently. The product principle is **Incomplete, but directed.**

## Repository audit

The existing application is React 19 / TypeScript on Vinext, with App Router conventions, Zod validation and Cloudflare D1 via Drizzle. `app/page.tsx` owns the interactive workspace; `components/life-editor.tsx` edits records. `lib/life.ts`, `lib/life-os.ts` and `lib/time.ts` implement tasks, recurrence, linked progress, points, timeline and activity timing. Activity timing is not an explicit task-start history.

`app/api/state/route.ts` persists versioned per-account snapshots with optimistic revision checks. `app/api/timer/route.ts` timestamps activity sessions. `app/chatgpt-auth.ts` obtains a trusted site-scoped identity from the platform; that identity is not currently exposed to the browser. `lib/storage.ts` supplies the existing D1 binding. The UI also stores device-local appearance preferences. Existing tests cover PWA/offline behavior.

There was no structured behavioral event log, training pipeline, feature layer, ML model, or LLM adapter. Existing snapshots cannot establish when a task was first started, blocked, or abandoned. They must not be converted into invented historical events. The new foundation reuses TypeScript, Zod and Node's test runner without additional dependencies, migrations, services or frameworks.

## Implemented boundaries

| Component | Current implementation |
| --- | --- |
| Event validation | `lib/behavior/schema.ts`: strict, versioned event and snapshot schemas |
| Identity adapter | `lib/behavior/identity.ts`: salted pseudonymous ID derivation from an opaque authenticated subject |
| Storage adapter | `lib/behavior/storage.ts`: atomic snapshot transactions using browser localStorage + Web Locks; injectable test adapter |
| Event store | `lib/behavior/store.ts`: opt-in collection, idempotency, retention, deletion, partition checks, graceful errors |
| Shared features | `lib/behavior/features.ts`: deterministic point-in-time observations, independent of model training |
| Public entry | `lib/behavior/index.ts` |

```text
Future authenticated task-flow adapter (M5)
       ↓ explicit consent + allowlisted context
BehavioralEventStore → local atomic account snapshot
       ↓ validated retained events
extractBehavioralFeatures(events, {userId, asOf, taskId})
       ├── TaskOutcomePredictor                 [M2 planned]
       ├── InterventionPolicy                  [M3 planned]
       └── DecompositionSelectionPolicy        [M4 planned]
                     ↑ candidates
          DecompositionCandidateGenerator      [M4 planned]
```

Collection does not call a predictor or train a model. No code in this module sends data over the network. No task UI or server endpoint imports the module yet. Users' task records and their current experience are unchanged by M1.

## Current interfaces

```ts
pseudonymousUserId(authenticatedSubject, installationSalt): Promise<string>
createBrowserBehavioralStore(pseudonymousUserId): BehavioralEventStore

store.configure(preferences): Promise<Result<Preferences>>
store.record(input): Promise<Result<RecordReceipt>>
store.read(): Promise<Result<Snapshot>>
store.deleteTask(taskInstanceId): Promise<Result<number>>
store.deleteAll(): Promise<Result<null>>

extractBehavioralFeatures(events, {
  userId, asOf, taskId?, includeSynthetic?
})
```

`Result` is either `{ok: true, value}` or `{ok: false, code}`. Codes are `invalid_input`, `unavailable`, `corrupt_or_unsupported`, and `conflict`. A successful `record` reports `recorded`, `duplicate`, `disabled`, `expired`, or `outside_retained_window`. Only retained records have an `event` receipt. Callers must inspect results, never assume persistence succeeded. Schema validation/feature extraction and invalid identity construction throw for programming/input errors; store I/O failures return results. Future adapters must catch boundary failures so ordinary tasks remain usable.

`AtomicStorage.transaction(key, update)` provides serialized, atomic read/modify/write for a single partition. Alternative backends must preserve that contract. Injected clocks make retention and test scenarios reproducible. Browser storage requires a secure context with Web Locks and available localStorage. If either is unavailable, the optional subsystem reports unavailable; it does not silently switch to ephemeral storage or a remote service.

## Privacy, isolation and lifecycle

Collection and interventions both default **off**. M1 persists preferences programmatically; user-facing controls and authenticated account wiring are M5. Enabling collection never enables intervention delivery. M1 records supplied intervention observations but never sends notifications or chooses actions.

A future authenticated adapter must acquire the subject from trusted authentication, generate and persist a random installation salt (at least 32 characters), and derive the pseudonymous ID. Do not pass email, names or user-entered account IDs. M1's identity function does not fetch authentication or persist the salt. Do not ship UI tracking before the authenticated adapter and consent controls exist. The raw subject is not stored in events.

Keys are `aetiva.behavior.v1.<pseudonymous-user-id>`. Reads validate ownership of both snapshot and every event. Writes always bind the store's identity. Account A's API calls cannot read or delete B's partition. This is **logical application isolation, not encryption or a security boundary against same-origin scripts, browser-profile access, or XSS**. Shared-browser privacy requires account-switch gating and an explicit local-data removal option in M5. No client partition identifier may authorize future server access.

Retention defaults to 90 days, configurable from 1–365 days, with 2,000 retained events by default (10–5,000 configurable). Enforcement is lazy on store access: closing the browser prevents scheduled deletion, and the next access prunes expired records before returning them. The newest events by occurrence time, ingestion time, then ID survive count limits. `historyTruncated` stays true after retention, capacity or task deletion. A full erase resets consent to off. Disabling collection retains past data until retention/deletion; it is distinct from deleting data.

Browser localStorage persists across reloads but can be cleared or denied by the browser. Snapshots are limited to 2 MB; quota failures return unavailable and leave the prior snapshot intact. Writes use one exclusive Web Lock per account across tabs. Unsupported/corrupt snapshots are not overwritten; explicit deletion can recover. Backups, device synchronization and recovery from browser deletion are not implemented.

## Future replaceable modules

The following contracts are design targets, **not callable exports in M1**:

- `predictTaskOutcome(userId, taskFeatures, context)` → independently optional start and conditional completion probabilities, reliability, version, source (`rule`, `statistical_baseline`, `trained_model`). Cold-start rules must not fabricate calibrated probabilities.
- `chooseIntervention(userId, context, candidateActions)` → action, reason, policy version and fallback status. Start with deterministic rules, then observational outcome statistics; an opt-in bandit remains disabled until offline evaluation and safety gates pass.
- `generateTaskBreakdowns(task, context)` via a provider-neutral generator adapter → micro/balanced/coarse candidates. Include a deterministic mock with explicit provenance and unavailable-provider fallback.
- `selectTaskBreakdown(userId, task, candidates, context)` → chosen candidate, reason and version. Preserve the original goal and revisions; changing steps requires user acceptance.

## Today and Laurentina integration notes

M5 will add explicit opt-in controls and authenticated local identity resolution. Only committed, observable task actions should emit events; render effects, failed saves and retries must not duplicate them. Stable action IDs should survive a save retry. Task instances and steps need stable IDs; current editable subtask arrays are not sufficient for immutable event lineage. Repeated tasks must have distinct occurrence IDs. Undo/reopen semantics need explicit design before supervised labels are generated.

Do not treat a Focus timer as proof of a task start or a deleted task as an abandonment. Do not backfill starts from completion snapshots. Track voluntary energy only when supplied, never infer health or other sensitive attributes. Store privacy controls must be separate from existing cloud task export controls.

Laurentina is a future optional adapter for routing, identity and memory. AETIVA owns the behavioral event IDs and store. Any authorized exchange must retain event IDs/schema versions and provenance, with idempotent import and an explicit identity mapping. Do not mirror the log into a second competing source of truth. No Laurentina code, dependency or repository is changed by this milestone.
