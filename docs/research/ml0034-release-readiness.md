# ML-003.4 — integration and release readiness

Date: 2026-11-02. Base: `fc58908`. One local reviewable change includes the user's newly supplied logo. No production publication/audience change, Laurentina work, ML-004, trained model, external LLM or new framework/dependency.

## Delivered

- Optional recovery decision history inside the existing encrypted account vault. New default-OFF history consent plus existing personalization consent; ordinary recovery stays functional without either or while locked.
- Strict prose-free metadata: validated rule mechanism/version, source reference and observation time, Boolean inputs, fixed explanation, and last choice/correction status. No duplicate checkpoint text, task titles, external transport or unencrypted audit store.
- Shared 50-record / at-most-7-day decision budget; inspect/export/clear/revoke/delete through existing privacy controls. Generation checks reject delayed writes and choices after deletion/consent/session changes. Source deletion while locked is reconciled before history is shown on unlock.
- November logo: thin open orbit strokes, solid centered core, solid upper-right node plus small left node; detached E top bar; “YOUR LIFE. ADAPTIVELY.” tagline. Central SVGs, favicon, PWA/apple-touch PNGs, metadata and static offline branding updated. No background/layout redesign. `node scripts/build-brand-assets.mjs` regenerates assets with the already installed sharp build dependency.

## Actual automated results

- `npm test`: **122 passed, 0 failed** = 4 PWA + 118 behavior/prediction tests; includes 12 new recovery-history tests and the existing 14 ML-003.2 state API/session integration tests.
- `npx tsc --noEmit`: passed.
- `npm run build`: passed. Existing warnings: Node module registration deprecation, client chunk >500 kB, Vinext dynamic-route classification limitation.
- `git diff --check`: passed.

The API tests execute request handling with synthetic identity/storage adapters, including legacy protocol rejection, account mismatch, CAS races and failure/retry. They are not live multi-account production tests. The history tests use the actual Web Crypto vault with disposable in-memory storage; simulated browser identity checks are explicitly labeled.

| Requested verification | Evidence |
| --- | --- |
| Save/reload/restore; correct/reload/restore | Existing serialization tests, new history integration test, actual localhost browser save/correct/reload |
| Dismiss/continue; stale checkpoint | Rules/state tests and actual browser workflow |
| A → B → A | Synthetic session tests; real authenticated switch remains manual |
| Legacy writes; concurrent task updates | Existing state API/session integration tests, unchanged production protocol |
| Locked vault / consent disabled | Actual locked-browser task flow; automated encrypted-vault and independent-consent tests |
| Deletion/retention | Shared-cap/expiry tests, clear/revoke/source-deletion tests; concurrent queue lock/delete tests |
| Failed writes/recovery | Existing state API tests; synthetic vault quota failure with preserved input and nonduplicate retry |
| No unauthorized transfer | No policy network calls under a failing fetch spy; session only sends same-origin identity requests without a behavior payload; source guards |
| No completion/reward changes | State/choice tests and actual browser task stayed unchecked with `0.0 PT` |

## Actual browser coverage

Codex in-app browser, localhost dev server, existing disposable `SYNTHETIC · ML003 recovery checkpoint` task only. Verified new branding, explicit start/block, historical advice, correction/save, reload restoration, exact saved action, dismiss then ordinary Continue, and Settings showing the vault locked. No passphrase or real consent setting was changed. Screenshot is saved alongside the checkout as `work/ml0034-logo-recovery.jpg`.

Physical iPhone Safari, installed PWA, real authenticated A/B sessions, and unlocked history inspection/deletion were **not** verified through a browser. Encryption and history operations passing automated tests do not substitute for those flows. Use [the manual checklist](ml0034-manual-checklist.md).

## File summary

- History contract/store: `lib/behavior/{decision-schema,schema,store,recovery-history}.ts`, `lib/recovery-policy.ts`.
- UI/integration: `components/{behavior-provider,behavior-privacy,task-recovery,brand}.tsx`, `app/{page,layout}.tsx`, `app/globals.css`, `app/styles/interface.css`.
- Tests: `tests/behavior/recovery-history.test.ts`, existing `tests/behavior/fixtures.ts` (new consent defaults off).
- Brand build/assets: `scripts/build-brand-assets.mjs`; 8 `public/branding/aetiva-*.svg` files; `public/favicon.svg`; 8 `public/icons/*.png`; `public/{manifest.webmanifest,offline.html,sw.js}` (offline cache revision updated).
- Documentation: `docs/ml/{architecture,decision-traces}.md`, this report and the manual checklist.

## Remaining risks and recommendation

**Ready for isolated manual acceptance; production release is not yet recommended until the manual privacy/device gates pass and the owner explicitly approves publication.** Existing v14 production remains unchanged.

- Local rules only inspect state/presence, not semantic quality. History verifies the recorded rule branch; it is not independent attestation of original prose or the task's current state. Only the last bounded choice is retained, not an unrestricted clickstream.
- No key escrow or rollback-proof ledger. Encryption protects copied locked storage, not a compromised unlocked browser; downloaded exports/backups are not erased by app deletion.
- Pruning runs on access. Locked source deletion leaves encrypted metadata until next unlock/reconciliation or full vault erasure. Other-device edits are detected through ordinary reload/write-conflict paths, not real-time sync; account changes still use focus/request checks and 15-second foreground polling.
- A failed optional audit write may leave a task successfully resumed with no retained acceptance receipt; it is not automatically backfilled. UI reports history-write failure separately.
- Older clients reject the enlarged strict encrypted snapshot rather than overwriting it; downgrade may require returning to the newer client to unlock. Server task data/schema and mixed-client rejection are unchanged.
- Icon caches on installed devices may retain an old icon until refreshed. The SVG is a code reconstruction of the supplied raster reference, not an original designer vector source.

Passing automated checks is not a security or compliance certification. Stop after local delivery; no further milestone is authorized by this report.
