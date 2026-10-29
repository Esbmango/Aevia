# ML-002 verification and activation status

Verification date: 2026-10-28 (America/New_York). Baseline: `c003d06b7425b8cf192d3b74953161546794dfe5`. Source work is split into real behavior, contextual transparency, and offline M2 commits. No M3/M4 work or Laurentina repository changes.

## Automated checks actually run

| Check | Actual result | Scope and limitation |
| --- | --- | --- |
| `npm test` | **76 passed, 0 failed** | 4 PWA contract tests + 72 behavioral/prediction tests; synthetic fixtures |
| `npx tsc --noEmit` | Passed | Static TypeScript validation |
| Sites `build-site.mjs` | Passed | Production client/Worker build; not a browser security proof |
| `npm run demo:prediction` | Passed | Both target artifacts reproduce exactly; modified deletion epoch invalidates lineage |
| `git diff --check` | Passed | Patch whitespace check |

Automated behavioral checks include AES-GCM encryption/restart, wrong-passphrase/tamper rejection, consent default-off/revocation, unavailable storage, account isolation and changes, lease invalidation, event deduplication, retention/deletion/export, mandatory trace validation, manipulated provenance/features/explanations, stale/unknown versions and future timestamps. Evaluation preflight deliberately rejects insufficient or regressed evidence. Production model candidates are rejected even if a caller asserts a favorable evaluation.

Lifecycle tests exercise persisted task execution transitions, successful action batches and locked/disabled tracking independence. Contextual tests cover task and execution-cycle scoping, corrections, deletion, consent and trace invalidation. M2 tests distinguish denominators, censor unfinished or unobserved windows, reject late ingestion, separate feature/label evidence, purge overlapping temporal labels, prevent task overlap across partitions, reject small/single-class training sets and verify test data cannot alter fitted parameters/calibration.

These are deterministic application/cryptographic tests with synthetic inputs, not a penetration test, formal proof, browser-vendor certification or compliance assessment. Cryptographic tests use Web Crypto and test storage adapters; browser/device behavior is listed separately below.

## Synthetic evaluation only

Fixed seed 17; 360 artificial tasks. These metrics do **not** estimate real-user performance or justify deployment.

| Target | Train / calibration / test | Censored | Log loss | Brier | ROC-AUC | ECE | Baseline log loss / Brier |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Start in 24 hours | 210 / 70 / 70 | 10 | 0.624279 | 0.213265 | 0.723856 | 0.068387 | 0.694333 / 0.250589 |
| Completion within 7 days, conditional on explicit start | 114 / 38 / 39 | 5 | 0.511813 | 0.165633 | 0.745562 | 0.048116 | 0.657964 / 0.230678 |

Both repeated runs match exactly; both original lineage checks pass and changed-epoch lineage checks fail. Full bin-level calibration and uncalibrated comparisons are emitted to `outputs/ml002-synthetic-evaluation.json`. Logs are in ignored `outputs/ml002-{tests,build,demo-log}.txt`. Artifacts and downloaded reports contain synthetic aggregates only.

## Browser verification: actual vs deferred

The only task used for browser mutations was the **local** task titled `SYNTHETIC · ML002 browser check`; its ordinary UI events are test actions, not real behavioral evidence. No production tasks were changed for these checks.

| Environment / workflow | Status |
| --- | --- |
| In-app browser, localhost | Created test task; started, blocked, reloaded, observed blocked state restored, resumed. Core management worked with vault locked. Local suggestion control opened privacy settings. |
| Native macOS Safari, localhost | Start/block/resume/complete/undo task actions and persisted task state were exercised with vault locked. Foreground layout rendered. |
| Full reload across server/client date boundary | Reproduced server October 29 vs client October 28 hydration mismatch; fixed heading to show local date after client load. Fresh in-app and Safari reloads showed local date without the previous hydration error. |
| Unlocked vault UI, event inspection, contextual rule/override, revoke/export/delete | **Deferred by the user**, who requested code delivery first. Prior unlock confirmations were followed by interrupted/expired sessions; they are not counted as observed end-to-end passes. Equivalent module behavior has automated coverage only. |
| Installed PWA | Existing manifest/service-worker contract tests pass. New encrypted-vault workflow in installed PWA is **not verified**. |
| Physical iPhone Safari / installed iOS PWA | **Not verified** in this run; desktop Safari is not a substitute. |
| Account switching, storage denial, corruption, passphrase recovery limitation | Automated/simulated checks; no destructive test on the user's real browser vault. |

Earlier background Safari captures had incomplete entrance-animation rendering. Only the subsequent foreground rendering was used for visual confirmation; no blank capture is evidence of a successful visual test. Browser tests do not establish absence of all external network traffic; the code has no behavioral transport adapter, external transfer is release-disabled, and tests verify that gate. Ordinary task synchronization and account identity checks still contact AETIVA.

## Remaining manual protocol

Use only the local SYNTHETIC task. The user enters the passphrase privately. After unlocking, verify the existing three explicit consents, then start/block/resume/block that task and inspect the minimized action events. Request its rule beside the task, inspect the actual count/window and rule status, reject/correct it and verify points/task state are unchanged. Navigate between sections (session retained), then reload or background (session locked); unlock and verify persisted events. Check revocation removes visible recommendations and stops new events while task operations remain usable. Export only with awareness that it creates a plaintext file. Deletion and passphrase-change UI checks require the user's explicit participation and should use disposable test data, not real history. Repeat on an actual iPhone and installed PWA before claiming those workflows verified.

## Production activation and remaining risks

- `RELEASE_CAPABILITIES.personalizedML`, `training`, and `externalTransfer` remain **false**. Prediction probabilities are **null**; synthetic training artifacts are always `productionEligible: false`. The UI may offer the existing opt-in, user-requested deterministic blockage rule, not a learned prediction.
- Real action observations do not certify continuous or cross-device coverage. Missing/unfinished outcomes are censored, never assumed failures. No population prior, real-data trainer, production model loader or automatic experiment exists.
- Local encrypted storage protects a locked stored copy, not an already compromised unlocked browser, injected script, malicious extension or stolen live session. Key-reference clearing is not provable memory zeroization. There is no passphrase recovery service.
- Retention runs when the vault is accessed; a closed/locked vault is not periodically decrypted. Exported files, backups and other devices cannot be recalled. Full old-snapshot rollback can roll back local generations; hashes are consistency checks, not independently signed attestations.
- Core task save and behavioral write are separate transactions. A locked vault or failed local write creates a recording gap without undoing the task. Deleting a task while locked cannot decrypt its local historical events; the separate history deletion control remains available.
- There is no persisted learned cache to unlearn. Derived in-memory features/traces and synthetic artifact lineage are invalidated on source/epoch/consent changes; this is not a future machine-unlearning guarantee.

Before any real-data training or production model activation: complete the deferred browser checks, define verified outcome ascertainment/coverage, secure separate training consent, maintain deletion lineage, collect suitable authorized data, pass independent held-out evaluation/calibration and review a real model registry. Unit tests alone cannot satisfy those prerequisites.
