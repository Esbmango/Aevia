<div align="center">

# AETIVA

### Personal Adaptive Life System

**Make starting easier. Make progress visible. Make restarting possible.**

A private Life OS connecting daily action, long-term goals, and behavioral intelligence.

[![Release](https://img.shields.io/badge/release-v1.0.0-14283F?style=flat-square)](https://github.com/Esbmango/Aevia/releases/tag/v1.0.0)
![Status](https://img.shields.io/badge/status-maintenance-596B80?style=flat-square)
![Privacy](https://img.shields.io/badge/design-privacy_first-657B72?style=flat-square)

[Open AETIVA](https://aetiva-staging.esbmango.workers.dev) · [Release Notes](docs/release/CHANGELOG.md) · [Architecture](docs/ml/architecture.md) · [Privacy](docs/ml/privacy-threat-model.md)

</div>

> [!NOTE]
> AETIVA is a private, access-controlled project. Version 1.0.0 was released on November 30, 2026. Phase I development is complete; the project is now in maintenance mode. The live application requires Cloudflare Access authentication.

<p align="center">
  <img src="docs/assets/screenshots/today-light-en.png" alt="AETIVA Today workspace in light mode with an active independent activity timer" width="100%" />
</p>

## Overview

AETIVA is designed around a practical question: how can a personal system make it easier to turn intention into action, sustain progress, and return after an interruption?

Rather than treating productivity as a single score, AETIVA brings everyday execution, time, and long-term progress into a connected workspace. Its behavioral intelligence foundation explores how future personalization could support individual execution patterns without turning inactivity into failure or using points to penalize users.

### Design principles

| Principle | Approach |
| :--- | :--- |
| **Start** | Make the next action clear and manageable. |
| **Sustain** | Support execution with focus sessions and visible progress. |
| **Restart** | Make returning after an interruption part of the workflow. |
| **Understand** | Explain rule-based recommendations and expose their limitations. |
| **Respect** | Keep optional behavioral collection consent-based and user-controlled. |

## Core experience

| Workspace | Purpose | Capabilities |
| :--- | :--- | :--- |
| **Today** | Daily execution | Tasks, daily objectives, events, spending, fitness, Focus, and linked progress |
| **Timeline** | Temporal context | Existing and recurring records, target dates, completed actions, and time sessions in a seven-day window |
| **Life** | Long-term organization | Goals, projects, reading, fitness, finance, notes, and settings |

### Execution and progress

- Editable tasks and recurring to-dos; completion creates the next occurrence where applicable.
- Daily mission templates snapshotted by date; calendar weekly repeats support multiple weekdays and an end date.
- Server-timestamped activity sessions that survive closing the page, with one active session per account.
- Goal and project contributions linked to tasks, daily objectives, books, and workouts.
- Full daily completion or Bonus earns the configured contribution; partial completion earns reward points only.
- Contributions are idempotent, reversible through undo, and preserve historical amounts. Target progress combines a manual baseline and contributions, capped at 100%.
- Momentum compares the latest two complete seven-day windows and reports recorded time separately. Reward points are independent; missing data never fabricates progress.
- Weekly time reports use America/New_York, account for DST, clip sessions across week boundaries, exclude future time, and classify untracked elapsed time as Other.
- Account-scoped editable sidebar slogan with dated history, restore-to-editor, and confirmed history deletion.

### Visual identity

Version 1.0.0 introduces Visual Refresh A: Oxford Navy and Warm Ivory, a new brand symbol and wordmark, bilingual Chinese/English UI, and refined motion. It retains the original Connecting double rails, page-title entrance, and liquid-glass surfaces on the sidebar, mobile navigation, dialogs, and running timer. Content cards and the command panel remain solid. Reduced-motion and reduced-transparency preferences are respected by the relevant effects.

The PWA provides an offline fallback page. Application assets are fetched from the network; the Service Worker is not a full offline editing system.

## Product screenshots

Actual desktop captures of the v1.0.0 interface, showing the English and Chinese UI, light and dark appearance, the Today, Timeline and Life workspaces, and task execution. User-entered text is retained in its original language.

### Appearance and language

| Midnight · English | Warm Ivory · 中文 |
| :---: | :---: |
| ![Today in dark mode](docs/assets/screenshots/today-dark-en.png) | ![Today in Chinese](docs/assets/screenshots/today-light-zh.png) |

### Task execution

Turn a to-do into a manageable next step. The execution view supports starting the current step, making it smaller, switching or skipping it for now, reviewing the full plan, and accessing interruption and recovery points.

![To-do execution view showing a next step, task breakdown controls and recovery points](docs/assets/screenshots/task-execution.png)

### Timeline

Review completed actions and active time sessions along a chronological life line.

![Timeline workspace](docs/assets/screenshots/timeline.png)

### Life

| Linked goal progress | Training and workout plans |
| :---: | :---: |
| ![Life goal progress](docs/assets/screenshots/life-goals.png) | ![Training workout plan](docs/assets/screenshots/life-training.png) |

## Behavioral Intelligence Engine

**AETIVA-ML-002** establishes the foundations for future behavior-adaptive execution.

```mermaid
flowchart LR
    A[Task lifecycle actions] --> B{Consent and unlocked vault}
    B -->|Allowed| C[Encrypted device-local behavioral vault]
    B -->|Not allowed| D[No behavioral collection]
    C --> E[User-requested task-scoped rule]
    E --> F[DecisionTrace validation]
    F --> G[Explanation and override controls]
    H[Synthetic datasets] --> I[Offline ML training and evaluation]
    I --> J[Synthetic evaluation report]
```

This is a conceptual view of the behavioral pipeline, not a production deployment topology. The synthetic training pipeline is separate from real-user behavioral records.

| Component | Current implementation |
| :--- | :--- |
| Behavioral signals | Optional explicit start, block, resume, complete, and reopen events tied to successful saves; no task titles or notes in events |
| Rule-based support | User-requested, task-scoped rules with provenance, reliability limitations, overrides, and expandable DecisionTrace |
| Verifiability | Automatic trace validation before presentation, even when audit details remain closed |
| Prediction interfaces | Separate start and conditional-completion interfaces; mature/censored outcome cohorts |
| Offline evaluation | Temporal splits, deterministic logistic regression, held-out calibration and evaluation on synthetic datasets only |
| Personalized inference | Disabled in production |
| Real-user training and behavioral data transfer | Disabled |

> [!IMPORTANT]
> No trained personalized real-user model exists in v1.0.0. Synthetic evaluation metrics demonstrate the pipeline, not real-user predictive accuracy. Optional collection and rule consent default off; core tasks, timelines, and rewards work without tracking. Corrections never reduce points or create failure labels.

## System architecture

```mermaid
flowchart TD
    U[Authenticated user] --> A[Cloudflare Access]
    A --> W[Cloudflare Worker - Protocol 2]
    W --> S[Web application assets]
    W --> API[Authenticated state API]
    API --> D1[(Cloudflare D1)]
    S --> V[Encrypted device-local behavioral vault]
    S --> P[Device-local preferences]
    S --> SW[Service Worker offline fallback]
```

The diagram is a high-level logical view. Account records are persisted in D1; optional behavioral data are stored separately in the device-local vault. Device-local preferences are not the account source of record.

| Layer | Technology / mechanism |
| :--- | :--- |
| Interface | React / TSX, TypeScript, responsive web UI |
| Hosting | Cloudflare Workers and static assets |
| Authentication | Cloudflare Access and authenticated identity |
| Persistence | Cloudflare D1, optimistic revision checks |
| Database modeling | Drizzle schema and SQL migrations |
| Offline fallback | Service Worker and PWA assets |
| Behavioral intelligence | Consent-based local vault, rule validation, synthetic ML pipeline |
| Release integrity | Compatibility gate, backups, version verification, rollback |

### Persistence and consistency

Conflicting writes fail explicitly rather than overwriting newer changes. State version 2 provides defaults for older records; outdated writers are rejected to prevent field loss. Legacy state saves preserve timing data. Amounts are separated by currency, without implicit FX conversion. Historical progress and reward records are retained.

## Privacy and security

AETIVA separates account records from optional behavioral collection. The latter requires explicit consent and an unlocked encrypted device-local vault. Users can inspect, export, revoke permissions, change their local passphrase, or delete behavioral records in Settings → Privacy and personalization (隐私与个性化).

<details>
<summary>Privacy guarantees and limitations</summary>

- Page close, backgrounding, inactivity, identity changes, and storage errors lock the vault session.
- Deletion and revocation invalidate pending writes and traces; retention is enforced on access.
- No real features, predictions, or trained models are persistently cached.
- Behavioral exports are explicit, unencrypted downloads; there is no passphrase recovery service.
- Local encryption cannot protect an already compromised unlocked browser.
- Exported copies, backups, and other devices cannot be remotely erased.
- Tests are not security or compliance certification; browser-specific and manual verification limits remain documented.

</details>

See the [privacy threat model](docs/ml/privacy-threat-model.md) and [DecisionTrace contract](docs/ml/decision-traces.md).

## Getting started

### Requirements

- Node.js 22.13 or newer
- npm
- Repository access

The following commands describe the existing local Sites preview workflow; they do not deploy the daily-use Cloudflare Worker.

```bash
npm run install:ci
npm run build
```

Initialize a **fresh local database only**:

```bash
node --import ./scripts/sites-env.mjs \
  ./node_modules/wrangler/bin/wrangler.js d1 execute DB \
  --local --config dist/server/wrangler.json \
  --persist-to .wrangler/state \
  --file drizzle/0000_futuristic_magneto.sql
```

Start the local development server:

```bash
npm run dev
```

Open the URL printed by the server and keep it bound to localhost. The portable Sites preview supplies a development-only identity; production requires authenticated identity. For local schema changes, use `npm run db:generate` and apply pending SQL through the generated local Wrangler configuration. Never replay applied migrations. Follow the release documentation for daily-use database operations; the local preview workflow is not the production publishing procedure.

### Tests and demos

```bash
npm test
npx tsc --noEmit
npm run demo:behavior
npm run demo:prediction
```

The prediction demo uses synthetic fixtures and writes `outputs/ml002-synthetic-evaluation.json`. It does not require new dependencies or train on real-user data.

## Repository structure

```text
Aevia/
├── app/
│   ├── page.tsx                 # Responsive workspace and module views
│   └── api/state/route.ts      # Authenticated state load/save
├── components/
│   └── life-editor.tsx         # Record editors
├── lib/
│   └── life.ts                 # Validation, recurrence, and scoring
├── db/
│   └── schema.ts               # Persistent schema
├── drizzle/                    # SQL migrations
├── scripts/                    # Build and release tooling
├── docs/
│   ├── ml/                     # ML architecture and verification
│   └── release/                # Release records and compatibility policy
└── README.md
```

Selected paths, not an exhaustive repository tree.

## Release status

| Item | v1.0.0 release record |
| :--- | :--- |
| Released | November 30, 2026 |
| Deployment source | `04e4349` |
| Release tag target | `d223dc5` |
| Hosting | Cloudflare Worker `aetiva-staging` |
| Writer protocol | Protocol 2 |
| TypeScript | Passed |
| Behavior tests | 284 / 284 passed |
| Release tests | 14 / 14 passed |
| PWA tests | 9 / 9 passed |
| Visual and interaction tests | 490 passed |
| ESLint | Existing baseline retained; not a clean lint claim |
| Release gate | `allowed` |
| Cloud isolation drill | Not performed; residual risk accepted |

These are the recorded release-time results, not a live CI or security attestation. For exact version identifiers, deployment configuration and verification, see the [v1.0.0 release record](docs/release/release-1.0.0-2026-11-30.md).

## Maintenance and operations

Phase I is complete. Maintenance is limited to bug fixes and security updates; no new features, personalized production inference, real-user training, or behavioral data transfer are enabled. `RELEASE_CAPABILITIES` remains the controlling release configuration.

<details>
<summary>Release and rollback runbook</summary>

### Before deployment

1. Run `npm run release:check`; it must report `allowed`. Protected-path changes require a scoped compatibility review and floor update (see [release documentation](docs/release/)).
2. Read the active Worker version and verify its compatibility, traffic, bindings, variables, and secret names. Record a compatible rollback target.
3. Take a fresh D1 Time Travel bookmark and a full SQL export. Keep the backup outside the repository with restrictive permissions.

```bash
umask 077
backup_dir="$HOME/AETIVA-backups/pre-release-$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$backup_dir"
wrangler d1 time-travel info aetiva-staging --json
wrangler d1 export aetiva-staging --remote --output "$backup_dir/aetiva-staging.sql"
```

Record the bookmark and verify the export before proceeding; these snippets are not a substitute for the release gate or preflight checks.

### Build and deploy

```bash
node scripts/build-staging-app.mjs
node node_modules/wrangler/bin/wrangler.js deploy \
  --config staging/web.wrangler.json --no-bundle --keep-vars
```

After deployment, run:

```bash
wrangler deployments status --name aetiva-staging
```

Verify one intended version at 100% traffic, unchanged bindings, variables and secret names, Access interception of anonymous requests, and basic authenticated functionality.

### Rollback

Use `wrangler rollback` with the verified compatible version ID and `--name aetiva-staging`. The v1.0.0 release's recorded preferred rollback source is `1d317fa`; `bf835cc` is the older fallback. Full IDs are in the [release record](docs/release/release-1.0.0-2026-11-30.md) and the original release evidence. Reread the current deployment and verify rollback compatibility before acting on any historical ID.

Never roll back to Protocol 1. A Worker rollback does not restore D1 data. Any destructive database recovery requires separate approval and reconciliation of intervening writes.

</details>

## Scope and limitations

- Finance entries are manual; no bank integration or FX conversion.
- To-do deadlines appear in-app; no OS push notifications.
- Reading/workout automatic goal progress and a general AI chat assistant are not part of this release; explicit linked contributions remain supported.
- Account state can be exported as JSON in Settings; each account save payload is limited to 2 MB, with an explicit error before exceeding the limit.
- WebMCP exposes a read-only Today summary and a tool to stage a new to-do editor; it never silently commits a task.
- English default texts for new to-dos and exercises may be persisted in English. Further accessibility improvements, i18n-3, and existing lint issues remain technical debt.

## Documentation

| Topic | Reference |
| :--- | :--- |
| Release history | [CHANGELOG](docs/release/CHANGELOG.md) |
| v1.0.0 deployment | [Release record](docs/release/release-1.0.0-2026-11-30.md) |
| ML architecture | [Architecture and interfaces](docs/ml/architecture.md) |
| Behavioral data | [Behavioral schema](docs/ml/behavioral-data-schema.md) |
| Evaluation | [Model evaluation and cold-start behavior](docs/ml/model-evaluation.md) |
| Implementation | [Trusted integration ledger](docs/ml/trusted-integration.md) |
| Verification | [ML-002 verification](docs/ml/ml002-verification.md) |
| Privacy | [Threat model](docs/ml/privacy-threat-model.md) |
| Explainability | [DecisionTrace contract](docs/ml/decision-traces.md) |

---

<div align="center">

**AETIVA** · Phase I complete · Built for everyday life.

</div>
