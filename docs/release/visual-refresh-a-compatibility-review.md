# Visual Refresh A compatibility review

**Status: approved by the owner on 2026-11-27 for this exact candidate only. Preflight floor moved from 04857a1 to the candidate below.** This approval does not authorize a merge, a deployment of any environment, or any database change; those need their own approval.

## Scope of the approval

- One-time and bound to a single candidate: commit `22d87666e31ae96099ff0aedd28f28cd7c2afdb7`, tree `a0f91027e94daf5d019c551a30319b096aab7c6a`.
- Not a permanent exemption. `PROTECTED_PATHS` is unchanged and no path is added to any allow list. Any later change to a protected path fails `npm run release:check` again until it has its own review.
- The floor move is recorded in a separate release-metadata commit, a child of the candidate. That commit changes only `COMPATIBILITY_FLOOR`, the matching Protocol 2 contract entry and this file; it touches no protected path and no product runtime code. It is not referenced from the candidate, so nothing is self-referential.

## Versions

| Role | Commit / version |
|---|---|
| Previous floor (FINAL-001, approved 2026-11-25) | 04857a138afe6aa4e112404c19780d7eba489219 |
| main | 346faf4329d4, same tree as bf835cc |
| Daily-use Worker aetiva-staging | owner record: version 7f024ad4 from bf835cc, Protocol 2, 100% (2026-11-25). Version ID read-back pending; see [the release record](final001-daily-use-release-2026-11-25.md) |
| Candidate | 22d87666e31ae96099ff0aedd28f28cd7c2afdb7 (descendant of 346faf4 and 04857a1) |
| Worker bundle | 04aecef0e42f… for 04857a1, 346faf4, the candidate and the live code (byte-identical) |
| Daily-use D1 | aetiva-staging 6d84ee25-5f45-4c9c-ad4d-8d9d76c25096 (no schema or format change in this candidate) |

## Protected delta

main → candidate changes 211 files, 57 of them under `PROTECTED_PATHS` (the list `release:check` prints). Every file is classified in the per-file checklist delivered with this review. Unchanged against main: `db/`, `drizzle/`, `staging/` server code and schema, the protocol constants, `lib/task-state-api.ts`, `lib/life.ts`, `lib/life-os.ts`, `package-lock.json`, `vite.config.ts`, `scripts/run-framework.mjs`, and `lib/behavior`, `lib/learning`, `lib/prediction`, `lib/intelligence`. Under `lib/` only `theme.ts`, `appearance.ts` (deleted) and `i18n/*` change.

## Findings

1. **Persisted data.** No change to the task state format, revisions, the writer protocol or the Worker. Old and new Protocol 2 clients write the same format (mixed-client test passes; the compiled staging modules of bf835cc and the candidate are byte-identical).
2. **Writers in app/page.tsx.** Compared token by token after removing `tr()` wrappers, these are identical to main: save, load, timerCommand, saveEditor, saveRecovery, saveDecomposition, remove, register, startWorkout, restoreNavigation, add. saveExecution, executeTask, createTodayTask, readTaskInventory and upsert differ only in parentheses. Item actions and the day schedule were moved into components.
3. **Completion feedback (toggleTask).** The display-only exit row is rendered only when the saved state confirms the task is done and the row has left the list, so it appears after a successful save and never on a failed one. Its animation lasts the approved 600 ms, and since 22d8766 the row is removed on its own `animationend`. Before that fix a 700 ms timer, started when the save resolved rather than at the row's first frame, could remove the row mid-fade on slow rendering (372–669 ms on screen in the harness). A 2 s timer remains only as a fallback when no animation event arrives. A failed save clears the row at once. The checkbox is controlled by the saved state, so it never shows an unsaved tick. Reduced motion shows no exit row. The save call, its arguments and its timing are unchanged.
4. **Navigation.** The 180 ms leave transition was removed; views switch immediately.
5. **Device-only preferences.** New localStorage keys `aetiva-locale` (`en` / `zh-CN`) and `aetiva-hint-quick-task-v1` (`seen`). Both are wrapped in try/catch, not synced, not exported and hold no account data.
6. **PWA.** Cache `aevia-offline-v5` holds only `/offline.html` and `/offline.js`. Install is all-or-nothing: if a write fails, only the cache this install created is deleted, so the active version and unrelated caches are untouched. Offline assets are read only from this version's cache. Only an exact same-origin `GET /offline.js` is intercepted; API, auth, POST, RSC and third-party requests are not, and no account data is cached. CSP stays `script-src 'self'`.
7. **Copy.** The zh/en privacy, authorization and data-transfer strings agree in meaning. f8d7d8f changes the English Vault sentence from "never synced" to "not automatically synced", matching the Chinese.
8. **Capabilities.** `RELEASE_CAPABILITIES` stays `{personalizedML: false, training: false, externalTransfer: false}`.

## Accepted trade-offs (not defects)

- **English prefills.** With the interface in English, two editor prefills are in English: the assistant tool opens the to-do editor with the title "New to-do" (saved only if the user saves it), and "Add exercise" in the workout editor names the row "New exercise". If saved, that text is stored as typed. New-account default data and the data schema are unchanged, and data saved in either language reads in both.
- `aetiva-locale` is per browser, so accounts sharing one browser share the interface language.
- Rolling back to 7f024ad4 restores the old offline page, which under the Worker CSP shows Chinese only and needs a manual reload instead of the Reconnect button. No data effect.

## Evidence used

Local gates on the candidate 22d8766 (2026-11-27), synthetic data only:

| Gate | Result |
|---|---|
| tsc | pass |
| ESLint | 58 findings (28 errors, 30 warnings), the same set as main; none new or replaced |
| behavior / release / PWA | 284/284 · 14/14 · 9/9 |
| release:check | compatibility_review_required, the same 57 protected paths as RC 7aafc98 (expected before this review) |
| staging / access / recovery / export | 135 pass + 1 skip · 2/2 · 23/23 · 11/11 |
| Old and new Protocol 2 clients (bf835cc + candidate) | 2/2; compiled staging modules byte-identical |
| Visual / interaction (threshold 0) | 484 passed, 260 skipped; screenshot references unchanged |
| Completion exit row, harness at 1x/4x/6x CPU | animation 600 ms, ran to its end before removal at every rate; failed save: no exit row, no tick |
| CSP smoke on the built bundle | 0 violations |
| Offline page under Worker headers | 11 scenarios: fresh v5 zh/en light/dark, saved preferences, v3/v4 → v5, v5 → v4/v3 |
| Worker bundle / restore bundle | 04aecef0e42f… (same as live) / 926336bc87f2… |
| Capabilities | RELEASE_CAPABILITIES all false; ML and data paths unchanged against main |

The full main → candidate patch reproduces the candidate tree exactly (a0f9102).

## Floor change on approval

In the metadata commit: set `COMPATIBILITY_FLOOR` in `scripts/check-release-compatibility.mjs` to the candidate; in `docs/release/ex-ml0011-contract.json` update that file's `sha256`, `floor.to`, `approval` and `reason`, keeping `previousSha256`, `floor.from` and every other constraint; add this file. Then rerun `npm run release:check`, behavior, release, PWA, tsc and the staging build unchanged, and confirm the runtime build output of the metadata commit is byte-identical to the candidate's.
