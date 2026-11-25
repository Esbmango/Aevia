# AETIVA engineering handbook

AETIVA is a private Personal Life OS (Today, Timeline, Life). It is in its **daily-use validation period**: core feature development is frozen; work is maintenance (UI/UX, mobile, accessibility, bugs, performance, existing integrations, targeted regression tests, releases). Reduce real user friction; do not add theoretical features. Major architecture changes or new ML capabilities need explicit product approval.

This file is the entry point. It links to the detailed records in `docs/` instead of repeating them. Codex reads `AGENTS.md`; keep it consistent with this file.

## Release baseline

Verify these against GitHub and Cloudflare before relying on them; they go stale with every release.

| Item | Value | Verified |
|---|---|---|
| GitHub `main` | `bf835cc` (compatibility floor moved to FINAL-001 candidate `04857a1`) | 2026-11-25, `git rev-parse origin/main` |
| Daily-use origin | https://aetiva-staging.esbmango.workers.dev/ (Worker `aetiva-staging`, Access-protected) | 2026-11-25, anonymous request redirects to Cloudflare Access login |
| Live Worker version | `7f024ad4…` per owner handover. Last version recorded in repo docs is `3e72cc1e…` (source `864883e`) | Pending: confirm with `wrangler deployments list --name aetiva-staging` |
| Daily-use D1 | `aetiva-staging` `6d84ee25-5f45-4c9c-ad4d-8d9d76c25096` | From `staging/web.wrangler.json` |
| Task writer protocol | 2 (`TASK_WRITE_VERSION` in `lib/life.ts`, `STAGING_PROTOCOL` in `lib/staging-connection.ts`) | Code on `main` |
| Live smoke-test acceptance | Pending (see "Outstanding issues") | |
| Real personalized ML | Disabled (`RELEASE_CAPABILITIES` in `lib/behavior/audit.ts`: all false) | Code on `main` |

## Architecture

- **Frontend**: React 19 + Next-compatible app built with vinext/Vite. `app/page.tsx` is the workspace; `components/` holds views and editors (`components/ui` is shadcn); `app/styles/` and `app/design-system.css` hold the brand tokens. Preserve the existing AETIVA brand and design language.
- **Domain logic**: `lib/life.ts` (validated models, recurrence, scoring, `TASK_WRITE_VERSION`), `lib/task-session.ts` and `lib/task-state-api.ts` (account-scoped session and CAS writes), `lib/execution-loop.ts`, `lib/adaptive-execution.ts`.
- **Daily-use backend** (`staging/`): Cloudflare Worker `staging/web-worker.ts` runs before every asset, verifies the Cloudflare Access JWT (`staging/access.ts`) and forwards an allowlist of API paths to `staging/worker.ts` → `staging/handler.ts` → `staging/repository.ts` on D1. Schema: `staging/schema.sql`, `staging/integrations/schema.sql`. Config: `staging/web.wrangler.json`, `staging/config.ts`.
- **Integrations**: scoped task-create API for Laurentina and Siri (`lib/integrations/`, `staging/integrations/`, `integrations/`). See [universal assistants](docs/integrations/universal-assistants.md) and [mobile quickstart](docs/integrations/mobile-quickstart-zh.md).
- **Behavioral/ML** (`lib/behavior`, `lib/learning`, `lib/prediction`, `lib/intelligence`): encrypted device-local Vault, consent, DecisionTrace. Synthetic-only training. See [ML architecture](docs/ml/architecture.md), [privacy threat model](docs/ml/privacy-threat-model.md), [intelligence handoff](docs/intelligence/engineer-handoff.md).
- **Legacy**: `app/api/*`, `db/`, `drizzle/`, `.openai/hosting.json` belong to the original Sites v14 deployment. They are protected paths; do not change them casually.

## Commands

Node ≥ 22.13. Install with `npm run install:ci`.

