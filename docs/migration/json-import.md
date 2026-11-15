# Personal Beta complete JSON import

Settings → 数据备份 → 导入 JSON / Import JSON. Staging composition supplies the action; Sites v14 and its transport do not gain an import endpoint. Only the current exact modelVersion 2 state (or this feature's own account-bound pre-import recovery file) is accepted. Unknown/missing fields, normalization/default insertion, duplicate IDs, invalid references, running timers and oversized content are rejected, never repaired silently. Historical mission snapshots remain separate from current missions, so deleted missions are not reactivated. Unresolved goal/growth references block import for explicit source-file review.

## Workflow and recovery

1. Local file validation; no network until the user requests server preview.
2. Authenticated same-origin POST `/api/import/preview`: no database writes. Returns counts, changed sections, added/removed/changed counts, a complete current-cloud backup and a five-minute HMAC-signed approval.
3. Download the preimage recovery JSON and reselect it. Check its exact content, checksum and account against the preview. This ordinary account-state backup contains private data in plaintext; it is **not** a Vault backup or whole-database snapshot. Store it privately. The same import button accepts it for deliberate restoration.
4. Explicit checkbox + final confirmation sends `/api/import/commit`. The signed approval binds account/resource, revision, generation, preimage hash, full input digest, exact expected resulting state and saved-backup digest. Existing RecoveryService and repository perform one atomic receipt/state/generation transaction. No ordinary state PUT, no reward functions, no timer merge. Execution revisions increase; checkpoint prose is retained and may correctly become historical.
5. Reload reads the committed server state through the normal transport. All old-generation writers fail. Re-selecting the same content cannot bypass receipts. Network uncertainty is never automatically retried: reload/repreview; a committed content receipt reports already imported. No import file is saved in localStorage or behavioral history.

User-supplied raw exports lack trusted provenance; UI says so. Authentication controls the destination; a client-supplied account/user ID never grants access. Account-bound recovery envelopes are verified against the actual destination owner. No claims that a raw JSON file proves which account originally exported it.

## Capacity and safety boundaries

Existing request cap remains 1,048,576 UTF-8 bytes; state cap 1,032,192 leaves 16KiB for approval metadata. Both full final body and fenced resulting state are bounded. Full input must fit; no chunking, truncation or SQL admin workflow. Workers Free CPU is a platform limit: local Node/SQLite timings are not remote CPU evidence. If Cloudflare terminates a request, UI reports an unconfirmed result and requires reread. D1 atomic transaction and deterministic receipts resolve ambiguity; never blindly retry.

No schema, taskWriteVersion, Vault format, D1 data migration, secret rotation, Access policy or new framework. The pre-existing single-account allowlist modification is retained compatibly as an explicit one-or-two-subject schema; actual allowlist is still the untouched Worker secret. Existing generic production release check remains compatibility_review_required; this is an authorized update of the already-running isolated staging app only.

## Verification

SYNTHETIC tests: complete >504222-byte state with 113 items/56 dates/93 timer sessions; exact all-section preservation; deleted mission kept only historically; saved backup re-import; schema/default/unknown/duplicate/reference errors; oversized UTF-8; missing authentication; cross-account backup and forged approvals; confirmation gating; CAS/expiry; receipt replay; failure at each transaction stage; lost response; old generation; account-switch and client stale-response rejection. Existing lifecycle/release tests also run.

Browser: real React import dialog and existing handler with signed SYNTHETIC identity/disposable local SQLite. Synthetic file input supplied by a loopback-only QA fixture (extension file-upload permission unavailable); preview, backup verification, explicit confirmation, reload and replay rejection operated. This is not a real-user import, native file-picker certification or a physical-device test.

Deployment preserves the existing DB UUID, namespace, all plain vars and secret names; no remote SQL. Prior active application version for rollback: `a54cf843-0dee-4072-8b00-a9882f6329db` (not the old deny-all bootstrap). Code rollback does not undo an approved data import. Restore data only through the checked backup flow with a fresh preview/generation. Actual personal import remains exclusively user-confirmed.

The requested merged preview JSON at the exact user-specified Downloads path did not exist at initial inspection. No other Downloads file was searched or read. Real counts, source references and post-import cross-device behavior remain unverified until the user supplies/selects the actual file.

## Executed delivery — 2026-11-15

- Implementation commit `d8761c91c73061a64d98c27d0b55e6ed356c06eb` pushed to the existing verified Private development branch; no main update.
- Existing `npm test`: 244 pass, 0 fail (4 PWA + 228 behavior/integration + 12 release compatibility). Staging suite: 46 pass, 0 fail, including 7 added import/allowlist cases. TypeScript, production build, staging API build, staging app build and diff check pass. Pattern/path scan of outgoing history and files: 0 findings; not a comprehensive security guarantee.
- Actual staging app deployed as Worker version `16455d8e-c19c-4fcc-9e0a-3e88f7a36dbc`. Read-back DB UUID, plain variable values and secret names exactly match the pre-deployment version. No remote SQL, secret write, Access change or real import performed.
- Actual authenticated live browser: Settings backup heading, Import JSON button, and complete-data dialog all verified visible. User authentication supplied by the user. No real JSON selected/uploaded. Full import/reload/replay workflow operated only in local disposable synthetic QA.
- Real merged file is absent at the specified path. Its reported counts and references are not independently revalidated. Real near-limit Workers Free CPU, real D1 import transaction, post-import Mac/iPhone/Android synchronization and native file-picker use await user-confirmed execution. Do not claim personal migration complete.
