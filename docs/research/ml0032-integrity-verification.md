# ML-003.2 — Account isolation and recovery integrity

Base: `ae56e6a`. Verified locally on 2026-10-29. No production publication.

## Implemented boundaries
- `lib/task-session.ts`: uncached same-origin identity checks before dispatch and after responses;
  account epochs, operation generations, abort signals and response account/revision validation.
- `components/task-account-boundary.tsx`: switching accounts remounts the task page and BehaviorProvider,
  clearing task snapshots, recovery/editor drafts, selections, dialogs and old behavioral sessions.
- Backgrounding, blur and pagehide conceal the page and cancel pending client requests. Return/focus
  verifies identity before revealing it; foreground identity is also checked every 15 seconds.
- An identity outage hides content while retaining same-account drafts in memory. A confirmed account
  change discards those drafts. Dialog, alert-dialog and sheet portals are also concealed, so they cannot
  remain visible outside the hidden page. No draft is added to localStorage.
- `app/page.tsx`: both task writes and timer responses use the session boundary. Old callbacks, including
  A→B→A callbacks, cannot use a later session. Existing WebMCP entry points revalidate identity too.
- `lib/task-state-api.ts` / `app/api/state/route.ts`: trusted request identity selects the D1 account row;
  the body must match its derived account ID. A compare-and-swap on account + revision protects writes.

## Mixed-client choice: explicit write rejection
- Stored `modelVersion` remains 2. No data migration or new storage service.
- State writes require `taskWriteVersion: 1` and an explicit `recoveryCheckpoint` field on every item.
- Missing/unsupported protocol → 409 `client_upgrade_required`; missing field → 400 `invalid_state`.
- `recoveryCheckpoint: null` is an explicit deletion, never an implicit default from an omitted field.
- Legacy clients must refresh before writing. This deliberately trades old-client write availability
  for preventing data loss; server-side merging is not used.
- Stale writes, including stale snapshots with a deleted checkpoint/task, fail revision validation.
- New clients require a compatible server response handshake and reject regressing response revisions.
- Timer writes preserve server-owned task fields and return the same compatibility marker.

## Privacy and persistence
- Checkpoints remain ordinary task-synchronized notes; the existing disclosure is unchanged.
- Saving/deleting notes does not copy their prose into behavioral events, features or DecisionTrace.
- Task deletion removes its contained checkpoint. Revoking behavioral consent does not delete task notes.
- Task-state error responses are fixed messages; storage exceptions containing bindings are not logged.
  Timer error logging also omits the exception payload.
- Collection, training, production inference and external behavioral-transfer gates are unchanged.
- Same-account failed writes preserve form state. A lost response after commit causes a stale-revision
  conflict on retry; reloading retrieves the committed version instead of silently replaying the write.

## Automated results (synthetic fixtures)
| Command | Result |
| --- | --- |
| `npm test` | PASS: 4 PWA + 95 behavior/prediction = **99**, 0 failures; 14 new tests |
| `npx tsc --noEmit` | PASS, exit 0 |
| `npm run build` | PASS, exit 0 |
| `git diff --check` | PASS |

New tests call the same API handlers and session class used by the app, with injected synthetic
authentication, transport and an in-memory CAS repository. Coverage: A→B and A→B→A, pending loads/writes,
identity changing between preflight and PUT, logout/outage, legacy omission, explicit deletion,
concurrent/stale revisions, task deletion, reload, storage failure/retry, lost commit response,
unsupported server handshake, regressing responses and privacy/wiring regressions.
These are not real authentication-provider or physical-device tests.

## Browser verification actually performed
- Codex in-app browser, localhost development server and its existing synthetic task database.
- Existing `SYNTHETIC · ML003 recovery checkpoint`: edit → save using the new protocol → reload;
  the exact updated text persisted. No real task, consent setting or passphrase was changed.
- Open synthetic task editor and enter an unsaved draft; pause the owned preview process to cause
  identity timeout. Accessibility tree showed only the account-verification screen, no task/dialog.
- Resume that same process: identity succeeds, original unsaved editor draft reappears exactly.
  Cancelled the test edit; it was not written into the task title.
- Proof outside Git: `../ml0032-account-concealed.jpg`, `../ml0032-draft-restored.jpg`.
- Test/build logs: `/tmp/aetiva-ml0032-tests.log`, `/tmp/aetiva-ml0032-build.log`.
- Build warnings remain: Node module API deprecation, >500 kB bundle, Vinext static route classification.

## Remaining limitations and production gates
- Real two-account browser login/logout, physical Safari/iPhone/PWA and unlocked-vault flows not verified.
- The host does not expose a push notification for an externally changed authentication cookie.
  Focus/visibility, per-request checks and a 15-second foreground poll detect changes; instantaneous
  clearing during an otherwise silent external session change is not guaranteed. Requests always have
  server-side account checks. Background timers may be throttled; the page is concealed on backgrounding.
- An A request already authenticated/committed before a switch can finish in A's row. Client abort does
  not undo a server commit. Its response is discarded and cannot be applied to B's page or database row.
- Proxy-authenticated identity headers must remain trusted and must not be accepted from arbitrary
  public callers; this patch does not audit or replace the hosting authentication layer.
- Unknown-identity drafts exist only in memory behind the concealed UI. They are not protected from a
  compromised browser, extensions or XSS; full reload/closing the tab can still lose unsaved drafts.
- Ordinary checkpoint storage still requires network and is not an encrypted private-note vault.
- Existing vault-locked behavioral-history deletion limitations and execution-only staleness remain.
- Passing these tests does not establish complete security, regulatory compliance or full auditability.
- No REA, agents, new dependencies/frameworks, external services, ML training or ML-004 work was added.
