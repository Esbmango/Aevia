# AETIVA Behavioral Intelligence Engine — architecture

Status: **M1 data foundation plus mandatory privacy/audit gate implemented. M2 training remains disabled.** There is no trained personalized model, outcome probability predictor, LLM integration, automatic task collection or bandit. AETIVA remains independent of Laurentina. The product principle is **Incomplete, but directed.**

## Repository audit

The application uses React 19 / TypeScript on Vinext, Zod, and Cloudflare D1 via Drizzle. `app/page.tsx` owns the workspace; `components/life-editor.tsx` edits records. `lib/life.ts`, `lib/life-os.ts` and `lib/time.ts` implement tasks, recurrence, points, linked progress and timing. Authenticated state/timer APIs remain separate from behavioral storage. Existing snapshots cannot establish historical starts, blockage or abandonment and are not converted into invented events.

M1 supplied structured events, localStorage transactions, feature extraction and tests, but no encryption, trusted browser identity, distinct training/sharing consent, decision evidence, validation gate or user controls. The [threat model and gap assessment](privacy-threat-model.md) was written before this privacy extension. No new dependencies, database migrations or Laurentina changes were needed.

## Current components

| Component | Files and responsibility |
| --- | --- |
| Event/schema layer | `lib/behavior/schema.ts`: 13 strict events, minimized context, consent, account snapshot |
| Atomic persistence | `storage.ts`: transaction contract and synthetic adapter; legacy plaintext browser factory now returns unavailable |
| Encrypted vault | `vault.ts`: AES-GCM, passphrase-derived memory-only key, fresh IVs, account-bound AAD, lock/rekey |
| Account binding | `account.ts`, `app/api/behavior-identity/route.ts`: trusted platform subject → pseudonymous namespace; no-store response |
| Browser lifecycle | `browser-session.ts`: authenticated identity checks before/after operations, no behavioral network payload |
| Event lifecycle | `store.ts`: retention, deletion, consent/revocation, atomic decision storage and invalidation |
| Shared features | `features.ts`: time-cutoff observations, no fabricated probabilities |
| Decision evidence | `decision-schema.ts`: bounded structured `DecisionTrace` |
| Mandatory audit | `audit.ts`: version allowlist, consent/provenance/output/explanation checks, no-action fallback, release gates |
| Transparency UI | `components/behavior-privacy.tsx`: Settings controls and reusable decision disclosure |

```text
Trusted authentication → same-origin namespace endpoint (no behavioral payload)
       ↓ user-held passphrase + purpose-specific consent
BehavioralSession → encrypted atomic account snapshot
       ↓ current consent + eligible observations
Known rule / future candidate → enforceDecisionGate
       ├── passes → mechanism-derived explanation + DecisionTrace
       └── critical failure → safe-none-v1 (no probability, no personalized action)
       ↓ persisted only with collection + personalization consent
Settings transparency → inspect / export / override / revoke / erase
```

All production learned predictions, training and external behavioral transfers are release-disabled. No function sends behavioral records to a server, provider, analytics system or Laurentina. The sole network operation in this subsystem is a same-origin identity GET, before and after protected UI operations. Ordinary task syncing remains cloud-based and independent.

## Interfaces

```ts
BehavioralSession.unlock(passphrase): Promise<BehavioralSession>
session.run(store => store.read())
session.changePassphrase(newPassphrase)
session.lock()
eraseCurrentBehavioralVault() // Authenticated, scoped, explicit user action; works while locked.

store.configure(preferences)
store.record(input)
store.read()                 // Prunes and re-audits retained decisions.
store.decide(candidate?)     // Mandatory gate; default is the registered explicit-request rule.
store.overrideDecision(id, {action, correction, timestamp})
store.revoke()
store.deleteTask(taskInstanceId)
store.deleteAll()

extractBehavioralFeatures(events, {userId, asOf, taskId?, includeSynthetic?})
auditCandidate(candidate, snapshot, now)
enforceDecisionGate(candidate, snapshot, now)
auditEvaluationReport(report, now) // Preflight only; cannot enable models.
```

