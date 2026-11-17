# Persona Chat → AETIVA create-only proposal

Status: approved by the user and implemented in Laurentina on 2026-11-17.
Source commits: `82571b8` and `6e27897` (Laurentina `dev`). This document does
not assert that the installed app or a real Keychain/cloud call has been verified.

## Previous boundary (before this implementation)

- Laurentina `core_backend.Core._send_locked/generate` handles ordinary chat.
  `ProviderBridge` does not execute AETIVA tools from that chat path.
- `core_tools.ToolRegistry.mcp_servers` currently attaches selected tools only
  to `core_agents.AgentRuntime` Codex/Claude Work runs.
- `Core._confirm_delegation` does not pass selected MCP tools today; merely
  naming AETIVA in chat or enabling its connector does not create a task.
- Existing credential identified by the user grants only `tasks:create`.
  Runtime startup is not yet verified in Laurentina after Keychain installation.

## Implemented first slice

1. An explicit user request to add an AETIVA task produces an editable chat card.
   Ambiguous/quoted requests, model replies, attachments and retrieved text do
   not authorize a call. No additional model call is required for this slice.
2. The card contains title, optional date/notes and the named destination.
   Missing dates remain empty; unclear details require correction or omission.
3. A main-window confirmation creates a trusted Core entry for that exact draft.
   It grants one create, not arbitrary MCP execution or read/update permission.
4. A narrow Core adapter invokes the existing AETIVA stdio/client contract.
   Credentials stay in the existing Keychain/runtime path, never chat or RPC.
   Disabled connector, missing credential, Private/local-only mode, offline mode,
   failed audit or invalid input prevents execution.
5. Core records the intent before IO and the actual result afterward. One stable
   request UUID is bound to the confirmed draft; double confirmation cannot
   create a second intent. Uncertain results never trigger automatic retries.
6. The chat card displays the returned task ID only after verified success.
   The persona cannot substitute its own success statement for a receipt.

## Ownership and review scope

- Reuse `core_inbox.Inbox` task drafts for editable ordinary task content.
- Any durable operation receipt must reference that draft/message and contain
  only IDs, digest, status, timestamps and error codes, not another task store.
  A minimal additive table in the existing assistant DB may be needed; its
  exact DDL and Vault ownership must be tested before application updates.
- Candidate files: new narrow `core_aetiva.py`; Core assembly in
  `core_backend.py`; existing chat card/UI; `preload.cjs` + `desktop.cjs`
  main-window action lists; `core_gate` existing audit integration; tests.
- No new public API, provider, broad tool permission, cloud resource, AETIVA
  task schema change or automatic read/update grant.
- This is a new trusted entry: review against ADR-0003/0004 and AGENTS.md first.
  Do not implement it by auto-launching a Work Agent or parsing model replies
  into commands. Formal App update follows Laurentina's existing safe update flow.

## Verification and activation boundary

Synthetic success, double click/restart, stale draft, cancellation, Private mode,
disabled tool, missing credentials, audit/storage failure, revoked credential,
timeout/uncertain receipt and prompt injection must be tested. Actual discovery
and one user-triggered create are separate checks. No real secrets inspected,
no test task in the user's cloud account without their explicit request.

The new implementation is in Laurentina `core_aetiva.py`,
`core_aetiva_api.py`, `core_aetiva_transport.py` and `ui/aetiva.js`; see
Laurentina `docs/architecture/ADR-0008-persona-aetiva-create.md` and
`docs/AETIVA_PERSONA_HANDOFF.md` for ownership and actual verification results.
It uses the existing registered stdio connector and credential label, narrowed
to `tasks:create`. AETIVA source, deployed API, grants and cloud resources do
not change for this feature.

An explicit request such as `帮我在 AETIVA 创建任务：完成 EC414 作业` is
recognized by Core before provider selection. A user edits and confirms the
card; a model reply cannot authorize a write. Seven synthetic selected-provider
configurations exercise the same Core path without calling any model. This
supports provider-independent execution, not a claim that seven real services
were contacted or that unrestricted natural-language intent parsing exists.
Private/local-only conversations cannot send tasks. Dates remain optional and
must be explicitly selected; the first slice does not infer relative dates.

## Optional direct mode — approved and implemented, opt-in remains disabled

On 2026-11-17 the user approved the reviewed direct-create design. Laurentina
source commit `db417d1` implements it. This is source/candidate status, not a
claim that the user's installed app has been updated or the setting enabled.

Delivery update: the user's Mac formal app has now been backed up, verified and
updated to `db417d1`; its real connector settings page was opened and the new
control observed. The toggle remains off for the user to enable. Full isolated
Mac CI and a fresh release-native acceptance report passed; no real-account
task create was executed by the agent. Detailed evidence and the corrected
earlier update attempt are in Laurentina `docs/AETIVA_PERSONA_VERIFICATION.md`.

- Default remains the existing editable confirmation card. An explicit setting
  may opt the current AETIVA connector into direct **create-only** handling of
  the user's own unambiguous `帮我在 AETIVA 创建任务：…` / `Add a task to AETIVA: …`.
- Core `ToolRegistry` owns this setting beside the existing connector, not chat
  text, model output or a renderer boolean on a create request. The main-window
  setting can revoke it at any time. Rebinding the connector/credential requires
  fresh opt-in; missing/invalid authority always retains the confirmation path.
- Core still checks source message, daily/shared mode, revision, connector and
  network state. A distinct Core-created entry binds the direct user request,
  payload digest and enabled setting before the same Gate/audit/atomic claim
  and stdio/create API path. No synthetic click or unguarded call to confirm.
- Quoted text, questions, model replies, retrieved content, private/local-only
  messages and ambiguous requests never auto-create. No inferred date/time,
  arbitrary MCP, read/update/delete, batch overwrite or additional cloud grant.
- Stable request ID, duplicate suppression, credential checks, CAS and uncertain
  result handling remain intact. No automatic retry after uncertain delivery.
- Implementation scope: Laurentina `core_tools`, `core_aetiva`,
  `core_aetiva_api`, Gate entry composition and existing connector/card UI;
  regression tests and ADR update. Reuse existing storage; no AETIVA D1,
  task protocol, Vault format, Access change or new external service.
- Verify direct opt-in/revocation, source provenance, connector changes,
  provider independence, duplicate/restart/race/error cases with synthetic data.
  Update the formal Mac app only after native acceptance and the existing safe
  backup/update flow. No real-account test write without a user task request.
