# v14 → ML-003: first recovery slice

## Inspected baseline (2026-10-29)
- HEAD `8ef8ec6`; working tree clean before this change. No `docs/research/` existed.
- Previous research notes remain outside this repo in `../research/`.
- No working isolated REA installation found; no installation or new research performed.
- Handoff 00/03/04/06 read as design input; no new framework, provider or agent.

## Logical contract → actual implementation
| Contract | Existing authority / interface |
| --- | --- |
| Task / execution | `lib/life.ts`: `itemSchema`, `Item`, `completeTodo` |
| Start / block / resume | `lib/behavior/lifecycle.ts`: `transitionTask` |
| Committed action → event | Same file: `taskActionEvents`, `TaskReceipt` |
| Task persistence | `app/page.tsx`: `save`, `upsert`, `executeTask` |
| Account + concurrent-write guard | `app/api/state/route.ts`: `GET`, `PUT`; D1 account row + revision |
| Optional behavior bridge | `components/behavior-provider.tsx`: `capture`, `record`, `forgetTask` |
| Encrypted storage / consent | `lib/behavior/vault.ts`: `EncryptedVault`; `store.ts`: `BehavioralEventStore` |
| Validated recommendation | `components/task-guidance.tsx`: `TaskGuidance`; store `decideForTask` |
| Explanation | `components/behavior-privacy.tsx`: `DecisionTransparency`; `decision-schema.ts`: `DecisionTrace` |

## Exact changes for this slice
- `lib/task-recovery.ts`: bounded, versioned checkpoint schema + pure save/status helpers.
- `lib/life.ts`: additive nullable `recoveryCheckpoint`; recurring copies start without it.
- `components/task-recovery.tsx`: optional manual form; exact saved text, time, source, edit/delete.
- `app/page.tsx`: place recovery beside existing task execution; reuse `save` and `resume`.
- `app/globals.css`: compact open recovery text/form, existing color tokens.
- `tests/behavior/recovery.test.ts`: synthetic persistence, staleness, lifecycle/privacy regressions.
- This map plus `docs/research/ml003-slice-verification.md`: actual validation and limitations.

## Data boundary and deliberate scope
- This slice supports **ordinary task notes**, explicitly saved by the user, not private vault notes.
- The form discloses that text is sent to AETIVA's existing task storage alongside the task.
- No plaintext localStorage fallback, autosave, behavioral copy, LLM, analytics or extra endpoint.
- Save works with behavioral collection disabled / vault locked; ordinary task sync still needs network.
- Handoff's full offline-save requirement is **not implemented**: existing PWA does not cache task APIs.
- Sensitive private recovery notes would require a separate encrypted-vault design; not offered here.
- One latest checkpoint per task; no task snapshot, second completion state or inferred summary.
- Checkpoints reference task ID, execution cycle and revision; changed execution/completion makes them stale.
- Saving/editing a checkpoint does not complete steps, grant points or generate behavioral events.
- Resume uses `transitionTask`; optional events still pass existing consent/session guards.
- Task deletion removes its ordinary checkpoint; explicit checkpoint deletion does not erase task history.
- Revoking behavioral consent / erasing the vault does not erase ordinary synced task notes.
- Existing vault-locked historical-event deletion limitations remain unchanged.
- No new recommendation: no new DecisionTrace, probability, training, notification or M4 path.
- Production publication and real unlocked Safari/PWA verification remain separate gates.
