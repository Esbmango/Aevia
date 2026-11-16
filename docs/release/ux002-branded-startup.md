# UX-002 — readiness-driven branded startup

## Reused design and actual loading boundary

- Original `BootSequence` in `components/aevia-system.tsx` (history includes
  `c183467`) used `boot-left`/`boot-right`, the central Brand and two joining
  progress segments. It is now in `components/boot-sequence.tsx`, re-exported
  through the old module. Approved `aetiva-symbol.svg` / `aetiva-wordmark.svg`
  and the existing rail/node/fade CSS are reused, without redesigning assets.
- One stable BootSequence is owned by StagingWorkspace, spanning origin check,
  `/api/session`, and the actual TaskAccountSession snapshot hydration. A
  presentation callback reports pending/error; it does not grant authentication
  or change the original private-content boundary or request authorization.
- Initial standalone WorkspaceLoading surfaces are suppressed. Initialization
  confirmation, genuine errors and sign-in actions still use clear accessible
  UI. They stop the animation rather than loop forever.
- Removed the old one-second elapsed gate. Ready immediately starts the exit;
  the 180ms timer only removes an already non-interactive fading overlay. It
  never gates task readiness. A completed document does not replay the animation
  on foreground/navigation/account recovery. Reduced motion keeps static brand
  markup during loading and removes it immediately on readiness.

## Splash, appearance and resource limits

- Manifest remains standalone, start URL `/`, AETIVA name/icons, charcoal
  `#1D1C1A` theme/background. Android's system-generated splash cannot be
  replaced by webpage animation, nor can its exact icon geometry be guaranteed.
  The app uses the same centered symbol family and charcoal initial background.
- `staging/web/index.html` supplies the charcoal first frame before JS/CSS.
  Entry JS restores only the existing device appearance hint before React,
  defaulting to dark if unavailable. Server settings remain authoritative
  after the authenticated snapshot arrives. A remembered light theme is honored;
  Android's fixed manifest splash may still be dark before that transition.
- Brand placement was corrected to center the Symbol over the Wordmark; it is
  96 CSS pixels in the app, not a promise about OS-rendered icon dimensions.
- No new dependency/provider/media asset; existing SVG masks are reused.
  The existing Service Worker/offline-only cache and private no-store APIs
  are unchanged. No background force reload of a user's open draft is added.

## Actual verification before deployment

- Two new regressions failed before repair (old elapsed gate / no root boot).
- `npm test`: 4 PWA +239 behavior/etc +12 release compatibility =255 passed.
- Staging tests:46 passed. Total301, no failures. TypeScript, production build,
  staging app build and diff check passed; existing chunk-size warning remains.
- Actual Mac Chrome with loopback SYNTHETIC transport: initial suspended
  session, explicit initialization, refresh with suspended identity, readiness,
  503 failure/retry, simulated401 expiry, recovery, Today/Timeline/Life navigation.
  During suspended loading: exactly one active brand surface, no connection
  heading and no private Today. After readiness/recovery/navigation: no active
  boot surface. No fake/real-user data was sent to an AI provider.
- 390×844 desktop simulation: width/scrollWidth390, symbol center195, matching
  page center195; dark background observed as rgb(29,28,26). Light/dark screenshots
  saved outside Git under `outputs/ux002`. These are not Android device tests.
- UX-001 event scheduling tests remain green. An additional native-window loop
  could not complete because the automation could not find the claimed window;
  no new10-switch/PWA pass is claimed. Mac installed PWA attachment also failed
  despite verifying its installed shortcut targets this staging URL.

## Deployment / manual handoff

Only existing aetiva-staging app/assets may be updated. Backend bundle hash
remains `ad47fd7a1e201835b4b50cfd2425bf60818fa403a1e94e0f155bc4ed6e880c1a`.
No D1/SQL, Access, secret, Vault, task protocol, JSON import/export or ML change.
Pre-update live rollback point: `5b24b741-6fdb-444a-88ae-558b711ebabd`.

Manual device checklist: Mac PWA and physical Android cold-open; warm return
without replay; refresh; reduced-motion OS preference; light/dark preference;
slow/offline transition and retry; real Access expiry and reauthentication.
OS splash timing/geometry and actual device performance remain unverified.
Platform reference: https://web.dev/learn/pwa/web-app-manifest

## First live pass and first-frame repair

Initial UX-002 deployment `073d8912-36ca-4f7b-a443-2dcc531f2cd1` loaded the
new boot → authenticated/synced Today, no connection heading, and no active boot
after readiness or navigation. Remote DB/namespace/issuer/AUD and two secret
bindings matched the UX-001 baseline. No data/Access settings were changed.

A live cold-reload screenshot exposed a possible SVG-loading gap: CSS masks still
needed their own authenticated requests. BootSequence now imports the exact
approved SVG files with Vite's built-in `?inline` asset support. Only boot masks
use embedded data URLs, already permitted by the existing CSP. No delay or new
asset/provider was added. Actual synthetic browser CSS inspection confirms both
masks are `data:image/svg+xml`; the initial brand no longer needs those two
requests. The rest of the app's Brand/resource behavior is unchanged.

After that bounded change, all255 npm tests, TypeScript and both production/app
builds passed again. Backend hash and prior46 staging integration tests remain
unchanged. `release:check` still reports `compatibility_review_required`; no
production gate was modified or described as GO.

Final code: `cf42f0e` (includes `88a0942`). Final live version:
`241da3b3-cb38-42e5-9dfc-0d79ae09b188`.
Final binding readback passed against the same DB, namespace, issuer/AUD and
secret names. Live reload confirmed both boot masks use embedded SVG data URLs,
then reaches authenticated/synced Today with zero active boot/connection pages.
Loaded live JS: `/assets/index-BfOGAjw3.js`. No actual user data was imported,
exported, edited or used as a test fixture. No remote SQL was executed.
