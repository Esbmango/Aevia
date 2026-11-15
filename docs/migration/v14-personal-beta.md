# Account verification fix and v14 migration preparation

Local-only work from `integration/ml004-personal-beta` / `10a1c2a`, 2026-11-14. No push, deployment, production read/export/import, Cloudflare operation or change to Vault, taskWriteVersion=1/modelVersion=2, TaskAccountSession, CAS, consent or Intelligence activation.

## A. Local preview diagnosis and fix

- Real Chrome reproduced “正在确认你的账号”; Retry did not reveal the underlying error. Server logs showed identity200 → state503 → identity200 repeatedly, not an unauthenticated loop. Anonymous local requests returned401 as expected.
- A read-only `wrangler d1 execute DB --local ... SELECT name FROM sqlite_master WHERE type='table'` found **zero local tables**. The local Miniflare database had not received the existing schema. This is separate from production DB availability.
- Applied only the existing `life_states(user_id,data,revision)` definition with `CREATE TABLE IF NOT EXISTS`, fixed placeholder UUID `00000000-0000-4000-8000-000000000000`, `--local`, workspace `.wrangler/state`. No remote flag, row copy, deletion or updates to existing records. Repeated local initialization succeeded.
- `scripts/init-local-db.mjs` reproduces this explicitly: Node22 `node scripts/init-local-db.mjs`, then `npm run dev`. It refuses arguments/non-portable profiles; hardcodes local persistence and idempotent DDL. No package script/dependency changes or automatic remote migrations.
- The second bug was presentation: state-read failures lived inside hidden HomeContent while the account overlay continued showing a loading title. `AccountLoadFeedback` now reports an epoch-checked boolean outward; `accountLoadingMessage` separates signed-out, checking and failed hydration. A failed load shows a retryable workspace error without exposing task data or granting a lease. No Task Core/Session logic was copied or weakened.
- Regression first failed on missing feedback wiring, then passed. Actual Session tests cover identity401 versus state503, no pre-hydration lease and a successful current-epoch retry. Existing stale-account/CAS tests remain.
- **Real browser result:** exact `http://localhost:5173/` entered Today after initialization using its existing supported local-test session. No cookies/tokens were read/copied and no account ID was fabricated. No browser/Vault data was erased. Screenshot: ignored local `work/account-migration/today-local.png`. Fresh signed-out→sign-in completion was **not separately verified**; direct automation navigation to the login route was403 (local cross-site protection), not treated as an auth success. The existing authenticated test session worked; this is not real Cloudflare/Sites production identity acceptance.
- `127.0.0.1` is a different origin and showed a legacy page in this browser; it was not used as evidence for the current build, its storage was not inspected/cleared. Use exact **localhost:5173**, not an alias. Grammarly produced a hydration-attribute warning; it was not the cause of the API503.

## B. Verified source / read-only audit

| Evidence | What it establishes / limitation |
| --- | --- |
| Reviewed v14 Git `8ef8ec6:app/api/state/route.ts`, `lib/life.ts`, `lib/storage.ts` and `drizzle/0000_futuristic_magneto.sql` | Server state is JSON `life_states.data`, partitioned by authenticated `user_id`, guarded by `revision`; logical D1 binding `DB`. No separate task table is needed to export a single account's supported state. |
| `.openai/hosting.json` | Project `appgprj_6aac3e331618819193d5394cb2604a90`, logical DB binding only. **Actual production database UUID and current deployed commit are not confirmed.** A public URL/local placeholder UUID is not resource proof. |
| Authenticated `/api/state` GET | Account-state/read response has parsed state, accountId and revision, but calls `INSERT OR IGNORE` on GET. Not a strict read-only/raw-backup endpoint; not invoked on production. Parsing can omit fields unknown to that deployed version. |
| Settings → 数据备份 → 导出 JSON | Supported UI download of the currently loaded account state, unencrypted, generated in-browser. No account/revision/server signature in that JSON; stale-client/schema/default effects and freshness must be assessed. Not whole-DB backup, raw DB snapshot or verified source restore capability. |
| Existing Release-001 reports | Code backup and version compatibility evidence; no confirmed platform snapshot/PITR/export+restore API. Not rerun or rebranded as DB recovery. |

