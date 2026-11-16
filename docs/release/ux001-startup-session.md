# UX-001 — startup, account scheduling and brand repair

## Cause and bounded changes

- `components/task-account-boundary.tsx` previously called `suspend()` on blur,
  hide, focus and visibility restoration, aborting active request leases and
  concealing an already verified workspace on ordinary window switches.
- `lib/account-revalidation.ts` now schedules existing `TaskAccountSession.verify`
  at most once per minute, deduplicates overlapping foreground checks, skips
  hidden tabs and forces a check on BFCache restoration. Blur does not invalidate
  identity. Actual identity/network failures and account changes still use the
  existing fail-closed session/epoch/abort behavior. Every writer still performs
  its original fresh authenticated checks. No identity/JWT is locally cached.
- `scripts/build-staging-app.mjs` omitted `public/branding`, leaving the CSS SVG
  masks unavailable remotely. It now copies the approved assets; symbol and
  wordmark build hashes match their sources. No logo was redesigned.
- Staging disables the extra minimum-one-second `BootSequence`; origin,
  identity and task loading use one consistent data-free loading component.
  Private content remains hidden until the original verified load succeeds.
- The persistent top test banner moves into Settings → 数据与隐私. Sidebar
  uses Symbol + Wordmark without tagline; small screens also show the wordmark.

## Actual local verification

- Before repair: 2 added regressions failed (forced suspension / omitted assets).
- `npm test`: 4 PWA + 234 behavior/prediction/intelligence/learning + 12 release
  compatibility tests passed (250 total).
- `node scripts/run-staging-tests.mjs`: 46 passed, including import, JWT,
  account isolation, CAS, generation and transaction-failure regressions.
- `npx tsc --noEmit`, `npm run build`, staging app build and `git diff --check`
  passed. Existing >500kB JS chunk warning remains; no benchmark claims.
- Real Mac Chrome, local SYNTHETIC staging components: 10 actual window
  switches preserved visible Today and an unsaved draft. Today/Timeline/Life
  navigation completed without full account loading; synthetic A→B concealed
  A and required B's explicit initialization. Settings privacy notice visible.
- 390×844 desktop viewport: scroll width 390, no horizontal overflow; wordmark
  visible. Light theme symbol computed as Cobalt #205FDF, no sidebar tagline.
  This is responsive simulation, not Android/iPhone/PWA device acceptance.
- Existing manifest, Service Worker, JSON import/export, Task Core, database
  schema, TaskAccountSession, Vault and Access configuration are unchanged.
  SW still caches only the data-free offline page; navigations/API use network.

## Release scope and handoff

Only the existing `aetiva-staging` UI/assets version is authorized. No SQL,
data migration/reset, secret rotation, Access changes or other Worker updates.
Pre-change live version: `16455d8e-c19c-4fcc-9e0a-3e88f7a36dbc`.
Rollback means restoring that app version, not restoring/deleting database data.
Production Sites v14/release gate remain independent and unchanged.

Mac installed PWA, physical Android cold/warm start and physical iPhone remain
manual acceptance. Access expiry must still authenticate normally; this change
does not extend credentials or hide actual errors. The existing one-minute
background interval is UI scheduling, not a server authorization cache.

## Deployed and read back (2026-11-15, New York)

- Code commit `dadaaee71a971a491388a578fb9f77d605810700` deployed with the
  existing `staging/web.wrangler.json`, no bundle/reconfiguration/SQL step.
- Live Worker version: `5b24b741-6fdb-444a-88ae-558b711ebabd` (version 9).
  Readback confirms original DB UUID, namespace, issuer/AUD and both secret
  bindings unchanged. No secret values were read, reset or printed.
- Live signed-in Chrome loads `/assets/index-1Ix9Cyi7.js`, displays synced Today,
  has no boot overlay/banner/tagline, and renders the actual approved SVG masks.
  Desktop symbol/wordmark screenshot saved outside Git under `outputs/ux001`.
- Live Today/Timeline/Life navigation passed without an account loading page.
  Live 390px viewport has width/scrollWidth 390 and a visible wordmark.
  Settings → 数据与隐私 is visible; existing 导入 JSON / Import JSON and
  导出 JSON controls remain. No live task writes/imports/exports were performed
  by the verification actions, and no source JSON was read.
- Anonymous curl GET redirects (302) to the existing Access team host; a Python
  HTTP client received 403. Neither reached application content. No credential
  or redirect query was recorded. This does not replace actual device testing.
- `release:check` remains `compatibility_review_required`; it was not altered
  or represented as a production GO. This was the expressly authorized update
  of the already running isolated staging app, not a Sites v14 release.
- The 10 real Mac window switches above were performed against local synthetic
  data using the actual app components. A repeat live native-window attempt was
  unavailable in the computer-use tool; it is not counted as a live/PWA pass.
