# INT-001.2–4 — Universal assistants: implementation and activation boundary

2026-11-16. Branch `integration/ml004-personal-beta`; starting HEAD `9064468`.
Implementation commit: `4a45e29` (31 files; source, contracts, adapters and tests).
**Historical implementation snapshot:** create/read_today/update and Siri UI have
since been deployed; see [first-batch activation](int001-first-batch-2026-11-16.md).
MCP/OAuth public deployment remains prohibited. The table and status statements
below record the earlier snapshot, not the current staging activation state.
No new public MCP/OAuth/read/update endpoint was deployed. Only the separately
approved create-only `99c6b29` release is live; see `int0011-live-2026-11-16.md`.

| Module | Local implementation | Executed tests | Cloud | Real platform/device |
| --- | --- | --- | --- | --- |
| Laurentina | SDK, four tools, stdio MCP, existing registry adapter | Three-task/retry/today/exact update/CAS/scopes; actual ToolRegistry with disposable metadata | Legacy create-only backend live; new read/update off | Not installed/enabled in formal Laurentina; no real NL/Agent invocation |
| Siri | Dictation URL contract + authenticated web-confirmation UI | Browser confirm/retry/failure/account change; 390px no overflow | New handoff UI not deployed | Physical iPhone/Siri not tested; no signed shortcut file supplied |
| Gemini MCP | Streamable HTTP + OAuth/PKCE Fetch server | Official independent SDK + synthetic consent/tool tests | No HTTPS gateway or OAuth client configured | Account/region/Developer Mode and Android/Live unverified |
| ChatGPT MCP | Same common server | Same tests | No HTTPS gateway or connector installed | Account custom MCP/write capability unverified |

## Reused boundaries and files

- `staging/integrations/{handler,repository}.ts`: same Task Core PUT, CAS,
  `taskWriteVersion=1`, generation and atomic receipt batch. No task-schema change.
- `lib/integrations/assistant-{contracts,client,adapter}.ts`: shared strict tools,
  pinned upstream origin, account permissions and mandatory host audit/gate hooks.
- `lib/integrations/mcp.ts`: stateless JSON-response Streamable HTTP, explicit
  protocol compatibility **2025-11-25**, 64KiB UTF-8 streaming cap, no sessions/SSE.
  Does not claim implementation of the newer 2026 transport revision.
- `integrations/gateway/{oauth,server,access-owner}.ts`: opaque OAuth grants,
  actual Access-verifier bridge, account-to-credential binding verification.
- `integrations/gateway/{schema.sql,local-store.ts}`: bounded OAuth/audit metadata,
  **not** another task database. `keychain.ts`/`credentials_macos.py`: optional
  local OS-protected secret storage, no plaintext fallback or secret arguments.
- `integrations/{stdio.ts,laurentina/registration.ts}`: existing Laurentina MCP
  attachment, initially disabled. `scripts/build-assistant-runtime.mjs` builds it.
- `lib/integrations/siri.ts`, `components/assistant-handoff.tsx`: no-secret draft;
  `app/page.tsx` mounts it only inside the verified account workspace.
- `components/integration-credentials.tsx`: optional scope checkboxes only when
  advertised by the advanced backend. No default read/update grant.

No new dependency/framework/provider, behavioral collection, training or Vault
change. No startup/session/timer logic changed. Browser token management remains
under existing user Access, same-origin/account/generation/epoch checks.

## HTTP and tool contract

Existing `apiVersion` remains **`aetiva.tasks.v1`**. Creation fields/bounds are in
`int0011.md`. All calls require the machine Access layer **and** an owner bearer.

| Operation | Scope | Inputs/result |
| --- | --- | --- |
| POST `/api/integrations/v1/tasks` | `tasks:create` | Existing normalized create, stable Idempotency-Key, minimal ID/date/time/priority result |
| GET `/api/integrations/v1/tasks/today` | `tasks:read_today` | Owner-confirmed credential zone; date, global revision, max 50 todo IDs/titles/date/time/priority/done/execution/repeat |
| PATCH `/api/integrations/v1/tasks/{exactId}` | `tasks:update` | `{apiVersion,revision,changes}` + key; only title/notes/date/time/priority |

