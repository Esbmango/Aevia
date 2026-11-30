# Release record: 1.0.0 on aetiva-staging (2026-11-30)

Verified from the release tool's receipts and Wrangler output on the owner's computer.

| Item | Value |
|---|---|
| Deployed | 2026-11-30 05:22 UTC, Cloudflare version `979f5d35-a4ea-4639-9989-6bebcf07b240`, 100% of traffic |
| Source | `04e43494f520010dc499fb4cc54a30ce885b3996` (tree `e10cc2a3`), reviewed candidate `a9da358d2ee0` |
| Uploaded | `index.html` and the two new bundles (`index-DQKbomMu.js`, `index-D_mRTlrr.css`); 41 other files already present, including the unchanged `sw.js` and offline files |
| Before | live `6ad673d3-e53b-4ecd-9bae-da4dbd0e48ca` (source 1d317fa) confirmed; fallback `7f024ad4-038c-4105-b44e-1f7f3036b3a9` present in the history |
| Backup | D1 Time Travel bookmark `00000c70-00000000-00005133-fc546294ebfcf786a418a68018d8aac1`; full export `~/AETIVA-backups/pre-visual-refresh-a-2026-11-30T0522Z/aetiva-staging.sql` (615,081 bytes, sha256 `a71868e191dcfff2…`) |
| After | bindings, variables and secret names identical to before (D1 `6d84ee25-…`, assets, 8 variables, `ACCESS_SUBJECTS_JSON`, `RECOVERY_SIGNING_KEY`); anonymous requests redirected to Access |
| Deploy flags | `--no-bundle --keep-vars`, Wrangler 4.92.0 from the lockfile |
| Offline cache | `aevia-offline-v5` unchanged; a browser with that service worker loads the new bundles from the network after one reload (all app assets are served `private, no-store`) |

## Tests before release

tsc; ESLint at the main baseline; behavior 284/284; release 14/14; PWA 9/9; staging, access, recovery and export suites; old and new Protocol 2 clients; CSP; offline page; visual and interaction 490 passed (threshold 0); `release:check` allowed for the final source; the source and the reviewed candidate build byte-identical.

## Known residual items

- No isolated cloud drill was run for this release; the owner accepted that risk. The Worker bundle is unchanged from the previous live versions.
- The glass material is restored on floating layers only. Content panels keep the flat layout, and the command-palette dialog keeps a solid surface for positioning.
- In the English interface, two editor prefills ("New to-do", "New exercise") are stored in English if saved.
- Accessibility follow-ups and i18n-3 remain technical debt.
- The isolated drill environment (`aetiva-final001-source`) still runs its deny-all bootstrap, and its Access policy lists the owner's own two addresses.
- Wrangler stays pinned at 4.92.0 by the lockfile.
