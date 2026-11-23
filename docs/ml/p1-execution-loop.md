# P1 execution loop — local candidate

Based on Personal Beta commit `7fb6170`. This branch changes the write contract. It requires release and recovery review before deployment.

## Audit of the starting point

| Capability | Evidence at the base commit | Gap addressed here |
|---|---|---|
| Task management and synchronization | `lib/life.ts`, `lib/task-state-api.ts`, `lib/task-session.ts`, `staging/handler.ts`. Authenticated account, UI epoch, database revision, staging recovery generation and atomic CAS exist. | Task execution used ready/running/blocked and a separate completion flag. There was no durable cancellation or execution session. |
| Execution and decomposition | `lib/adaptive-execution.ts`, `lib/task-decomposition.ts`. Explicit starts, approved local plans, scoped refinement and snapshot-bound undo worked. | A step was identified by position inside a snapshot. Two identically titled steps could not be distinguished across an independent reload by name. |
| Restart | `lib/task-recovery.ts` and `lib/recovery-policy.ts` implement handwritten Return Capsules. `lib/restart-navigation.ts` contains a scoped, expiring local navigation hint. | A saved note and an unstarted local selection do not establish the active step on a second device. |
| Behavioral data and learning | `lib/behavior/store.ts` applies account, consent, retention and Vault gates. `lib/learning/pipeline.ts` contains offline learning code. Earlier ML-004.5 quality work investigated generation and restart. | The baseline had no per-step committed completion observation from Flow. Real personalized benefit, coverage and calibration remain unverified. |

## Task Core contract

The in-process commands in `lib/execution-loop.ts` operate on the authenticated task snapshot. They return a proposed item. The app publishes the new state after the existing account-scoped CAS succeeds. No additional public endpoints or assistant scopes are introduced.

| Operation | Behavior |
|---|---|
| `startTask(task, stepId?, now?)` | Open an execution interval, or select another unfinished ID within the open one. Repeating the same start has no effect. |
| `pauseTask(task, now?, reason?)` | Close the current interval, keep the selected step, and distinguish a voluntary pause from explicit blockage. |
| `resumeTask(task, stepId?, now?)` | Start a fresh interval, using the saved selection by default. |
| `completeStep(task, stepId, now?)` | Require the actively selected unfinished ID. Complete that step and clear the selection. The next suggestion needs a new start. |
| `completeTask(task, date, now?)` | Explicitly finish the parent and close its interval. The existing `completeTodo` and reward flow handles recurring occurrences and credit. |
| `getRecoveryCheckpoint(task)` | Return task ID, status, current step ID, completed step IDs, active session ID, accumulated milliseconds, last activity, suggested action and rule provenance. |
| `cancelTask` / `setStepDone` | Cancellation closes execution and retains completed steps. Manual checklist edits preserve step identity without inferring a start. |

Five public states are derived deterministically from the existing task. Ready maps to `not_started`, running to `in_progress`, blocked to `paused`, done to `completed` and an explicit cancellation to `cancelled`. Legacy running tasks without an observed position require an explicit choice. A focus timer is a separate activity.

The ordinary synchronized task carries `executionClock`. Completed IDs are derived from the saved steps; suggestion text is derived on read. The `execution-next-v1` rule uses a revision-current handwritten next action first, then the current step, then the first unfinished step. It suggests reviewing completion after all steps are checked. An undivided task falls back to the goal. Terminal tasks have no recommendation. No historical preference, probability or model call is involved.

`accumulatedDuration` is the sum of elapsed intervals accounted for at explicit execution boundaries. An open interval can span browser closure; this metric cannot establish focused work. Paused time is excluded, negative deltas are clamped, and a legacy interval without a known start earns zero elapsed time. Backup restoration pauses a historical open session at its last recorded boundary and preserves the cursor.

## Storage, upgrade and recovery

