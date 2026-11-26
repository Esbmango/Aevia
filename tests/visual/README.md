# AETIVA visual and interaction QA

A loopback-only regression harness for UI refactors and visual changes. It renders the real `Home` component tree
with the five production stylesheets against a **synthetic** in-memory backend, then checks screenshots, computed
styles, DOM structure, accessibility, pointer targets, keyboard order and key interactions.

## Safety rules

- Synthetic data only. `fixture.ts` builds a fixed account; nothing reads a real database, account, cookie or session.
- No network beyond `127.0.0.1`. The harness refuses to boot on any other host, the synthetic transport refuses
  external origins, and every test aborts and fails on any non-loopback request (`helpers.ts` → `guard`).
- No browser egress either. Chrome runs with `--no-proxy-server` and a host-resolver rule that fails every name except
  loopback, so the browser's own background requests (account lookups, updates, pings) cannot leave the machine.
- No real login, no identity provider, no telemetry; service workers are blocked.
- `/api/state` is served by the production `createTaskStateAPI` over an in-memory repository, so revision and
  conflict rules are the real ones. `/api/timer` mirrors the route's start / stop / activity semantics.
- The tooling has its own `package.json` here because the root `package.json` / `package-lock.json` are pinned by
  the release contract (`tests/behavior/beta-boundary.test.ts`). Do not move these dependencies to the root.

## Setup

```bash
npm ci                      # root app dependencies
cd tests/visual && npm ci   # @playwright/test, @axe-core/playwright, prettier
export AETIVA_QA_CHROME=/usr/bin/google-chrome   # or omit to use Playwright's bundled Chromium
```

## Running

From `tests/visual`:

```bash
npx playwright test -c playwright.config.ts                                  # everything
npx playwright test -c playwright.config.ts specs/interactions.spec.ts --project=w1280
AETIVA_UPDATE_BASELINE=1 npx playwright test -c playwright.config.ts specs/a11y.spec.ts   # rewrite JSON baselines
```

Projects: `w1280` (1280×900), `w1024` (1024×768), `w768` (768×1024), `w390` (390×844 touch). Clock fixed at
2026‑11‑25 14:00 America/New_York, locale `zh-CN`, `prefers-reduced-motion: reduce` unless a test opts out.
Screenshots compare with `maxDiffPixels: 0` and `threshold: 0`: one changed pixel of any intensity is a failure.
Chrome runs with `--disable-partial-raster`: with partial raster, the anti-aliasing of rounded corners redrawn into
existing tiles varied by a few levels under parallel load, which an exact comparison reports as a diff.

| Spec | What it checks | Baseline |
| --- | --- | --- |
| `screens.spec.ts` | 13 views + quick add, editor, delete, empty account, running timer; light and dark; 4 widths | PNG, environment-local |
| `structure.spec.ts` | normalized DOM per view (React/Radix ids stripped); Today Tab order | HTML environment-local; Tab order JSON committed |
| `styles.spec.ts` | computed styles of ~60 key selectors per theme, desktop and phone | JSON committed |
| `a11y.spec.ts` | axe WCAG 2.0/2.1/2.2 A/AA per view; fails on any **new** violation | JSON committed |
| `targets.spec.ts` | controls under 44×44 px; fails on any **new** undersized target | JSON committed |
| `interactions.spec.ts` | load, quick add, double submit, step start/complete/stuck, pause, recovery resume, complete + undo, save failure, mission claim, timer, editor, delete, theme, navigation, motion timing | assertions only |

## Screenshot and DOM baselines (regenerate-and-compare)

Font rasterization differs between machines, so PNG and DOM snapshots are **not committed**. They are generated
from the base commit in the same environment and compared there:

```bash
# 1. baseline from the base commit
git worktree add ../aetiva-base <base-sha> && (cd ../aetiva-base && npm ci && cd tests/visual && npm ci)
cp -r tests/visual/specs tests/visual/*.ts* tests/visual/*.mjs tests/visual/*.html ../aetiva-base/tests/visual/   # if the base predates this harness
cd ../aetiva-base/tests/visual && AETIVA_SCREENSHOT_DIR=work/visual/baseline/<base-sha> \
  npx playwright test -c playwright.config.ts specs/screens.spec.ts specs/structure.spec.ts --update-snapshots
# 2. copy work/visual/baseline/<base-sha> into this checkout's work/visual/baseline/, then compare the branch
AETIVA_SCREENSHOT_DIR=work/visual/baseline/<base-sha> npx playwright test -c playwright.config.ts
```

`work/` is git-ignored. Diffs and the HTML report land in `work/visual/test-results` and `work/visual/report`.
A change that is meant to alter visuals (Visual Refresh A) records a new baseline under a new label and keeps the old
one for the before/after report; a pure refactor (format, component split) must compare with **zero** pixel and DOM diff.

## Known limits

- `boot-sequence.tsx` imports a public asset with `?inline`, which Vite warns about in the harness; the boot screen is
  not screenshotted (`boot=1` renders it on demand for manual review).
- The harness does not exercise Next.js routing, server components, middleware, the service worker or install flow;
  those are covered by `npm run test:pwa` and the release tests at the root.
- Motion timing is measured, not judged: the latency test attaches numbers to the report.
