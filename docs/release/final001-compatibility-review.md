# FINAL-001 compatibility review

**Status: approved by the owner on 2026-11-25. Preflight floor moved to 04857a1.** Reviewed by Claude Code, which did not implement the candidate (implementation: Codex). This approval does not authorize a deployment (Approval 2).

## Versions

| Role | Commit / version |
|---|---|
| Preflight floor (unchanged since 2026-11-02) | 8ca8108de258ce47026997506d599f8f6ee396d0 |
| Daily-use Worker aetiva-staging | version 3e72cc1e-d8e0-422c-a466-0fb224a3bf5a, source 864883e (2026-11-17) |
| Candidate | 04857a138afe6aa4e112404c19780d7eba489219, a descendant of 864883e and 8ca8108 |
| Daily-use D1 | aetiva-staging 6d84ee25-5f45-4c9c-ad4d-8d9d76c25096, 8 tables |

8ca8108→864883e (58 protected files) is already running in daily use under its own earlier approval. The new live delta is 864883e→04857a1: 32 protected files (+1071/−118) and staging/config.ts, handler.ts, web-worker.ts (+14/−6). staging/schema.sql, drizzle/, public/sw.js and lib/integrations/contracts.ts are unchanged. No D1 migration is required.

## Findings

1. **Persisted state** (lib/life.ts). TASK_WRITE_VERSION 1→2. Step IDs and executionClock are additive. Existing JSON parses unchanged. GET derives deterministic legacy step IDs without writing; only an authenticated CAS persists them.
2. **Writer fence.** STAGING_PROTOCOL aetiva-staging-1→2 on owner routes. A protocol-1 client gets 409 staging_client_upgrade_required. /api/state PUT rejects a lower executionRevision, same-revision progress/clock/step changes, a dropped executionClock, and ID-less plan edits of stored ID-bearing steps. Timer state is still taken from storage.
3. **Recovery.** exactState also requires validExecutionState. Backups of states with execution data are labelled p1-taskWriteVersion-2; untouched v15 states keep v15-taskWriteVersion-1 and their receipt digests. A restored running session becomes paused (blocked) with its intervals preserved. The old server cannot read a p2 backup.
4. **Integrations.** The bearer-credential create path does not check the staging protocol header; INTEGRATION_VERSION and contracts are unchanged. The client and stdio additions are opt-in through --final-validation and an exact credential name. The existing Laurentina runtime and Siri draft URL remain compatible.
5. **Drill-only surfaces.** /api/backup/export is routed only when origin is the FINAL-001 source. Config refinement binds the FINAL origins to the new namespace and excludes existing database IDs.

## Upgrade consequences (accepted, not defects)

- After deployment, open tabs/PWAs on the old client must reload; until then their writes are refused, not merged.
- Once any protocol-2 write occurs, redeploying 864883e is unsafe: its schema would drop step IDs/clocks on the next save. Recovery is fix-forward with a protocol-2 reader plus the pre-upgrade D1 backup. After the floor moves to the candidate, the preflight reports 864883e as unsafe_downgrade.
- Device-local encrypted Vaults are not in the D1 backup.

## Evidence used

Local gates on 04857a1 (2026-11-25): 448 passed, 0 failed, 1 optional skip. The earlier 506-execution run is in [final001.md](final001.md). The live drill edge returned an Access login redirect for every probed path on both hosts. 

The owner authorized a daily-use backup on 2026-11-25. D1 Time Travel bookmark 00000ae0-00000000-0000512e-2c4e00ae5f9e71c9093ba1136c7caa95 was recorded and matched the export. The SQL export is 586,059 bytes, SHA-256 bcd5db02…f50f8, stored at mode 600 in the owner's private folder outside the repo. It was restored into a new local SQLite file. Results: integrity ok, 8 tables, resource row 6d84ee25…5096, 1 account state, 4 integration credentials and 4 grants. The candidate reader accepted the state (revision 30, 578,690 bytes, 116 items, 59 todos, 94 steps) with an exact round-trip and valid execution data, and it assigned an ID to every step on read (+4,136 bytes). The local CPU p50 for the staging GET path was 14.6 ms on 864883e and 14.5 ms on the candidate, so the change adds no regression. That cost already applies to the daily-use state today and grows with its size.

## Floor change on approval

Set COMPATIBILITY_FLOOR in scripts/check-release-compatibility.mjs to the reviewed candidate commit, in a commit that touches no protected path. Then rerun `npm run release:check` unchanged.
