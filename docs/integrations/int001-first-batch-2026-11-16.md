# INT-001 — First-batch staging activation, 2026-11-16

**Deployed:** independent create / read_today / update owner grants and Siri web
confirmation. **Registered:** formal Laurentina Work MCP connector, disabled.
**Deferred by user:** real credential installation and actual Work task invocation.
No public MCP/OAuth gateway, extra domain, paid service or v14 change.

## Exact targets and recovery prerequisite

- Starting product branch `integration/ml004-personal-beta`, clean `f46b8ac`.
  Laurentina source: clean `dev`, `c77fcdf`; no source/App update required.
- Official Wrangler OAuth independently confirmed expected Cloudflare account
  `8223cdedc9036d82470fcf2207ac05a0`, `d1:write` and existing Worker scopes.
- Worker `aetiva-staging`; D1 UUID
  `6d84ee25-5f45-4c9c-ad4d-8d9d76c25096`, same namespace and Access identity.
- New complete official D1 export **521,059 bytes**, SHA-256
  `edddd45d7f42fb5ebb5393101d1e2ebe16dfa10a57e0dfd4b051accb5157c074`.
  Private ignored `work/int001-wave1` directory 0700, SQL/SQLite files 0600.
  Separate local SQLite restoration and integrity check passed. No remote restore.
- Pre-change bookmark ending `…a81e3ba2` captured privately; platform Time Travel
  is not the same as this separately export/restore-tested backup, or device Vault.
- Live baseline: **112 items, 57 days, 93 timer sessions, revision 11**. Counts have
  changed since the old 113/56 report; no attempt to force old values. Post-deploy
  full State bytes/hash and revision are **identical** to this new baseline,
  including completion, growth, identity, recovery and timer history.

## Approved cloud changes actually executed

1. Confirmed original three integration tables/index and four task/recovery tables.
2. Applied exactly `staging/integrations/assistant-schema.sql`: **one CREATE TABLE
   integration_grants**, no UPDATE/DROP/DELETE/rebuild. Read back actual schema.
   The CLI executed it successfully but returned non-JSON progress text; an initial
   wrapper parse failed. A subsequent read confirmed it already existed, so **no
   duplicate execution** or replacement was attempted.
3. Enabled `ASSISTANT_APIS_ENABLED=true`; retained `INTEGRATIONS_ENABLED=true`.
   No original D1 binding, issuer/AUD, allowed-subject secret, signing key, Vault
   format or task protocol change. No new secret set/rotated/read.
4. Built existing app, deployed existing config with `--no-bundle --keep-vars`.
   Runtime source is `f46b8ac` plus the one approved flag; no public gateway code
   is included in the Worker bundle (`assistant_oauth_grants`, `/oauth/token` and
   `createAssistantGateway` absent).

| Cloud identifier | Actual value |
| --- | --- |
| Before version / rollback reference | `a6dff857-806f-4700-a965-1ce7b4e587d0` |
| New Worker version, 100% | `f4f06bcd-97ae-48e3-b333-71c174fe744f` |
| Deployment | `40b14aa3-5a5b-45a3-b57c-e481b1dd3565` |
| Worker SHA-256 | `e4b4566c775bda8880081c48291605e133e19ab08c966e2530b5b96e4d73ac5b` |
| URL | https://aetiva-staging.esbmango.workers.dev/ |

Control-plane readback confirmed new version, all nonsecret variables, same D1,
both original secret **binding names**, ASSETS present and advanced flag true.
The CLI version API does not expose `run_worker_first`; local deployment config
retains true. Do not claim that unavailable field was independently read back.
Existing workers.dev retained, previews false/routes empty; no other entry/plan
change requested. Deployment startup timing is not per-request Free CPU acceptance.

## Access: reuse, no widened policy

Saved app `7cf40272-357c-49a9-9304-6e43849f4d54` already protects the literal
`aetiva-staging.esbmango.workers.dev/api/integrations/v1/tasks` path and its
descendants. Dashboard freshly showed exactly policy
`d47b20eb-6251-4ce8-8f2e-f5de9d825ac4`, Service Auth, one included Service Token
`aetiva-staging-create-int001`. The same token can cover the approved child routes.

Before and after rollout, actual unauthenticated GET `/tasks/today` and PATCH
`/tasks/SYNTHETIC-never-exists` received **Access 401 HTML**, not parent OTP or a
Worker rejection. No competing more-specific app was present. Therefore no new
Access app, AUD, token, wildcard, Bypass, Everyone or user-policy edit was necessary.
State/owner management remain outside this namespace under original browser JWT.

Within the protected namespace the Worker only accepts the exact create route,
literal today GET, and one validated task-ID PATCH segment. Unknown/nested routes,
extra fields, client identities, completion/reward changes are refused. Two
independent gates still apply: machine Service Auth, then the account-bound bearer
and its explicit permission. Create does not grant read/update; neither grants the
other. Existing legacy credentials remain create-only. New i2 credentials require
grant evidence, and old v1 code cannot interpret/rotate them into create authority.

