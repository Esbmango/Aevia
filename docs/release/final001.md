# FINAL-001 release candidate and daily-use acceptance

**Application release NO-GO. Personalized model activation NO-GO.** Local engineering was completed on the isolated branch feature/final001-adaptive-release. The last integrated base was 536962974ee7510a6438484f94e9f85e6cf09351, a descendant of protocol-2 commit 3dfdd9f and the Personal Beta integration branch. The implementation is fc0d04110677baebc2ab39b9cc961d2d24413a4a. The release-candidate HEAD adds the acceptance documents. No live account was read, resource provisioned, deployment made or owner data moved for this run.

## What the owner will see after an approved upgrade

1. Open Today, type a title and save. Start directly or open **把这件事变小**, adjust the steps and confirm. On a task with unfinished steps, select the one you actually want to do.
2. Use **开始这一步** or **继续这一步**. A saved current step has a persistent ID, even if another step has the same title. Completing a step updates progress. The next suggestion waits for you to start it. Complete the parent explicitly when ready.
3. Pause or choose **我卡住了**. Save a handwritten next action if useful. After reopening, check the current step and revision-current handwritten note. A historical note is marked as such. You can choose another unfinished step. Task elapsed time includes elapsed session time; it is not a measure of verified focus. The activity timer has its own start/stop controls.
4. Behavioral observation is optional. Settings → 隐私与个性化 → 本机观察准备度 shows device-local, consent-scoped evidence. Training and external transfer stay disabled. See [ML-005C and its coverage limits](../ml/ml005c-behavior.md).

## Engineering and compatibility evidence

| Area | Verification on this candidate | Outstanding |
|---|---|---|
| Execution and UX | Mac Chrome, actual app components over a loopback test transport. Fixture began at 1/3 with duplicate titles. Selected step 3, refreshed, paused, refreshed, resumed and completed it. Progress 2/3, step 2 still executable, parent open, 0 PT. Inspected at 390 CSS pixels with no horizontal overflow. | Real identity, Mac PWA and switching physical devices. |
| Vault and consent | Chrome real WebCrypto on synthetic storage origin. Reopening initially failed because a full session reload cancelled its own lease. Fresh inventory now uses TaskAccountSession.inspect on the existing lease. A reload and unlock exposed the expected prior choices. Automated account-change and ciphertext restore tests passed. | Browser storage portability, physical-device recovery and real owner passphrase availability. |
| State protocol | Historical v14/v15 readers and writers, writer 1 rejection, writer 2 acceptance, deterministic legacy IDs, account CAS, stale revision/generation, old timer/init/integration paths, duplicate acknowledgements and lost responses tested. Five local hash pins extend the prior review. | Independent preflight and protected Access/D1 acceptance. See [version pins](final001-contract.json) and [earlier compatibility review](ex-ml0011-validation.md). |
| Capacity | Existing repository/HTTP tests cover exact UTF-8 limits, source preservation on HTTP 413, enriched steps, timers/revision growth, source/restore isolation and rollback on failed batches. App request ceiling 1,048,576 bytes. Stored-state ceiling 1,032,192 bytes. | Cloudflare CPU, request volume, D1 rows and storage on the actual Free account. |
| Assistants | Local authenticated handler, receipt, scope and conflict tests. Local stdio build succeeded. Synthetic import round-trip retained all 93 activity sessions. | Owner-triggered Laurentina Work and installed iPhone Siri create against the two-account protected validation system. |
| Backup | Local independent SQLite databases verified exact owner, A/B separation, different audiences/resources, preview binding, receipt/state/generation atomicity, lost-ack recovery and stale writers. Encrypted backup file round-trip rejected wrong passphrase/tampering. Separate synthetic device Vault ciphertext reopened with the correct owner and password only. | Remote D1 recovery drill, evidence of independent resource IDs, live source hashes and isolated Vault restore on an owner's device. |

## Reproduced gates