No private production tab content, task API, browser storage, cookies, JWT, password or behavioral log was read/exported. Source audit is repository/document evidence, **not a claim to have examined actual production rows**.

## C/D. Preservation and blocked data

The package accepts two explicitly named profiles: pinned v14 model2 (no checkpoint field) and reviewed model2/taskWriteVersion1. The v14 fixture is checked against the actual historical schema compiled from Git in the test, not only a new mock. Actual export must match a supported profile; deployment name alone cannot select it.

- Preserved exactly: item IDs/kinds/content/notes/tags/dates, project links/contributions, ordered subtasks and done flags (including duplicate titles), execution cycle/state/revision, parent done state, completion date/points, day mission snapshots/claims, growth records, identity/motto history, settings, fitness/reading/finance fields, activity definitions and ended timer sessions.
- For pinned v14 only, the sole transformation is adding explicit `recoveryCheckpoint:null` on items and day mission snapshots. These additions are enumerated by JSON-pointer. There was no Return Capsule field in this source profile; **missing old progress prose cannot be reconstructed**.
- For the checkpoint-aware profile, complete checkpoint object/prose/revision is preserved; restore fencing does not relabel historical progress as current.
- ID mapping is deterministic identity mapping, never normalized title matching. Duplicate IDs fail validation. No parentId/stable substep ID is invented; unsupported new fields/relationships/history are rejected for review, never silently stripped.
- Unknown or missing source fields, incompatible schema and malformed references are blocked. JSON equality is checked after parsing to prevent silent defaults/normalization/field loss. Fields already dropped by an old UI/server **cannot be recovered from its export**; completeness requires further source proof.
- Behavioral events, encrypted Vault ciphertext/key/passphrase, recovery-decision history, consent partitions and device navigation hints are **outside server state**. Current privacy UI's voluntary plaintext event export is not an encrypted Vault backup or a restore protocol. Cross-origin/account Vault migration is blocked: different identity/AAD, no reviewed portable restore contract. No Vault content is packaged, decrypted or moved.
- Deleted records, older DB revisions and unrecorded history have no evidenced export interface. Only supported records in the source export can be preserved. A running timer blocks the synthetic restore pending explicit cutover/reconciliation.

## Migration implementation and safety

`lib/migration/package.ts`: explicit processing consent → versioned source/destination manifest → original + transformed state → SHA-256 integrity → exact transform revalidation → dry-run reconciliation. Source account and revision may be null when unavailable; neither is guessed from an email. Metadata/hash are **not authentication or provenance attestation**.

`lib/recovery-poc/backup.ts`: reused Release-003.1 strict canonical/hash/backup validation; migration envelope has separate format and AES-GCM AAD so it cannot be substituted for a task restore backup or Vault. AES-256-GCM, PBKDF2-SHA256/600000, random salt/IV; key derivation runs locally, not in a Worker CPU budget. Passphrases are not stored/logged. A lost passphrase has no recovery mechanism. Integrity hashes alone are not source authenticity; encrypted files only protect at rest while keys are unavailable.

`syntheticRestorePackage` is explicitly **SYNTHETIC-only**, requires exact source→target mapping, confirmation and current account/epoch, and refuses any nonempty or personalized destination (including settings/motto). It constructs a clearly destination-scoped *synthetic restore input*, retaining the original source manifest/digest separately; it is not a genuine export from the destination. No real migration API or client import UI exists.

