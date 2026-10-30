# ML-003.3 — Intelligent Recovery v1

Base: `573fa21`. Local-only change, 2026-10-29. No deployment, ML-004, new dependencies, trained inference, external LLM or behavioral transfer.

## Delivered behavior

At a blocked task, the user explicitly opens recovery advice beside the existing checkpoint. Current saved next actions are shown verbatim; a missing action with saved progress/blockage yields a generic review step. Stale cycle/revision information is labeled historical and never used as the current next action. Completed/running/non-task records and empty/missing checkpoints yield no recommendation.

The user may adopt and resume, dismiss, correct through the existing editor, or continue with the existing task button. Neither the policy nor feedback completes tasks, credits rewards, invents progress or silently edits a checkpoint. Successful edits/deletion invalidate old suggestions; failed writes retain the existing draft/advice. Actual resumption still passes the existing account and revision gates.

## Changed files

| File | Change |
| --- | --- |
| `lib/recovery-policy.ts` | Deterministic candidate, automatic validator, presentation resolution and transient override interfaces |
| `lib/behavior/decision-schema.ts` | Privacy-safe, memory-only recovery DecisionTrace variant |
| `components/task-recovery.tsx` | Contextual suggestion, explanation, explicit controls and expandable audit |
| `app/page.tsx` | Bind account/epoch and ordinary resume callback; reject changed task snapshots |
| `app/globals.css` | Small typography and separator additions using existing theme tokens |
| `tests/behavior/recovery-policy.test.ts` | Eleven synthetic policy, privacy and integration regression tests |
| `docs/ml/decision-traces.md` | Contract, request authorization, verification and reproducibility boundaries |
| `docs/research/ml0033-recovery-verification.md` | This delivery record |

## Automated verification

- `npm test`: **110 passed, 0 failed** (4 PWA + 106 behavioral/prediction tests, including 11 new recovery tests).
- `npx tsc --noEmit`: passed.
- `npm run build`: passed. Existing warnings: Node `module.register()` deprecation, bundle over 500 kB, and Vinext route-classification limitations.
- `git diff --check`: passed.

Synthetic regressions cover explicit/missing next action, stale/completed/empty checkpoints, edits/deletion, correction/dismissal, no automatic completion/rewards, locked vault and collection disabled, account/epoch/ABA isolation, forged or outdated candidates, future/expired inputs, no policy network calls, and no checkpoint prose in event/feature/audit output. The existing ML-003.2 suite still covers pending account-change writes, mixed clients, CAS conflicts, reload, failure/retry and deletion. These are engineering tests, not real user effectiveness or security certification.

## Actual local browser verification

Codex in-app browser at `http://localhost:5173/`, using only the pre-existing `SYNTHETIC · ML003 recovery checkpoint` task in the local development database. No real task, consent setting or passphrase was changed; the behavioral vault was not unlocked.

Verified through the visible UI:

1. Explicitly opened advice: action matched the saved next-action field; explanation described the current revision and manual source.
2. Dismissed and reopened: the task stayed blocked/unchecked and total points stayed `0.0 PT`.
3. Cleared next action through the editor: fresh advice became a generic review step, with a matching explanation.
4. Corrected next action to a labeled synthetic action: old advice disappeared. Reloaded and opened advice again; the corrected text persisted and was used exactly.
5. Expanded data/rule details: ordinary task sync, no external AI, no inferred probability and user control were disclosed next to the action.
6. Adopted and resumed: task became running, stayed unchecked, points stayed `0.0 PT`, and the saved checkpoint became historical without text alteration.
7. Explicitly blocked again: old advice was hidden; a fresh request offered historical review, not the old action as a current instruction.

Screenshot: `work/ml0033-recovery-ui.jpg` alongside the checkout (not committed). It shows the dark mobile-width layout, synthetic checkpoint, explicit next action, explanation, controls and expanded privacy details. Desktop-width rendering was also visually inspected earlier in the same browser session. No fixed device emulation or physical iPhone/Safari/PWA test was performed.

## Remaining limitations

- Rules inspect presence and task metadata, not text meaning or whether an action is useful. No trained prediction or calibrated confidence exists.
- Traces/choices live only in memory. Reload/navigation clears them; no persistent dismissal history or archived prose attestation is claimed. A new explicit request may show the suggestion again.
- Core task synchronization requires connectivity. External-tab edits are detected on existing state reload/write conflict paths; this is not real-time collaborative synchronization. A snapshot not yet refreshed can be old relative to the server, but committing it must pass server revision checks.
- Account changes reuse ML-003.2's focus/visibility/request checks and 15-second foreground identity polling. Real authenticated A/B switching and network-failure browser flows were not performed; synthetic tests cover those paths.
- Network prohibitions are established by code boundaries and tests, not a packet-capture audit of the whole application. Existing task synchronization sends ordinary notes to AETIVA. Encryption does not protect a compromised unlocked browser.

Stop here. Production activation and any later milestone require a separate user instruction.