Store APIs return `{ok:true,value}` or `{ok:false,code}` (`invalid_input`, `unavailable`, `corrupt_or_unsupported`, `conflict`). Storage failure never yields a positive reliable prediction: UI hides the result and reports that ordinary tasks remain available. Candidate validation failures produce a structured no-action fallback. Invalid schema/identity programming inputs can throw at validation boundaries; the session/UI catch failures and lock.

`AtomicStorage.transaction` serializes asynchronous read/modify/write under an exclusive Web Lock per partition. Browser production code uses `EncryptedVault`; low-level plaintext/in-memory adapters remain injectable for tests and are not a browser security boundary. No browser UI imports them. The old `createBrowserBehavioralStore` is intentionally locked/unavailable so old callers cannot accidentally start plaintext collection. No runtime model-training dependency exists.

## Privacy and lifecycle

Collection, local personalization, intervention permission, model training and external transfer are separate flags, all default false. Settings exposes the first three; training and transfer remain unavailable, and `configure` refuses to enable them. `revoke` disables all flags, increments consent revision and removes decisions. Disabling collection alone keeps existing events until retention/deletion but stops use and clears decisions. No task render, save or Focus action emits a behavioral event yet.

The namespace endpoint derives an opaque site-scoped pseudonym from the existing trusted server identity, not client-supplied account fields, names or email. A client namespace is not server authorization. The browser checks the current authenticated account before an operation and before exposing its result; mismatch or failed authentication locks the session. Settings also drops plaintext/key references on navigation/unmount, page hiding, cross-tab changes and five minutes of inactivity. These controls cover normal account transitions; they do not defeat malicious same-origin code or all session-race/OS threats.

A passphrase (12–1024 characters; a long independent passphrase is recommended) derives a non-extractable AES-256-GCM key with PBKDF2-SHA-256, 600,000 iterations and a random 16-byte salt. Every write uses a fresh 12-byte IV and authenticates the account partition and envelope version. The key/passphrase is not persisted. Rekeying atomically re-encrypts the same snapshot. Forgetting the passphrase requires erasure; there is no escrow or recovery. JavaScript reference clearing is not guaranteed memory zeroization.

Events and traces share the same encrypted snapshot. Default event retention is 90 days (1–365 configurable), with 2,000 events (10–5,000 configurable). Decisions have a shorter maximum of seven days and 50 records, never longer than event retention. Any event removal increments `dataEpoch` and clears all derived traces conservatively. Consent changes increment `consentRevision` and clear traces. No independent feature cache, prediction cache, training dataset or model artifact exists to retain deleted information. Future artifacts must use the same generation gates and deletion contract before they may be enabled.

Retention runs on access, not while the browser is closed/locked. Encrypted data may remain on disk beyond the retention interval until the next unlock/read. Full deletion removes the encrypted partition, consent and audit evidence. Downloaded exports and browser/OS backups cannot be recalled or guaranteed erased. Exports are explicit plaintext local downloads and are labeled accordingly.

## Rule and explanation scope

`blocked-step-v1` considers only the count of eligible `step_blocked` events during the last seven days. Two or more → offer a smaller step; otherwise → no adjustment. It does not infer motivation, health, success probability or causality. `safe-none-v1` consumes no behavioral history and gives no personalized action. Every explanation is generated from the same recomputed rule predicate. An LLM-provided retrospective narrative is rejected.

The future full `predictTaskOutcome`, `chooseIntervention`, candidate-generation and decomposition-ranking interfaces remain separate planned modules. This small explicit-request rule validates the audit path; it is not a completed personalized intervention learner or M3.

## Integration gates for Today and Laurentina

Before automatic collection, assign immutable task/step/occurrence/action IDs, track only committed observable actions with consent, and define undo/reopen semantics. No starts should be inferred from completions or Focus sessions. Before training, implement trustworthy observation coverage and matured/censored labels. Before learned prediction admission, bind a reviewed model artifact and feature version to held-out evaluation/calibration evidence; metadata assertions alone are not proof.

Laurentina remains an optional future adapter. AETIVA retains canonical event IDs and provenance; any future exchange requires specific transfer consent, destination/purpose restrictions and idempotent identity mapping. No current behavioral information is added to the existing WebMCP task summaries. No Laurentina repository or dependency is modified.
