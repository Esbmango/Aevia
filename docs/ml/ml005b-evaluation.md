# ML-005B synthetic evaluation and integrated verification

Run on November 23, 2026, on the isolated feature branch. The starting commit was 3dfdd9f. The production protocol, applied database migrations and real-user data were outside this run.

## Offline experiment

Two seeded synthetic accounts, 630 exposures and 2,235 events each. Each has 50 missing and four censored outcomes. Of 252 held-out exposures, 218 met the prespecified evaluation criteria. No real user was observed.

| Account / area | Train / calibration / scored holdout | Coverage | Brier candidate / prevalence / action-only | Log loss candidate / prevalence | Calibration error raw → calibrated | Synthetic gate |
|---|---:|---:|---:|---:|---:|---|
| 1 / start | 116 / 39 / 37 | 37/42 | 0.182 / 0.241 / 0.241 | 0.550 / 0.676 | 0.029 → 0.053 | abstain |
| 1 / granularity | 112 / 35 / 35 | 35/42 | 0.109 / 0.245 / 0.198 | 0.380 / 0.683 | 0.160 → 0.220 | abstain |
| 1 / recovery | 116 / 39 / 37 | 37/42 | 0.119 / 0.256 / 0.254 | 0.403 / 0.705 | 0.079 → 0.042 | shadow eligible |
| 2 / start | 116 / 39 / 37 | 37/42 | 0.211 / 0.254 / 0.266 | 0.683 / 0.701 | 0.256 → 0.243 | shadow eligible |
| 2 / granularity | 112 / 35 / 35 | 35/42 | 0.257 / 0.243 / 0.279 | 0.717 / 0.679 | 0.203 → 0.189 | abstain |
| 2 / recovery | 116 / 39 / 37 | 37/42 | 0.145 / 0.246 / 0.245 | 0.469 / 0.685 | 0.119 → 0.183 | abstain |

The fixed-action comparator and the execution-next-v1 pointer projection made the same choices in these observed contexts. On held-out examples where a policy agreed with the logged action, the observed endpoint counts were as follows. The selected subsets differ. These fractions do not estimate the benefit of following either policy.

| Synthetic account / area | Fixed and execution-next-v1 (successes / matches) | Learned candidate (successes / matches) |
|---|---:|---:|
| 1 / start | 11/18 | 17/21 |
| 1 / granularity | 7/12 | 13/13 |
| 1 / recovery | 11/19 | 18/21 |
| 2 / start | 4/18 | 9/16 |
| 2 / granularity | 5/12 | 7/11 |
| 2 / recovery | 9/19 | 16/16 |

Training is deterministic given the declared synthetic source and trainer. The CLI includes split-specific digests, all ten calibration bins, raw and calibrated metrics, and action-only reference scores. Reordering the input reproduces the artifact; changing held-out outcomes changes the full-source digest while preserving both earlier prefix digests. Only A/recovery and B/start passed the synthetic gate. The rejected candidates remain included in the evaluation report.

## Verified locally

| Suite | Passed | Failed | Skipped |
|---|---:|---:|---:|
| npm test — PWA, behavior/prediction/learning and release compatibility | 4 + 264 + 13 | 0 | 0 |
| Staging identity, D1-style repository, CAS, capacity, restore and integrations on disposable local storage | 132 | 0 | 1 |
| Recovery POC and migration | 23 | 0 | 0 |
| Pinned Release-003.2 backend and client contracts | 30 | 0 | 0 |
| Staging Access checks, offline export verifier, CPU probe units and local workerd smoke | 2 + 11 + 14 + 1 | 0 | 0 |

Total across these suite executions: 494 passed, 0 failed, 1 skipped. The 30 historical executions include tests run specifically against edac5de. The skipped test requires the optional independent MCP SDK 1.32.2. TypeScript, both application builds and git diff --check passed. The workerd smoke was initially blocked by sandbox loopback EPERM; it passed with local-loopback permission. Its local compatibility date is 2026-05-22. It provides no remote CPU measurement.

The verified baseline had 417 passes, one failing v15 freeze assertion and one skip in the core suite group. The same group now has 436 passes and one skip. A new red regression reproduced a stale pre-start step write (200 instead of 409). During repair, rejecting legitimate legacy ID materialization was caught and fixed. TypeScript initially observed partially extracted historic source trees during concurrent checks; the historical harnesses now build outside the project scan and both reran successfully alongside type-checking.

Actual Mac Chrome, synthetic identity and local storage transport: created a task, selected step 3 past a duplicate-titled step 2, started it, reloaded, observed the same current step, injected one save failure, retried, and observed 2/3 steps done with step 2 still available and the parent open. A separate transport test used three independent clients against the same disposable database for cross-device handoff, stale conflicting saves, lost acknowledgment, timer consistency and explicit parent completion.

## Decisions

- Application release: **NO-GO**. Local protocol checks are green. The existing release preflight still requires compatibility review. A protected synthetic live D1 restore with verified bindings, current Access identities, Workers Free limits and actual multi-device/PWA handoff needs separate authorization and acceptance. Near-limit legacy states may no longer fit after stable IDs; preflight enriched byte size and preserve the source on 413. A downgrade to the old writer/server pair can destroy enhanced state.
- Personalized model activation: **NO-GO**. The experiment uses only synthetic action assignment and explicitly observed outcomes. There is no verified real assignment/consent pipeline, deleted-data lineage across deployed artifacts, held-out calibration on real users or evidence of benefit. Production remains on deterministic rules.

See the [compatibility and physical-device checklist](../release/ex-ml0011-validation.md) for test targets, permissions and the forward-repair procedure. See the [dataset and policy contract](ml005b-execution-learning.md) for reproduction and interpretation.