- New live steps receive random UUIDs. An untouched legacy step receives a deterministic ID derived from the authenticated account, task ID and original ordinal. GET projects these IDs without writing. The next successful state write materializes them. After that, renaming and reordering carry the ID. Archived mission snapshots retain their historical shape.
- Regeneration requires a validated rule trace and explicit approval. Completed steps and the active selection keep their identities. Local refinement replaces only the explicitly approved target. Undo requires the exact applied snapshot, account and revision. Duplicated IDs, dangling active cursors and contradictory clocks fail validation.
- The candidate keeps D1 tables, Vault encryption and top-level model version 2. It requires `taskWriteVersion=2` and `aetiva-staging-2` for the staging browser handshake. The server rejects protocol-1 writes, stale generation, conflicting account revision, stripping an established clock, and stale clock/step changes under an unchanged task revision. Integrations use the existing restricted server-side writer.
- Existing v15 backup envelopes remain readable. Unchanged legacy file imports preserve their historical receipt fingerprint. Rich snapshots are marked `p1-taskWriteVersion-2`. Existing integrity checks, explicit import preview, CAS and generation rotation apply. Backup/restore previews check space for operational IDs. Near-limit accounts may require review before they can save an enriched state.
- An old server can strip fields when an old client writes. Rolling back the Worker alone after the first enriched write is unsafe. Fence every old writer first. A forward-compatible repair or a separately rehearsed, approved data restore is needed. Never downgrade in place as an incident shortcut.

## Verification and remaining gates

All verification used synthetic tasks and local storage or disposable SQLite. The browser smoke used the actual Today/Flow components in Mac Chrome with the repository's simulated identity and transport. Selecting and starting step 3, reloading and finishing it advanced progress from 1/3 to 2/3. Step 2 became a suggestion and the parent stayed open.

Run `npm test`, `npm run test:release`, `node scripts/run-staging-tests.mjs`, `node scripts/run-recovery-poc.mjs test`, `npx --no-install tsc --noEmit`, `npm run build`, `node scripts/build-staging-app.mjs` and `git diff --check`. The historical Sprint 01 source-freeze assertion compares protected files byte-for-byte with v15. It remains present and fails on the new writer contract. The release preflight remains mandatory.

Before rollout, verify the enriched state size and execution cost with disposable staging data, rehearse a restore and forward repair, and exercise existing and upgraded clients with actual authenticated accounts and two physical devices. Test mixed-version Vault readers on disposable copies. Real client clock skew, offline conflicts and collecting enough consented observations for future ML are separate acceptance questions. No production data was examined for this work.

Recorded local results on this branch:

| Check | Result |
|---|---|
| PWA | 4 passed |
| Behavior, prediction, intelligence and learning | 248 passed, 1 failed (Sprint 01 v15 source freeze, first changed file `app/api/timer/route.ts`) |
| Staging handler, SQLite repository and integrations | 130 passed, 1 optional external MCP SDK test skipped |
| Recovery drills | 23 passed |
| Cross-version / release tests, run separately because npm stopped at the freeze | 12 passed |
| TypeScript, application build, staging application build and diff whitespace | Passed |

## File inventory


Task Core, privacy and staging

- `app/api/timer/route.ts`
- `app/page.tsx`
- `components/adaptive-execution.tsx`
- `components/behavior-provider.tsx`
- `components/life-editor.tsx`
- `lib/adaptive-execution.ts`
- `lib/behavior/decision-schema.ts`
- `lib/behavior/lifecycle.ts`
- `lib/behavior/schema.ts`
- `lib/execution-loop.ts`
- `lib/life.ts`
- `lib/migration/package.ts`
- `lib/recovery-poc/backup.ts`
- `lib/recovery-poc/service.ts`
- `lib/staging-connection.ts`
- `lib/task-decomposition.ts`
- `lib/task-editor.ts`
- `lib/task-session.ts`
- `lib/task-state-api.ts`
- `staging/config.ts`
- `staging/handler.ts`

Synthetic tests and compatibility fixtures

- `tests/behavior/adaptive-execution.test.ts`
- `tests/behavior/decomposition-context.test.ts`
- `tests/behavior/decomposition.test.ts`
- `tests/behavior/execution-loop.test.ts`
- `tests/behavior/lifecycle.test.ts`
- `tests/behavior/quick-task.test.ts`
- `tests/behavior/recovery-integrity.test.ts`
- `tests/behavior/recovery.test.ts`
- `tests/behavior/sprint02-flow.test.ts`
- `tests/behavior/staging-connection.test.ts`
- `tests/browser/credentials.tsx`
- `tests/recovery/recovery.test.mjs`
- `tests/release/compatibility.test.mjs`
- `tests/release/sprint01-v15.test.mjs`
- `tests/staging/assistant-api.test.mjs`
- `tests/staging/capacity.test.mjs`
- `tests/staging/fixtures.mjs`
- `tests/staging/import-client.test.mjs`
- `tests/staging/import.test.mjs`
- `tests/staging/integration-client.test.mjs`
- `tests/staging/integrations.test.mjs`
- `tests/staging/workflow.test.mjs`

Documentation

- `docs/ml/behavioral-data-schema.md`
- `docs/ml/p1-execution-loop.md`