Reused Release-003.1 RecoveryService/Repository perform signed expiring preview, full before/after diff, account/resource binding, CAS+generation, atomic receipt/state/fence update, duplicate rejection and failure rollback. Execution revisions increment as explicit fencing metadata; all other imported fields match the approved target exactly. No completion transition or reward function is invoked. Preview is read-only. Committed-but-lost responses require receipt/re-read, never blind replay. This is disposable local SQLite contract evidence, **not remote D1 proof**.

## E. Tests actually run

- `npm test`: **243 pass, 0 fail** = PWA4 + behavior/prediction/staging/intelligence/learning227 + release compatibility12. Two new account-loading regressions.
- `node scripts/run-recovery-poc.mjs test`: **23 pass, 0 fail** = 19 reused recovery tests + 4 new migration scenarios. The full encryption→validation→dry-run→independent restore→exact comparison loop executed on disposable synthetic databases.
- New scenarios cover actual pinned v14 schema, duplicate titles with mixed steps, completed/blocked tasks, old history/rewards/timers, explicit checkpoint preservation, wrong account/epoch/mapping, nonempty/personalized destination, active timer, corrupted checksum/transform/ciphertext, wrong passphrase, unsupported schema, real-import denial and repeated restore/old-generation refusal.
- Reused scenarios cover interrupted/atomic failed import, retry, concurrent writes/restores, cross-account access, response loss, persistent restart and replay receipts. A synthetic-clock fixture initially failed `future_backup`; corrected the test clock, retaining the guard.
- Actual staging handler contract: **29 pass** against clean `edac5de`; anonymous probe fixtures **2 pass**. No remote identity or cloud calls.
- Total current executions: **297 local cases passed** (243+23+29+2). TypeScript, production build and diff checks passed. Existing build warnings remain. `release:check` remains a separate blocker, not waived.
- Local Chrome existing test-session→Today browser verification passed. Fresh sign-in, physical iPhone/PWA, real A/B/C identity, remote D1/CAS/restoration and real migration are **not accepted** by these tests.

## F. Real migration readiness — NO-GO

There is **no verified recoverable production export/backup yet**, no accepted destination real-account mapping or remote restore drill, and the actual deployed source schema/UUID/freshness is not confirmed. Nothing from old v14 has been migrated.

Required sequence: verify source export completeness/recoverability → genuine A/B/C destination acceptance → approved isolated DB + generation/CAS/restore drill → user approves exact mapping and field/count preview → encrypted destination pre-copy backup → one-time copy → exact reconciliation and saved receipts. Existing source remains untouched. A nonempty destination requires separately designed conflict handling, never automatic replacement.

Cutover: agree a quiet period covering **all clients and automatic writers as well as user edits/timer commands on v14** (the app may create daily snapshots even without manual edits), export/check freshness again and compare the final source digest with the previewed package. If v14 keeps receiving writes, migration remains incomplete until an approved final-delta/conflict plan is verified; no two-way sync exists. No SQL, rollback or restore action is inferred from this document. Git rollback does not restore task data. Source-side recovery remains unproven, even when synthetic target recovery passes.

## G. Smallest next user action

1. Refresh [the local preview](http://localhost:5173/) to use Today; this local test account contains **no copied old v14 data**.
2. In the already authenticated old website, voluntarily use **偏好设置 / Settings → 数据备份 → 导出 JSON**, keep the original file on your own device/private encrypted storage, note export time and which account was logged in. Do not alter records to prepare the export. The file contains personal prose and is unencrypted; no need to paste it into chat.
3. Before processing/import, separately verify completeness/source profile, account metadata and a recoverable backup path. The UI file alone cannot satisfy these gates. If export/account verification requires interactive login, the user completes it in the old origin; no token/cookie transfer to localhost.

No source export was performed on the user's behalf. Real import remains blocked regardless of successful local tests. Engineer debugging: distinguish identity401, state503 and CAS409; inspect public error codes, never prose or credentials; run explicit local initialization if tables are absent; preserve drafts on failure; reload/review on conflict. No lease, account verification, release or privacy bypass is an accepted fix.