| Command | Passed | Failed | Skipped |
|---|---:|---:|---:|
| npm test (PWA, behavioral/learning, historical release) | 4 + 272 + 14 | 0 | 0 |
| node scripts/run-staging-tests.mjs | 135 | 0 | 1 |
| node scripts/run-recovery-poc.mjs test | 23 | 0 | 0 |
| node scripts/verify-staging-contract.mjs ../release0032 (clean edac5de checkout) | 30 | 0 | 0 |
| node --test tests/staging-access.test.mjs | 2 | 0 | 0 |
| node scripts/test-export-verifier.mjs | 11 | 0 | 0 |
| node scripts/test-cpu-probe.mjs and its separate --workerd run | 14 + 1 | 0 | 0 |
| **Test executions** | **506** | **0** | **1** |

The optional independent MCP SDK 1.32.2 test was skipped. The 30 historical executions include the reviewed older backend. The local workerd compatibility date was 2026-05-22; the deployment config targets 2026-11-01. An existing concurrency test initially saw two sequential requests during crypto scheduling. Its synthetic fixture now explicitly holds the first digest at the reserved slot to exercise a genuine overlap. Production probe code was untouched.

TypeScript, npm run build, normal staging assembly, isolated validation assembly, assistant runtime build, diff checks and seeded ML-005B offline evaluation passed. Local token-pattern, private-key and sensitive-filename scans cover candidate files and reachable Git blobs. They cannot certify arbitrary secrets or ignore-list contents. The independent release command exits 1 with compatibility_review_required. Candidate hash tests do not authorize deployment. Before any live release, complete the protected rehearsal, obtain independent approval of the actual versioned compatibility delta through the project's release process, rerun the unchanged preflight and obtain the owner's exact release authorization.

## Owner-assisted device acceptance

Use only the two new origins, disposable A/B identities and SYNTHETIC titles. Record build SHA, device/app/browser version, timestamp, account alias, task/step ID suffixes, revision, generation change, progress and pass/fail. Leave tokens, private prose, cookies and local clock contents out of the record.

| Owner action | Expected observation | Status |
|---|---|---|
| Mac Chrome: create three steps with two identical titles, mark step 1 done, skip step 2 and start step 3. Refresh and close/reopen. | Same step UUID, 1/3, parent open. | Local Chrome fixture verified starting from seeded 1/3. Cloud creation and full browser close/reopen pending. |
| Samsung Chrome, then installed PWA: sign in as A, open the same item, pause, save a handwritten next action, reload and resume. Start/stop the independent timer separately. | Identical selected UUID. Paused interval does not accrue as execution. Current handwritten note wins. Task controls leave the activity timer alone. | Physical test pending. |
| iPhone Safari, then installed PWA: open as A, complete step 3, refresh and reopen. Compare Mac and Samsung. Then complete step 2 and explicitly complete the parent. | At 2/3 step 2 remains unfinished/selectable. At 3/3 parent still requires explicit completion. One reward, no duplicated interval. | Physical test pending. |
| Keep a stale edit on Samsung, commit on Mac, then submit Samsung's edit. Try a save offline, reconnect, reread and reconcile. In controlled synthetic QA discard one successful response, reread before retry. | Conflict or clearly unconfirmed save; no overwrite, repeat reward or inferred completion. | Local failure/retry, two-session and lost-ack coverage. Remote/device checks pending. |
| Switch A→B→A on web/PWA, background and reopen the Vault. Try an unlisted login. | B never sees A's data, draft, readiness or secrets; reauthentication restores only the verified account. | Synthetic coverage. Real Access/device checks pending. |
| With owner approval issue one synthetic Laurentina Work create through a drill-only profile and one Siri dictation through a duplicate shortcut pointed at source. Confirm the Siri draft, reopen it, then compare all three devices. | One task per intent, same UUID on each device; invalid/revoked credentials cannot create. | Local handler/adapter coverage. Live host, physical Siri and device sync pending. |

Store each result beside the resource/backup receipts described in the [cloud and recovery handoff](final001-cloud.md). A stopped check leaves its row pending. A new deployment, successful local test or historical staging result cannot mark that row passed.
