# Phase 0 — QA baseline (UI refresh programme)

Base: `346faf4` ("Move release compatibility floor to reviewed FINAL-001 candidate") on `main`.
Work branch: `test/phase0-baseline`. Harness and procedure: `tests/visual/README.md`.

## Environment

| | |
| --- | --- |
| Runtime | Node 22, Next.js 16 on vinext 1.0.0‑beta.5, Vite 8, React 19.2.6, TypeScript 5 |
| QA tooling (isolated `tests/visual/package.json`) | @playwright/test 1.65.1, @axe-core/playwright 4.14.0, prettier 3.10.1 |
| Browser | system Chrome (`AETIVA_QA_CHROME`), DPR 1, `--font-render-hinting=none` |
| Data | synthetic fixture only; loopback server; external requests aborted and fail the test |

Root `package.json` / `package-lock.json` are unchanged (pinned by `beta-boundary.test.ts`).

## Existing suites at base

| Suite | Result |
| --- | --- |
| `node --test tests/pwa.test.mjs` | 4 / 4 |
| `npm run test:behavior` | 271 / 272 — **pre-existing** failure: *protocol 2 review pins exactly the six authorized deltas…* (the release gate sees `scripts/check-release-compatibility.mjs` changed in `346faf4`; its compatibility review awaits owner approval). Not touched by this programme. |
| `npm run test:release` | 14 / 14 |
| `npx tsc --noEmit` | clean |
| `npm run lint` | 28 errors, 30 warnings (pre-existing; count is tracked, must not grow) |
| `npm run build` | OK |

## New baselines

| Baseline | Scope | Stored |
| --- | --- | --- |
| Screenshots | 13 views + quick add, editor, delete, empty account, running timer × light/dark × 1280/1024/768/390 = 144 | `work/visual/baseline/346faf4` (env-local, 24 MB) |
| Normalized DOM | 13 views × light/dark × 1280/390 = 52 | same |
| Computed styles | ~60 selectors × light/dark × 1280/390 | `tests/visual/baseline/computed-styles` |
| axe WCAG 2.x A/AA | 14 screens × light/dark × 1280/390 | `tests/visual/baseline/axe` |
| Targets < 44 px | 13 views × 1280/390 | `tests/visual/baseline/targets` |
| Keyboard order | first 45 Tab stops on Today | `tests/visual/baseline/keyboard` |

Determinism: the full suite (299 tests, 189 project-filtered skips) passed twice in a row against the fresh baseline
with `maxDiffPixels: 0`.

### Known accessibility findings at base (node counts across all sampled screens)

| Rule | Impact | Nodes |
| --- | --- | --- |
| color-contrast | serious | 74 |
| select-name | critical | 52 |
| aria-progressbar-name | serious | 44 |
| label-content-name-mismatch | serious | 26 |

Targets under 44 × 44 px: 496 sampled instances (284 desktop, 212 phone); 2 are under the WCAG 2.5.8 24 px floor.
These are recorded, not fixed, in Phase 0. Later phases may only reduce them.

## Interaction coverage (`interactions.spec.ts`, 16 tests)

Load reads only identity + state; quick task (Enter, slow-save double submit); step start → complete → stuck; pause
→ recovery editor; saved recovery checkpoint → resume; checkbox complete → points → undo; save failure (no false
completion, stored revision unchanged); daily mission claim / undo; activity timer start / stop independent of tasks;
editor save; delete cancel / confirm; theme setting; every view reachable without extra reads; motion timing
(current navigation leaving delay ≥ 150 ms recorded; reduced motion has none).

## Limits

- The harness renders `Home` directly; Next.js routing, the service worker and install flow stay covered by the root
  PWA and release suites.
- `boot-sequence.tsx` uses `?inline` public-asset imports that Vite warns about in the harness; boot is not screenshotted.

## Rollback

Phase 0 only adds files under `tests/visual/`, `docs/qa/` and one `exclude` entry in `tsconfig.json`.
Revert the Phase 0 commit to remove it; no application code or data is affected.
