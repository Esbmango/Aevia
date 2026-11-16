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
