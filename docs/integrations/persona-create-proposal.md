# Persona Chat → AETIVA create-only proposal

Status: deferred by the user on 2026-11-17; NOT implemented or enabled.

## Actual boundary

- Laurentina `core_backend.Core._send_locked/generate` handles ordinary chat.
  `ProviderBridge` does not execute AETIVA tools from that chat path.
- `core_tools.ToolRegistry.mcp_servers` currently attaches selected tools only
  to `core_agents.AgentRuntime` Codex/Claude Work runs.
- `Core._confirm_delegation` does not pass selected MCP tools today; merely
  naming AETIVA in chat or enabling its connector does not create a task.
- Existing credential identified by the user grants only `tasks:create`.
  Runtime startup is not yet verified in Laurentina after Keychain installation.

## Proposed first slice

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

## Acceptance before activation

Synthetic success, double click/restart, stale draft, cancellation, Private mode,
disabled tool, missing credentials, audit/storage failure, revoked credential,
timeout/uncertain receipt and prompt injection must be tested. Actual discovery
and one user-triggered create are separate checks. No real secrets inspected,
no test task in the user's cloud account without their explicit request.
