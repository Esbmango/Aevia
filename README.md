# AETIVA

A private Personal Life OS: Today, Timeline, and Life connect daily action to long-term goals and projects. Reward points remain independent from Momentum trends.

## Current state: 1.0.0, maintenance mode

- **Release:** v1.0.0 (2026-11-30), source `04e4349`. Visual Refresh A (Oxford Navy and Warm Ivory, new brand symbol and wordmark), the Chinese/English interface, the motion pass, and the restored launch connecting lines, page-title entrance and liquid-glass material. Details in [docs/release/CHANGELOG.md](docs/release/CHANGELOG.md) and [the release record](docs/release/release-1.0.0-2026-11-30.md).
- **Live:** Cloudflare Worker `aetiva-staging` at https://aetiva-staging.esbmango.workers.dev behind Cloudflare Access; version `979f5d35-a4ea-4639-9989-6bebcf07b240`; D1 database `aetiva-staging` (`6d84ee25-5f45-4c9c-ad4d-8d9d76c25096`); writer Protocol 2.
- **Mode:** maintenance only, meaning fixes and security updates, no new features. Personalized models, training and external data transfer stay off (`RELEASE_CAPABILITIES`).

### Release and rollback

1. `npm run release:check` must report `allowed`. A change to a protected path needs its own one-time compatibility review and floor update first (see `docs/release/`).
2. Back up: `wrangler d1 time-travel info aetiva-staging --json`, then `wrangler d1 export aetiva-staging --remote --output <file>`.
3. Build: `node scripts/build-staging-app.mjs`.
4. Deploy: `node node_modules/wrangler/bin/wrangler.js deploy --config staging/web.wrangler.json --no-bundle --keep-vars`.
5. Verify with `wrangler deployments status --name aetiva-staging`: one version at 100%, bindings and variables unchanged, anonymous requests still sent to Access.
6. Roll back with `wrangler rollback <version> --name aetiva-staging`: first `6ad673d3-e53b-4ecd-9bae-da4dbd0e48ca` (1d317fa), then `7f024ad4-038c-4105-b44e-1f7f3036b3a9` (bf835cc). Both are Protocol 2; never roll back to a Protocol 1 version. A rollback changes no data.

## Run locally

Requires Node.js 22.13 or newer. From a fresh clone:

```sh
npm run install:ci
npm run build
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0000_futuristic_magneto.sql
npm run dev
```

Run the SQL command only when initializing a fresh local database. Open the local URL printed by the development server. Keep this development server bound to localhost. GitHub stores the source; production hosting and authentication remain on Sites.

 The portable Sites preview supplies a development-only identity. Production requests require the platform's authenticated user headers; user records are isolated by that identity.

## Persistence

Cloudflare D1 stores user state with optimistic revision checks. Conflicting writes fail explicitly instead of overwriting newer changes. Daily mission templates are snapshotted by day. Amounts are separated by currency; there is no implicit FX conversion. Recurring to-dos create their next occurrence when completed. Calendar weekly repeats support multiple weekdays and an end date. Device-local preferences are not the source of record.

Generate migrations with `npm run db:generate`. For local preview, build once and apply pending SQL with Wrangler using the generated `dist/server/wrangler.json` and `.wrangler/state`. Never replay applied migrations. Sites applies production migrations during publishing.

## Structure

- `app/page.tsx`: responsive workspace and module views
- `components/life-editor.tsx`: record editors
- `lib/life.ts`: validated models, recurrence and scoring
- `app/api/state/route.ts`: authenticated load/save with revision checks
- `db/schema.ts`, `drizzle/`: persistent schema and migrations

## V1 boundaries

Manual finance entries; no bank integration or exchange-rate conversion. To-do due dates appear in-app; there are no OS push notifications. Reading/workout-to-goal automatic progress and an AI chat assistant are future additions. All primary records support editable text. Data can be exported as JSON from Settings. The current per-account save payload is limited to 2 MB and reports an error before exceeding it.

WebMCP exposes a read-only today summary and a tool to stage a new to-do editor. It never silently commits a task.