| Purpose | Command |
|---|---|
| Unit, behavior and historical release tests | `npm test` (needs full Git history: `git fetch --unshallow` or `--depth=1000`) |
| Daily-use backend tests (local SQLite, synthetic) | `node scripts/run-staging-tests.mjs` |
| Types | `npx tsc --noEmit` |
| Release preflight (read-only) | `npm run release:check` |
| Other gates | `node --test tests/staging-access.test.mjs`, `node scripts/run-recovery-poc.mjs test`, `node scripts/test-export-verifier.mjs` |
| Local dev | `npm run dev` (bind to localhost only) |
| Build daily-use bundle | `node scripts/build-staging-app.mjs` (outputs to ignored `work/staging-app`) |
| Deploy (**owner approval required**) | `node node_modules/wrangler/bin/wrangler.js deploy --config staging/web.wrangler.json --no-bundle --keep-vars` |
| Read back deployment | `node node_modules/wrangler/bin/wrangler.js deployments list --name aetiva-staging --json` |

Use targeted tests for the area you change, then the full gates above before a release. The full list of release gates and their last counts is in [FINAL-001](docs/release/final001.md#reproduced-gates).

## Security boundaries (non-negotiable)

- Preserve account isolation, encryption, consent and privacy controls. Every API request is authenticated by Access JWT and checked for resource, generation, identity and revision CAS.
- Never bypass the release gate (`scripts/check-release-compatibility.mjs`). A change under its `PROTECTED_PATHS` needs a compatibility review before the floor moves. See [safe upgrade and rollback](docs/release/safe-upgrade-and-rollback.md) and [FINAL-001 compatibility review](docs/release/final001-compatibility-review.md).
- Never downgrade protocol-2 task data or redeploy a protocol-1 writer (e.g. `864883e`). Recovery is fix-forward with a protocol-2 reader plus a D1 backup.
- Explicit owner approval is required for: production/daily-use deployments, D1 migrations or SQL writes, authentication/Access changes, destructive operations, data restores.
- Credentials, backups and private data stay outside Git (`work/`, `outputs/`, `.wrangler/`, `.env*` are ignored). Use synthetic data in tests and evidence.
- Real ML training, personalized model activation and external behavioral data transfer stay disabled until separately authorized.

## Backup procedure

Before any approved deployment or migration of the daily-use database:

1. Record a D1 Time Travel bookmark for `aetiva-staging` (dashboard or Wrangler).
2. Export with `wrangler d1 export aetiva-staging --remote --config staging/web.wrangler.json --output <private path outside repo>`, store at mode 600 with its SHA-256.
3. Restore the export into a fresh local SQLite file and check integrity, table count, resource row and that the current reader accepts the state.

Last done 2026-11-25 (bookmark and results in the [compatibility review](docs/release/final001-compatibility-review.md#evidence-used)); files live in the owner's `~/AETIVA-backups/`. Device Vaults are not in D1 backups. Full recovery design: [cloud and recovery handoff](docs/release/final001-cloud.md).

## Working practices

- Canonical working copy: one clone of `Esbmango/Aevia` on `main`, using short-lived feature branches. Avoid new worktrees unless a task truly needs isolation.
- Small, focused, reversible changes; one meaningful change per commit with a clear message. Docs-only changes go through a PR.
- No new dependencies without written justification.
- Do not expand a small fix into a sprint or redesign working systems.
- Keep `main` synchronized with approved releases; record each release and its live Worker version in `docs/release/`.

## Outstanding issues

- **Live smoke-test acceptance** on the daily-use origin is not complete. The owner device checklist is in [FINAL-001](docs/release/final001.md#owner-assisted-device-acceptance).
- **`npm test` fails 1 test on `main`**: `tests/behavior/beta-boundary.test.ts` ("protocol 2 review pins…") still pins `scripts/check-release-compatibility.mjs` to its earlier content, but `bf835cc` changed `COMPATIBILITY_FLOOR` in that file. The pin needs a reviewed update.
- Physical-device checks (Samsung/iPhone PWA, A/B account switching, Siri, Laurentina) and the remote D1 recovery drill are still pending per [FINAL-001](docs/release/final001.md).
- V1 product limits (no bank sync, no FX conversion, no OS push notifications, 2 MB save payload) are listed in the [README](README.md#v1-boundaries).