Today excludes undated tasks, other dates and non-todo modules; returns stored
dated repeat instances without manufacturing occurrences. `truncated:true` warns
above 50. No notes, checkpoint, finance, timer history or full State is returned.
This deliberately does not equal every section of the Today dashboard.

Update requires an explicit selected ID and the observed global revision, never
title matching. Similar names require clarification. Date/time/priority before
and after are returned exactly. Title/notes before/after are **SHA-256 + length**,
not duplicated prose; the trusted caller knows its new text but cannot claim it
retrieved the old note. Conflicts require rereading and user review, not overwrite.
Completion, rewards, checkpoint and timer/history fields are forbidden.

Stable tools: `aetiva.create_task({task,requestId})`,
`aetiva.create_tasks({tasks,requestId})`, `aetiva.list_today({})`,
`aetiva.update_task({taskId,revision,changes,requestId})`.
Explicit JSON Schemas and authoritative Zod parsing live together in contracts.
Task text is untrusted data; it cannot grant permissions or choose credentials.

Batch is **1–10 sequential safe create calls**, not a Batch API or atomic batch.
All inputs prevalidated; child keys hash parent request ID + stable index. Result
reports created/replayed/rejected/unconfirmed/not_attempted per index. Preserve
order/content/key on explicit retry; never allocate fresh keys for lost responses.
Partial success is expected and reported. No automatic write retry.

## Scopes, rollback and audit

`ASSISTANT_APIS_ENABLED` defaults false and is absent in deployed config. Advanced
mode additionally needs `staging/integrations/assistant-schema.sql` (one additive
grant table; **not run remotely**). Existing task protocol remains unchanged.
New `i2_` credential IDs + `aetiva_at2` token namespace prevent old create-only code
from accepting/rotating read-only credentials into create permission on rollback.
Existing `aetiva_ct1` remains create-only. Missing scope evidence fails closed.
Scopes are immutable; widening needs a new explicit owner grant. Rotate retains
scopes; revoke/expiry/generation are rechecked at execution/commit. Receipt metadata
does not copy checkpoint or task prose. Existing quotas still apply.

Host `authorize → before → API → after` is mandatory. Failure to persist the
pre-action audit prevents IO; lost response/post-audit errors remain unconfirmed,
not reported as success. Audit contains tool, hashed request key, status and time,
no conversation, title, note or credential. This is not a claim of comprehensive
compliance or immunity to a compromised unlocked host.

## OAuth/MCP gateway contract — implemented, not publicly activated

- Discovery `/.well-known/oauth-authorization-server` and
  `/.well-known/oauth-protected-resource`; public resource `/mcp`.
- Browser `/oauth/authorize`: real signed Access principal, server-owned credential
  mapping, explicit scope consent, one-use 5-minute CSRF state and same-origin POST.
  Never trust a browser account ID or unverified decoded JWT.
- `/oauth/token`: Authorization Code + PKCE S256, exact preregistered HTTPS redirect,
  fixed client/resource, one-use code, five-minute opaque access token.
- Refresh rotates transactionally; reuse revokes family. Grant/refresh maximum
  30 days, no silent scope expansion. `/oauth/revoke` invalidates grant family.
- Only hashes persisted; Task API service/bearer secrets remain server-side. Before
  forwarding, verify the bearer really belongs to the granted account/generation;
  a misconfigured secret-store mapping must not write to another account.
- MCP validates OAuth before discovery/call, origin/resource, body and scopes.
  Models do not receive Cloudflare headers or upstream bearer secrets.

Limitations before remote activation: preregistered clients only (no DCR), no
remote deploy launcher/config, secret-provider provisioning, credential-binding
admin UI, authorization-management UI or scheduled metadata cleanup. Metadata
caps fail closed (5,000 consents/grants, 10,000 audit records); operational retention
and quotas need a reviewed lifecycle. No claim of complete OAuth certification,
external penetration review or current Google/OpenAI account compatibility.

