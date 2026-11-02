# AETIVA-RELEASE-001 — safe upgrade and rollback

Checked: 2026-11-02. Production remains v14. No deployment, production row reads,
DB writes, access-policy changes or binding changes were performed in this work.

## Decision

**HOLD production publication.** Code backup and GitHub access are available;
production database backup/restore evidence is still unavailable. Raw v14 is NOT
a safe rollback after v15 has written recovery checkpoints or opened a Vault.
Use a forward repair retaining the v15 persistence/identity/consent contracts.
Do not clear data, remove unknown Vault fields or reset permissions to downgrade.

## Pinned versions and GitHub

- Live v14: `8ef8ec605fe48788ab70f729be836bcac4de5702`.
- v15 compatibility floor: `8ca8108de258ce47026997506d599f8f6ee396d0`.
- Repository: `Esbmango/Aevia`, private; repository ID `1385861924`.
- CLI identity `Esbmango` has repository read/write access. The app connector
  identity is `ethanshan-as`, whose visible installation does not expose this
  private repository. Its 404 was not evidence that the repository was deleted.
- Fresh CLI metadata and `git ls-remote` confirmed `main` at the live v14 commit.
- Remote `backup/v14-before-v15-20261102` preserves that exact v14 commit.
- Remote `release/v15-ml0034` preserves the exact v15 commit.
- Uploads used ordinary atomic pushes, with no force and no change to `main`.
- Safety tooling/tests are reviewed separately on `release/v15-safety`.

The local `aetiva-v14-v15.bundle` contains all refs and complete history. It passed
`git bundle verify`, a fresh bare clone, `git fsck --full`, and object checks for
both pinned commits. Its SHA-256 is
`0b9055a80d223cbaeb3826c984cdd693a7f378a3fb945f1938e83bf441ef0809`.
Local location/receipts are in the handoff, outside the source repository.
This is code recovery, NOT a database or device Vault backup.

## Compatibility findings

| Boundary | Observed behavior | Release rule |
| --- | --- | --- |
| SQL schema | `db/` and `drizzle/` unchanged v14 → v15; `life_states` still stores user ID, JSON data and revision | No migration is required by this change; this alone does not protect JSON contents |
| Auth/binding | `.openai/hosting.json` and `app/chatgpt-auth.ts` unchanged | Keep original production project, auth client and access policy |
| Task JSON | v15 reads old tasks with `recoveryCheckpoint: null`; v14 Zod strips the new field | Do not redeploy the raw v14 serializer or any writer using it |
| Legacy clients | v15 state PUT requires account identity, `taskWriteVersion: 1`, explicit checkpoint fields and revision CAS | Old clients receive 409 `client_upgrade_required`; copy unsaved input and refresh. Missing checkpoint is not deletion |
| Explicit deletion | v15 accepts `null` and protects it with revision CAS | Stale revisions and legacy writes must not resurrect deleted checkpoints |
| Timer writer | Both versions parse and rewrite the whole state; v15 preserves recovery data using its current schema | Keep the v15 timer route too; retaining only the new state PUT is insufficient |
| Vault | Cipher envelope unchanged; v15 strict payload adds recovery history, its epoch and opt-in preference | v14 decrypts but rejects the expanded payload; even a v15 read persists default new fields |
| Vault downgrade | Actual v14 reader/configure return `corrupt_or_unsupported` without overwriting ciphertext | Restore v15 code and unlock normally; do not reset Vault or remove fields |
| History/consent | v14 events, eligible decisions, consent revision and preferences survive forward upgrade in synthetic tests; recovery history defaults OFF | Keep strict allowlists, per-user encryption and existing 50-record/7-day retention; do not use permissive schema stripping |

Expired/invalid history is still pruned by the existing retention rules. There is
no promise to preserve records beyond their authorized retention period.

## Minimal rollback policy implemented

`npm run release:check` is a local, read-only preflight. It requires a clean
checkout of the target, the v15 compatibility floor as an ancestor, and unchanged
protected persistence/identity/runtime source paths. Unknown revisions,
pre-v15 revisions and descendants that revert protected files fail closed.
Protected changes require a new compatibility review before updating the floor.

