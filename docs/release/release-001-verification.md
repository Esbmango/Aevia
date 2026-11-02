# Release-001 verification — 2026-11-02

**Publication recommendation: HOLD.** GitHub access/code backup are resolved.
The production database recovery capability and a successful restore procedure
remain unconfirmed. No production deployment or database changes were made.

## Actual local results

| Command/check | Result |
| --- | --- |
| `npm test` | Exit 0: **133 passed, 0 failed** (4 PWA + 118 behavioral/prediction + 11 new release tests) |
| `npx tsc --noEmit` | Exit 0; no diagnostics |
| `npm run build` | Exit 0; production artifact built locally |
| `git diff --check` | Exit 0 |
| v15 app/runtime/auth/DB/dependency-lock diff | No changes from `8ca8108` |
| Pinned v14/current compatibility runner | 8 cross-version scenarios + 3 release-gate tests passed; included in full test count |
| Local original bundle | Verify, independent bare clone, full fsck and both commit-object checks passed |

Build warnings remain: Node `module.register()` deprecation, a client chunk over
500 kB, and Vinext's incomplete route classification. These were not test failures.
The clean-commit `npm run release:check` receipt and final commit identity are
recorded in the external release handoff after committing this report.

## What changed

- `scripts/check-release-compatibility.mjs`: fail-closed, read-only code-version
  gate; rejects raw v14 and unreviewed changes to protected v15 contracts.
- `scripts/test-release-compatibility.mjs`: compiles actual historical v14 and
  current sources; runs local synthetic comparisons and removes its temp source.
- `tests/release/compatibility.test.mjs`: task and encrypted Vault compatibility,
  legacy-write refusal, deletion, consent/history preservation and no transfers.
- `tests/release/gate.test.mjs`: actual pinned revisions, invalid targets, dirty
  checkouts and a synthetic descendant reverting protected persistence code.
- `package.json`: includes release tests in `npm test`; adds `release:check`.
- `docs/release/safe-upgrade-and-rollback.md` and this report: forward repair
  procedure, verified code backup, DB recovery limitations/support questions.

No new runtime feature, schema migration, framework, model or external service.

## Boundaries of this evidence

- Historical compatibility tests execute pinned v14 serializers, store and
  encryption against synthetic in-memory data. They do not access real Vaults.
- API tests use the actual state API with a synthetic repository, not hosted D1.
  Existing cases exercise accounts, CAS, retries and deletion. Timer persistence
  paths were source-audited; this is not an end-to-end hosted timer rollback test.
- No new physical iPhone Safari, installed PWA, authenticated account-switching,
  live unlocked-Vault or production-restore test was conducted in this pass.
- Default-off consents survive upgrade; retained historical data remains subject
  to existing expiry/deletion rules. Encryption does not protect an already
  compromised unlocked browser; lost passphrases/browser storage are not recovered
  by Git or a server database restore.
- The release preflight cannot prevent someone manually deploying an old artifact
  outside this workflow. A PASS is code-contract evidence, not permission to
  publish and not proof of data recoverability.

## Remaining blockers / next authorized step

1. Obtain production DB identity and platform-managed backup/recovery evidence,
   with retention, recovery point, operator procedure and verified restore test.
   Use the concrete support questions in the rollback document; no real records
   need to be pasted into this conversation.
2. Accept that post-v15 remediation must retain the v15 persistence layer. Do not
   deploy raw v14 or reset Vault data as a fallback.
3. Review prior manual-device limitations and obtain explicit production
   publication authorization only after the data recovery blocker is resolved.

The existing v14 site, users and data remain the operational production system.