Path matching: [Cloudflare application paths](https://developers.cloudflare.com/cloudflare-one/access-controls/policies/app-paths/).

## Formal Laurentina registration

- Confirmed the running formal Core's actual data directory from its `--data-dir`,
  not a guessed development instance. Original connector registry absent/empty.
- Used **existing `ToolRegistry.set`**, with `enabled:false` before first visibility.
  Its native registration form otherwise defaults to enabled, so it was not used
  to create an enabled-then-disabled transient record. No Core/database/App code
  modified. Only approved `work-tools.json` configuration added, other entries
  preserved; no task/chat/history/database read or write for registration.
- Native **Plugins → Connectors** read back “AETIVA … 已停用”. Selected disabled tool
  remains rejected by the actual registry. It will never attach to all Agents.
- Absolute Node 22.16 and built stdio command, selected profile scopes
  `tasks:create,tasks:read_today,tasks:update`, credential label `aetiva-laurentina`.
  Local audit metadata stays under ignored private `work/assistant-local`, not Core,
  Gate, Vault or task DBs. Scope selection in configuration is not an owner grant.
- Actual stdio artifact SHA-256
  `a595876737655917b550f325f7e8f5dc104bd9cee6f28be16d0b53559a3bf087`.
- Inspected only the two relevant Keychain labels; neither was configured. The
  user retains their machine secret personally and **elected to configure later**.
  No real credential installed, rotated or read; no actual Agent/task call started.
- `verify_stdio.mjs` now tests the actual built process with official MCP SDK and
  a uniquely named disposable SYNTHETIC Keychain entry; four tools discovered,
  zero task-tool calls. Temporary entry and metadata removed. Keychain access
  requires an unlocked/authorized macOS session: an initial sandbox attempt failed
  and an OS-access wait occurred before successful local verification. Do not
  report these initial attempts as passes. Test subprocess waits are now bounded.

Work MCP path only; Persona Chat is not newly tool-enabled. Existing host selection,
approval, pre-action audit and Task API CAS/identity enforcement remain authoritative.

## Actual verification

| Check | Result / boundary |
| --- | --- |
| `npm test` | 255/255: 4 PWA + 239 behavior + 12 compatibility |
| All staging tests | 116/116, zero skips; synthetic SQL/JWT/accounts |
| TypeScript | Passed |
| Framework production / staging app build | Both passed; existing chunk-size/static-route warnings |
| Integration synthetic E2E | Three creates, stable retry, today, exact-ID update, revocation, expiry, cross-account, CAS, transaction failure covered |
| Actual Laurentina ToolRegistry | Passed disposable-data tests; formal disabled registration read back in native UI |
| Actual stdio discovery | Four tools via official SDK 1.32.2; synthetic local Keychain only, no cloud writes |
| Live security | 10/10 anonymous/forged-header checks edge-blocked, covering root/State/create/today/update |
| Live normal browser | Existing valid Access session loaded Today and Settings; all three permission labels visible, no error |
| Live backup controls | Import/export buttons present; no real import or state write performed |
| Live Siri page | Synthetic draft rendered, date empty, fragment removed; closed without saving |
| Data preservation | Full pre/post State byte hashes identical; 112/57/93 retained |
| Release gate | Still `compatibility_review_required`; not bypassed |

Not executed: real owner credential issuance, valid machine+bearer cloud write/read,
remote revoked/expired/bearer-scope/CAS fault injection, a real Work Agent command,
fresh OTP cycle, installed Mac PWA, physical Siri/iPhone/Android or cross-device
write round trip. There is no disposable allowed cloud account; real-account tests
cannot be relabeled as isolated fixtures. Local tests do not replace those checks.

## User's deferred acceptance

1. Later in Settings → 外部工具接入, personally issue “Laurentina”, confirming each
   desired scope, time zone and lifetime. Use hidden local prompts in the Keychain
   helper, not chat/URL/arguments. Never overwrite an existing entry silently.
2. Enable this connector yourself and select it for one **Work** task. Explicitly
   ask for one disposable test task; inspect the returned ID in AETIVA Mac/Android.
   Read/update require independent owner grants and precise selection/revision.
3. Follow `assistant-setup.md` for a no-secret Siri shortcut. The earlier assumed
   native Generate UUID action was corrected to built-in Repeat/Random/Combine/
   Replace steps; UUID format has a regression test. No signed/installable Shortcut
   is claimed. Actual action setup and voice execution still need the iPhone.
4. On physical iPhone: trigger Siri, dictate a test title, open confirmation,
   check optional date, explicitly save; verify on Mac/Android. Retry within the
   same draft/ID on network failure, not a fresh shortcut intent. Check installed
   PWA handoff, expired Access login and failure handling separately.

## Rollback / stop

Prefer **advanced flag-off on this new code**, which filters v2 credentials safely
and preserves owner list behavior. A ready local config is
`work/int001-wave1/web-assistant-off.wrangler.json`; it references the reviewed
artifact, retains all original bindings and changes only the advanced flag false.
If necessary, verify artifact hash, then deploy that config with `--no-bundle
--keep-vars`. This disables read/update/new scope management; it does not undo tasks.

The previous create-only version above is a code reference, but after a future i2
credential is issued, its old UUID-only owner-list parser may fail. Do not promise
seamless downgrade; use flag-off/forward fix. Preserve grant/receipt/task tables.
Do not restore the backup blindly or delete current records. A D1 restore would
also discard later writes and needs separate reconciliation/authorization.

Disable/remove only the Laurentina registry item to stop local attachment; revoke
the relevant owner grant/machine token through their approved controls as needed.
No rollback or revocation was executed. Formal v14, recovery-drill, Vault, task
schema, taskWriteVersion, UX startup and public MCP/OAuth remain unchanged.