The check is NOT a deployment command, complete security proof, DB backup check
or platform-enforced restriction. A direct Sites rollback can bypass it. The
operator must not select the saved v14 deployment after v15 data has been used.
It checks declared source paths; full tests/build and artifact review are still
required, including any dependency, build-tool or hosting changes.

After a future approved v15 publication:

1. On a fault, stop further publication. Preserve the affected artifacts and
   ciphertext; do not run cleanup, downgrade SQL or old JSON writers.
2. Prepare the smallest repair from the v15 floor/current compatible version.
   If hiding a UI feature is needed, retain v15 serializers, API protocol, timer
   writer, account isolation, Vault schema and consent/history handling.
3. Run all tests, types, build and the release preflight on the exact clean
   commit. Review a protected-file change rather than bypassing the gate.
4. Obtain publication authorization. Keep the original production URL, database,
   identity client and users. Ask users to retain unsaved input before refreshing.
5. A database incident requires a separately verified platform restore procedure.
   Git checkout/push does not undo database changes or restore device-local data.

Returning from a later compatible code-only change to the v15 floor can be
considered only while its data contracts remain applicable, after rechecking
new writes, tests and authorization. There is no unconditional rollback promise.

## Database recovery: not yet confirmed

Read-only native `sites_read_database_overview` returned the production logical
binding `DB` and table `life_states`. No actual D1 resource UUID, backup identifier,
snapshot timestamp or recovery bookmark was exposed. `sites_get_site` still
reported version 14, the original URL, access revision 3 and three allowed users.

The available Sites tools and installed Sites storage reference expose logical
bindings and schema migration behavior, but no callable backup/export/restore or
snapshot action. Source versions and Drizzle schema snapshots are not data
backups. The Wrangler all-zero database ID is a local placeholder. We cannot
infer the production resource, recovery capability or preview isolation from it.

**No production DB backup, export, restore or restoration drill has been done.**
No production task prose, passwords or behavioral rows were accessed. Absence
from these tools does not prove the platform has no internal recovery capability.

Questions for Sites support (metadata only; no user records needed):

1. Map production project `appgprj_6aac3e331618819193d5394cb2604a90` / binding `DB`
   to its actual managed database resource and account, through an authorized
   metadata channel. Also confirm whether the preview shares that resource.
2. Is a complete consistent backup, point-in-time recovery or managed export
   available for this specific database? Provide its latest recoverable time,
   retention window, schema/migration coverage, and backup/job/bookmark identifier.
3. Who is authorized to create/restore it, and what are the exact supported steps?
   Can support validate a restore into an explicitly separate resource without
   changing the production binding, auth client, user IDs or access permissions?
4. How are writes paused/coordinated during capture and restore, what data after
   the recovery point would be lost, and what are the expected recovery time and
   verification/abort steps? Supply a successful restore-test receipt.
5. Can the supported process keep user content inside platform-managed storage,
   with access controls, encryption and retention, instead of sending it here?

Device Vaults are a separate recovery domain. They are local encrypted browser
storage, not in `life_states`. DB restore cannot recover a deleted browser store
or a forgotten passphrase. Current plaintext export is user-directed and has no
supported re-import path; do not present it as verified Vault disaster recovery.

## Verification scope

`npm run test:release` compiles the actual pinned v14 source from Git and the
current source with existing TypeScript dependencies, then runs disposable
synthetic scenarios. No framework, external service or training is introduced.
It needs a full checkout containing the pinned commits; it fails if history is
missing. The local verified bundle can supply that history offline.

New checks cover real old serialization, forward task/Vault compatibility,
unsupported old Vault reads without ciphertext loss, consent/history retention,
legacy write rejection, explicit deletion, future-format refusal and release
gate rejection of unsafe targets. Existing tests cover concurrency, failed
writes, isolation, retention, privacy and task/reward invariants.

These are automated synthetic/local checks, not physical iPhone/PWA testing,
real-account switching, production DB restoration or a security certification.
Actual command results and unresolved release gates are recorded in
`release-001-verification.md`.