## Activity timing
Custom activities have server-timestamped start/stop sessions. One active session per account; revision checks prevent concurrent overlap. The timer survives closing the page. Weekly reports use Monday–Sunday in America/New_York, clip cross-week sessions, account for DST, and put elapsed but untracked time in Other. The current week excludes future time. Completed weeks are derived from saved sessions without requiring a notification scheduler. Legacy state saves preserve all timing data.

## Life line and linked progress
Today prioritizes tasks, events, spending, fitness, and Focus; longer-term progress follows. Timeline combines existing records, recurring events, target dates, completed actions, and time sessions in a seven-day window around any selected date. Life contains goals, projects, reading, fitness, finance, notes, and settings.

Link tasks, daily objectives, books, or workouts to a goal/project and choose a percentage contribution. Full daily completion or Bonus earns that contribution; partial completion earns reward points only. Credits are keyed by action (daily objectives also by date), so retries cannot duplicate them, and undo withdraws the credit. Target progress is the manual baseline plus contributions, capped at 100%. Historical contributions retain their amount even if the source is edited later.

Momentum compares completion counts across the latest two complete seven-day windows and shows recorded time separately. It is not a combined life score. No-data states never fabricate progress. Existing point rewards and accumulated records are retained.

The sidebar slogan is editable, with dated prior versions, restore-to-editor, and confirmed history deletion. It is saved with the account in D1. State version 2 supplies defaults for old records and rejects writes from outdated clients to avoid dropping new fields. The database schema is unchanged. The opening animation joins two rails at the center and respects reduced-motion preferences.

## Behavioral Intelligence Engine (AETIVA-ML-002)

Optional task lifecycle tracking now connects successful task saves to the encrypted device-local behavioral vault. Start, block, resume, complete and reopen are explicit actions; silence is never a failure. Collection requires an unlocked vault and current consent. Tasks, timelines and points continue working without tracking. Events omit task titles and notes, and are separate from the existing D1 task source of record.

Task rows offer a user-requested, task-scoped rule with an adjacent explanation, data provenance, reliability limitations, override controls and expandable DecisionTrace. The automatic gate validates the trace before presentation, even if audit details remain closed. Corrections never reduce points or create failure labels.

M2 adds separate start and conditional-completion interfaces, mature/censored outcome cohorts, temporal splits, deterministic logistic regression, held-out calibration and evaluation. **The trainer only accepts synthetic datasets. Production personalized inference, real-data training and behavioral data transfers remain disabled.** No trained personalized real-user model exists. No M3/M4 or Laurentina changes are included.

```sh
npm test
npx tsc --noEmit
npm run demo:behavior
npm run demo:prediction
```

The prediction demo uses explicitly synthetic fixtures and writes `outputs/ml002-synthetic-evaluation.json`. Those metrics test the pipeline, not real-user accuracy. No new dependencies are required. See [architecture and interfaces](docs/ml/architecture.md), [behavioral schema](docs/ml/behavioral-data-schema.md), [evaluation and cold-start behavior](docs/ml/model-evaluation.md), [implementation ledger](docs/ml/trusted-integration.md) and [actual verification results](docs/ml/ml002-verification.md).

### Privacy and verifiability gate

Read the [threat model](docs/ml/privacy-threat-model.md) and [DecisionTrace contract](docs/ml/decision-traces.md). In Settings → 隐私与个性化, users can create/unlock an encrypted device-local vault, control collection/personalization/rule consent, inspect/export records, revoke permissions, change the local passphrase or delete behavioral data. Optional consent defaults off; exports are explicit unencrypted downloads. No passphrase recovery service exists.

Page close, backgrounding, inactivity, identity changes and storage errors lock the session. Deletion/revocation invalidate pending writes and traces; no real features, predictions or trained models are persistently cached. Local ciphertext does not protect an already compromised unlocked browser. Retention runs on access. Exported copies, backups and other devices cannot be remotely erased. Tests are not security or compliance certification; browser-specific and manual verification limits are documented separately.
