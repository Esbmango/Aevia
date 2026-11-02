# ML-003.4 — manual acceptance checklist

Prepared 2026-11-02. All boxes below are **pending human verification**, not automated passes.
Use disposable SYNTHETIC tasks/accounts on an isolated preview; record device, OS/browser version, app commit and result. Do not put passphrases, real notes or private logs in the report. The owner must enter the passphrase personally.

## Physical iPhone Safari
- [ ] Check new solid-node logo, open orbit strokes, wordmark and tagline in light/dark appearances; no clipping. Quick Add remains inside the viewport; keyboard, close and scroll work.
- [ ] Block a synthetic task, save three distinct recovery fields, reload, verify exact restoration. Correct next action, save/reload, verify exact corrected text.
- [ ] Open advice, dismiss, use the ordinary Continue button. Task becomes running without completion/reward changes. Reblock and verify old checkpoint is clearly historical.
- [ ] Interrupt connectivity while saving: input remains available, retry works or clearly reports a revision conflict without overwriting a newer edit.

## Installed PWA
- [ ] Install on an actual device; check launch/home-screen icon and standalone layout. Existing installs may need OS icon-cache refresh/reinstallation; this is not a server data reset.
- [ ] Reload/relaunch and repeat the recovery workflow. Offline launch shows only the static offline page, never cached private task data.
- [ ] Return from background: tasks are concealed during identity verification; the vault locks. No spontaneous completion, resume or historical choice write occurs.

## Real authenticated A → B → A
- [ ] In A, open a checkpoint editor and recovery suggestion; delay a save, then switch to B. No A text, draft, advice or audit rows are visible in B.
- [ ] Return to A: the old callback cannot submit or refill UI; fresh server state restores only A's saved task. B's history remains separate.
- [ ] Two clients edit the same task: one CAS winner, stale write rejected. An old client omitting checkpoint fields is rejected. Explicit deletion survives reload.

## Unlocked vault and history controls
- [ ] Unlock with the existing passphrase. Existing users have the new Recovery History consent OFF. Prior transient choices must not be backfilled.
- [ ] Enable personalization and Recovery History deliberately; event collection may remain OFF. View/dismiss a suggestion. Inspect Settings: one historical metadata record, bounded choice, policy/version/reference, no task title or checkpoint prose.
- [ ] Request correction, cancel: status is “requested”, not saved. Repeat and save successfully: status becomes “corrected”. Accept/resume successfully: status becomes “accepted”, without points/completion changes.
- [ ] Refresh, unlock, inspect: metadata survives; the task text still comes from ordinary synchronization. Historical records have no actionable resume control or claimed confidence.
- [ ] Clear recovery history and reload/unlock: zero records; late writes do not resurrect them. Other events/tasks remain. Revoke authorization: records are removed and new choices stay transient.
- [ ] Delete a task/checkpoint while unlocked, then while locked. Related history is removed immediately when unlocked, or reconciled before display on next unlock.
- [ ] Confirm export contains metadata only; protect/remove the downloaded unencrypted copy separately. Full local vault erasure removes its history/consent and does not delete server tasks.
- [ ] Wrong passphrase/storage unavailable: no overwrite; recovery without tracking still works. Verify background/foreground and idle-lock behavior with an unlocked vault.

Do not release based only on this checklist's existence or passing synthetic tests. Record failures before seeking explicit production publication approval.
