# ML-003 first slice — verification, 2026-10-29

## Implemented
- Manual checkpoint on a blocked task: three optional fields, up to 1,000 characters each.
- Save exact text + timestamp + source; reload from ordinary task storage; edit or delete the latest point.
- Resume uses the existing execution transition. Notes never complete steps or award points.
- References bind a point to task ID, execution cycle and execution revision; stale text is historical only.
- Duplicate saves are guarded in UI and unchanged content is a no-op; repeated resume is rejected by the existing transition.
- Old tasks default to no checkpoint; recurring occurrences do not inherit the previous occurrence's point.
- No new behavior schema, DecisionTrace, recommendation, notification, model, provider or dependency.

## Storage / privacy boundary
- **Ordinary task notes, not encrypted private behavioral notes.** The form explicitly discloses server sync.
- Persistence reuses `PUT /api/state`, authenticated account scope and optimistic state revision.
- Task deletion removes the contained checkpoint. Checkpoint deletion leaves task/actions intact.
- Revoking collection or deleting the behavioral vault does not erase ordinary task notes.
- The existing vault-locked deletion limitation for prior behavioral records is unchanged.
- No checkpoint prose is copied into lifecycle events, feature inputs, audit traces or localStorage.
- No real tasks, passphrase or consent settings were edited for this verification.
- Production ML, training and behavioral external-transfer gates remain unchanged and disabled.

## Automated — verified locally
| Command | Actual result |
| --- | --- |
| `npm test` | PASS: 4 PWA + 81 behavior/prediction = **85 tests**, 0 failures; 9 new recovery tests |
| `npx tsc --noEmit` | PASS, exit 0 |
| `npm run build` | PASS, exit 0; production bundle produced |
| `git diff --check` | PASS |

Tests use explicitly synthetic fixtures. New tests exercise serialization/reload, empty fields,
exact text, edit/discard, stale cycles/completion/revisions, replay, consent-off recording,
cross-user behavioral leases, no prose in events, recurring tasks and invalid input rejection.
Existing encryption, consent, provenance and prediction-gate regressions also passed.
Build emitted Node deprecation, bundle-size (>500 kB), and Vinext route-classification warnings.
Logs are outside Git: `/tmp/aetiva-ml003-tests.log`, `/tmp/aetiva-ml003-build.log`.

## Browser — verified locally, not physical Safari/iPhone
- Codex in-app browser at `http://localhost:5173/`, local development task storage.
- Created only `SYNTHETIC · ML003 recovery checkpoint`; retained earlier fixtures unchanged.
- Start → block → manually enter two fields (leave blocker empty) → save.
- Reload: exact saved text, original timestamp, empty blocker, blocked task state preserved.
- Resume: task becomes running; old checkpoint remains visibly historical; total points remain 0.
- Edit → save → reload: corrected next action persists with updated timestamp.
- Stop owned preview server → attempt save: failure shown, typed input remains, no success claim.
- Restart: failed edit was not persisted. Dev-server reconnection reloads the page, discarding that
  unsaved in-memory draft; no offline queue or draft recovery is claimed.
- No vault unlock or consent change was performed. Workflow works in a locked session.
- Screenshots outside Git: `../ml003-recovery-restored.jpg`, `../ml003-recovery-resumed.jpg`.

## Not verified / remaining limits
- Physical iPhone Safari/PWA, unlocked-vault browser workflow and real multi-account switching.
- Checkpoint deletion and double-click behavior have automated coverage, not a browser end-to-end deletion/replay check.
- Full offline checkpoint save/read is **not implemented**: task APIs require the existing server.
- Private encrypted checkpoint notes are not implemented; do not store sensitive information here.
- Staleness tracks execution revision, not arbitrary title/notes edits. No full task snapshot is saved.
- Older clients that strip unknown task fields could discard a checkpoint; mixed-version writes need a later regression/guard.
- Existing local encryption does not protect an already compromised unlocked browser.
- These checks do not establish security, compliance or complete auditability.

## Stop / next smallest slice
This is the first recovery slice only, not completion of all ML-003 acceptance gates.
No REA install, new research agents, Laurentina change, M4 work or production publication.
Next proposed slice: account-switch and mixed-client checkpoint persistence/deletion guards,
with isolated synthetic API/browser tests, before adding a recovery recommendation policy.