## Verification executed

- `npm test`: **255/255** (4 PWA, 239 behavior, 12 compatibility).
- `node scripts/run-staging-tests.mjs`: **116/116**, no skips; **36 new** versus
  the original 80. Total **371**, zero failures. Disposable synthetic SQLite/JWTs.
- Official MCP SDK **1.32.2** (ignored QA install) actually initializes, discovers
  four tools and invokes this handler. This tests protocol implementation, not
  Gemini/ChatGPT product integration. Skips explicitly if QA SDK is absent later.
- Actual composed gateway tested through OAuth → verified binding → persistent
  audit → normalized Task Core; audit failure blocks IO. Batch retry, exact update,
  independent permissions, malformed/oversized requests, rollback and concurrency.
- Token expiry/revoke/refresh-reuse/CSRF/redirect/PKCE/wrong-account and four
  injected transaction-failure points. Existing full-state/import tests preserve
  **synthetic** 93-session history; no real-account history re-read for verification.
- TypeScript, production build, staging build, stdio build and diff checks passed.
  Existing chunk-size/static-route warnings remain. Release gate remains
  `compatibility_review_required`, not a successful production release.
- Actual Laurentina registry and Mac Keychain with **temporary synthetic** items
  tested; no formal App, agent/model or user credentials changed.
- Local IAB: draft did not save before confirmation; explicit save; same UUID
  replay did not duplicate; injected failure retained draft then recheck/retry;
  account switch removed old draft. 390px layout width 390px, no overflow. No
  physical Siri, Android, PWA or real-account acceptance claimed.

## Smallest next approvals (not executed)

1. Deploy reviewed advanced backend and one grant table to **staging only**;
   explicitly enable advanced flag, extend path-scoped Service Auth for exact
   today and single-ID update routes. No whole `/api` Bypass or public State.
2. Deploy the no-secret Siri handoff UI on the same protected origin; test a
   user-triggered disposable draft on a physical iPhone before advertising it.
3. Separately approve one new HTTPS gateway origin and its metadata/secret storage.
   Only discovery/token/revoke/MCP public with OAuth; authorize protected by user
   Access. Configure exact official client IDs/redirects after account capability
   checks. No blanket Service Secret handed to Google/OpenAI, no widening app
   Bypass. Validate separate users, revocation, runtime limits and remote atomicity.

No new public domain, read/update policy, future SQL, real-account read/write or
OAuth endpoint is implicitly approved by this report. Existing owner can already
issue a **create-only** token in Settings; user-retained machine secret and owner
token are two different credentials. Real calls remain a deliberate next action.

## Engineer handoff and rollback

Tool → adapter gate/audit → pinned client → Service Auth → integration handler →
token/account/generation/scope → Task Core PUT → SQL fenced receipt/state batch.
For unknown results retain original key; for CAS re-read; for generation change
reauthorize. Never turn a failed tool response into a blind retry.

Keep advanced flag off when grant table/route review is absent. Old v1 deployment
rejects v2 token/management IDs. Its unmodified UUID-only credential-list parser
can also reject a list containing future `i2_` rows: after advanced issuance,
prefer **flag-off on the new code/forward fix**, not a promise of seamless rollback
to `99c6b29` Settings. No v2 row was issued remotely in this round. This affects
future credential-management availability, not task schema or grants of access.
Removing gateway routes/revoking grants stops
assistant access; it does not undo tasks. Retain receipts during rollback. No
Task Core, modelVersion, Vault, taskWriteVersion or release gate upgrade required.

Official references checked: [MCP transport](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports),
[MCP authorization](https://modelcontextprotocol.io/specification/2025-11-25/basic/authorization),
[Google MCP](https://developers.google.com/connected-apps/mcp),
[Google OAuth](https://developers.google.com/connected-apps/mcp/oauth),
[Google Developer Mode](https://developers.google.com/connected-apps/mcp/dev-mode),
[OpenAI custom MCP](https://developers.openai.com/api/docs/guides/custom-mcp-server).
These describe platform capabilities, not proof this user's account/device has them.
