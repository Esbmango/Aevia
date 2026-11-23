# Protocol 2 compatibility review

The historical v15 baseline, last protocol-1 beta, reviewed P1 candidate and six protected-file changes are pinned in ex-ml0011-contract.json. Sprint 01's integrity check still runs against the historical objects. Current protected files are checked byte-for-byte against the appropriate version. This review authorizes local verification only. The independent release gate remains in force.

## Upgrade and failure handling

1. Freeze writes and drain in-flight writers before upgrading a live namespace. Capture a complete account backup with revision, generation, resource identity and digest. Verify an authenticated isolated restore and compare counts, step identity/order, rewards, sessions and handwritten checkpoints. Devices' encrypted Vaults need separate recovery testing.
2. Upgrade state, timer, integration, initialization and recovery writers together. Confirm the protocol-2 session handshake before enabling matching clients. Exercise stale revision, stale generation, removed step ID and old protocol rejection on the disposable namespace.
3. Enable clients only after the server fences protocol 1. GET can materialize legacy step IDs. Only an acknowledged, authenticated CAS persists them. Reload the server snapshot after an uncertain write. Do not replay completion or reward actions from a local guess.
4. If enriched writes have occurred, stop writers, preserve the latest state, fix forward with a protocol-2 reader/writer and restore into isolation first. A v15 reader drops the clock and step IDs; v15 client + server can persist that loss. Recovering an older backup requires reconciling subsequent writes and explicit approval. Git rollback cannot recover those records.
5. An encrypted behavioral envelope containing new event types can fail old-reader validation. Keep its ciphertext intact and reopen using a compatible reader. The server account backup excludes a device's Vault. Running session time is elapsed wall time and does not establish focused work.

## Acceptance and permissions

Local suites use SQLite with the staging repository's D1-compatible statements/transactions, synthetic signed Access credentials, WebCrypto, frozen server/client source and isolated restore targets. They do not measure Workers Free CPU or prove Cloudflare D1, live Access or physical devices.

For a live drill, obtain separate approval for a disposable source and restore target (verify both UUIDs), synthetic A/B accounts, protocol-2 Worker/clients on a protected test origin, test writes and explicit restore. Read back bindings/versions. Stop on an unexpected namespace, identity, digest, stale writer acceptance or partial restore.

## Physical checklist (pending)

- Mac Chrome: A creates a synthetic task with duplicate step names and a handwritten checkpoint. Start step 3, skipping 2. Record revision, stable IDs and reward count; refresh and verify selection.
- Samsung Chrome, then installed PWA: A reads the same task, pauses and resumes. Verify handwritten action, step ID and accrued time. Compare the independent activity timer. B must see no A state.
- iPhone Safari, then installed PWA: A completes step 3. Induce a lost acknowledgment, reread, and confirm exactly one change. Stale Samsung save must conflict. Explicitly complete the parent; compare all devices after reopen.
- Restore the active-session backup into the independent target; verify suspended elapsed time, identifiers, state/points and generation fencing. Compare source again; erase disposable resources only with approval.

## Pre-start revision defect

On the original candidate, a protocol-2 request carrying the latest account CAS could change an identified, never-started step with an unchanged execution revision. The regression observed HTTP 200 where 409 was required. The writer now checks the execution revision for existing todos even before their first clock exists. A same-revision wire representation may materialize deterministic legacy IDs without changing progress; the comparison uses step ID, title, done and order. Random replacement IDs, decreased revisions and stale progress fail before CAS. The exact reviewed writer hash is recorded separately from the six original P1 changes. Neither the D1 schema nor the writer version changed in this repair.
