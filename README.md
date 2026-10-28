# Aevia

A private Personal Life OS: Today, Timeline, and Life connect daily action to long-term goals and projects. Reward points remain independent from Momentum trends.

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

## Behavioral Intelligence Engine (AETIVA-ML-001)

Milestone 1 supplies an optional, local-first behavioral event foundation in `lib/behavior`: strict versioned events, account-scoped persistence, point-in-time observations, opt-in settings, retention and deletion. It does **not yet collect task actions from the UI**, train a model, predict outcomes or call an LLM. The mandatory privacy extension adds only a small explicit-request rule with verifiable explanations. AETIVA remains independently functional.

Run `npm test` for existing PWA and new foundation checks, `npm run test:behavior` for the focused suite, and `npm run demo:behavior` for an explicitly synthetic offline demonstration. No new dependencies are required. The demo simulates persistence in memory; the browser adapter now encrypts localStorage snapshots with a user-held passphrase and Web Locks, with no remote fallback.

See [architecture and interfaces](docs/ml/architecture.md), [behavioral schema](docs/ml/behavioral-data-schema.md), [evaluation and cold-start boundaries](docs/ml/model-evaluation.md), and [milestone plan](docs/ml/implementation-plan.md). Behavioral data is device-local and separate from the existing D1 task source of record. Settings now includes authenticated local-vault controls and purpose-specific consent; collection defaults off. Automatic task-action integration remains deferred.


### Privacy and verifiability gate

Before M2 training, read the [threat model and M1 gaps](docs/ml/privacy-threat-model.md), [DecisionTrace contract](docs/ml/decision-traces.md) and [verification matrix](docs/ml/privacy-verification.md). Learned predictions, training and external behavioral transfers are release-disabled. Known rules must pass consent, identity, time, provenance, feature, output and explanation validation; failures produce a no-action fallback.

In Settings → 隐私与个性化, users can create/unlock an encrypted device-local vault, control collection/personalization/rule consent, inspect/export records, override a suggestion, revoke permissions, change the local passphrase or delete behavioral data. Exports are explicitly unencrypted downloads. Ordinary task management works while this subsystem is locked or disabled. Encryption does not defeat XSS/unlocked-device access, retention runs on access, and passing tests is not a security/compliance certification.
