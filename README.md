# LaVita

Private personal workspace for daily missions, tasks, calendar events, quarterly goals, books, workout plans and logs, finances, and notes.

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
