# Assistant setup — safe usage and current limitations

Nothing here requires sharing keys in chat. The first-batch staging release now
supports **create / read_today / update** with independent owner grants, and Siri
web confirmation is live. The remote MCP/OAuth gateway remains local.

## Mac / Laurentina

Inspected actual repo `/Users/ethanshan/Developer/Laurentina-Core`, clean `dev` at
`c77fcdf`. Reused:

- `laurentina-core/core_tools.py::ToolRegistry.set/mcp_servers` — explicit enabled
  per-work-task selection, not all plugins by default.
- `laurentina-core/core_backend.py` — existing `tools.list` / `tools.set` actions;
  `preload.cjs` restricts mutations to main-window authority.
- `laurentina-core/ui/plugins.js` and `ui/workbench.js` — register stdio command,
  select it for a Work task; `core_agents.py` passes selected MCP to Codex/Claude.

No other repo, official installation/data, HyMemory, Gate or persona pipeline was
changed. This integrates the existing **Work MCP path**, not a new persona-chat
native tool or a claim that a real natural-language Agent run succeeded.

1. Build using Node >=22.13: `node scripts/build-assistant-runtime.mjs`.
   Runtime: `work/assistant-runtime/stdio.cjs`; companion `schema.sql` stays beside it.
2. In AETIVA Settings → 外部工具接入, explicitly issue a create-only credential
   with intended time zone/lifetime. Keep both that owner token and the personally
   saved Cloudflare Service Token in your chosen secure store.
3. This stdio launcher currently reads Mac Keychain service `app.aetiva.integration`.
   Optional setup, **only when you choose to install it**:
   `python3 integrations/credentials_macos.py --name aetiva-laurentina --include-aetiva-token`.
   Hidden local prompts; no clipboard reading, printed values, environment/URL
   secrets or overwrite of an existing entry. Personal password-manager storage
   is valid, but is not automatically consumed by this Keychain adapter.
4. Use Laurentina's existing tool registration UI with absolute Node executable,
   absolute `stdio.cjs` path and args:
   `--credential-name aetiva-laurentina --metadata /ABSOLUTE/PRIVATE/aetiva-tools.sqlite3 --scopes tasks:create`.
   Do not use an existing Laurentina/Core/Gate/task/Vault database as metadata.
   Current registration UI splits args on spaces: use paths without spaces.
5. `integrations/laurentina/registration.ts` builds the exact `tools.set` payload,
   **disabled initially**. Enable/select it intentionally for one Work task, under
   Laurentina's existing permission/approval lifecycle. No secret belongs in args.
6. User-triggered example: request three synthetic tasks; inspect each result and
   retain request ID/order for retry. Nothing is atomic across the three tasks.
   Today/update tools require separate owner grants. All three scopes are now
   available in the deployed Settings UI; they are never granted by registration.

Missing Keychain values fail closed with generic setup error, no plaintext fallback.
The local launcher opens no network port. OAuth/host audit metadata contains no
task text. It records before IO; capacity/storage errors stop calls. Uninstall by
disabling this registry entry and revoking AETIVA/Service credentials; existing
tasks remain. No real credentials were installed by this round.

## iPhone / Siri Shortcuts — no-secret web confirmation

Do not embed Cloudflare Service Secret or long-lived bearer in a shareable shortcut.
The safe v1 alternative is dictation → authenticated website → explicit confirmation.
The confirmation UI is now deployed. No importable/signed shortcut is supplied.
These are manual setup steps; the actual iPhone action names/flow remain device
acceptance. The earlier guide incorrectly assumed a native “Generate UUID” action;
do not require that action or install a third-party helper to follow this guide.

Create shortcut “添加到 AETIVA”:

1. **Dictate Text** → variable `TaskText`; if empty, show “没有内容，未创建任务” and stop.
2. **Repeat** 32 times; inside it use **Random Number** from 0 to 9. After End
   Repeat, **Combine Text** from Repeat Results with a custom **empty separator**.
   This gives 32 digits. **Replace Text**, Regular Expression on:
   find `^(.{8})(.{4}).(.{3}).(.{3})(.{12})$`, replace with
   `$1-$2-4$3-8$4-$5`. Save its result as `RequestID`. This is an intent identifier,
   not a credential; keep it for retrying the same pending draft. The pattern is
   covered by the parser regression test; physical Shortcut execution is pending.
3. **URL Encode** the original `TaskText` (not the generated ID or the whole URL).
4. **Text** (insert the encoded text and RequestID as Magic Variables):
   `https://aetiva-staging.esbmango.workers.dev/#aetiva-title=[EncodedText]&request=[RequestID]`
5. **Open URLs**. Access may require sign-in. In AETIVA, review/edit title and optional
   real calendar date, then “确认添加任务”. Only that click performs the write.

“明天完成 EC414 HW8” remains a literal title unless the user supplies a date in the
form; no guessed deadline or 20:00 appointment. No device authorization token is
created: current browser Access/account/CAS apply. Logout/revocation blocks writes.
Siri's spoken feedback cannot confirm save before web confirmation. Website shows
success/failure; failed/unknown save retains draft/key and asks to re-read first.
Starting the shortcut anew creates a new intent/UUID, so do not do that for an
unconfirmed retry. Keep the current draft open. Closing it can lose an unsaved draft.

URL fragment is removed after authenticated UI consumes it and is not part of the
HTTP request. Browser/shortcut local history may retain text; do not use it for
sensitive notes. Login redirect fragment preservation, real dictation, iPhone Safari
and installed-PWA handoff remain physical-device tests, not browser simulation claims.

Apple documents [Repeat and Repeat Results](https://support.apple.com/guide/shortcuts/use-repeat-actions-apdc11deb2c1/ios).
No external UUID service, model, permanent secret or automated write is needed.

## Samsung / Gemini and ChatGPT

Chinese device setup and current rollout requirements are in
[`mobile-quickstart-zh.md`](mobile-quickstart-zh.md). Google now documents custom
MCP connection through Gemini web settings for eligible personal accounts; this
does not activate AETIVA's still-undeployed remote gateway.

No custom MCP connector is installed or internet gateway available yet. A mobile
browser can keep using the existing AETIVA PWA normally. Do not distribute machine
secrets to Gemini/ChatGPT or promise Android Live/system-wake tool support.

After separately approved gateway deployment: verify actual account Developer Mode
and supported region/device, preregister its exact OAuth client/redirect, connect
the HTTPS MCP endpoint, select minimal scopes in AETIVA consent, then trigger one
synthetic create and inspect the returned ID. Repeat with read/update only after
independent scope grants. Desktop tool discovery alone cannot certify phone support.

Reproduce local checks: `node scripts/run-staging-tests.mjs` (official SDK QA check
requires its separate ignored installation) and
`python3 integrations/laurentina/verify_registry.py --source /path/to/Laurentina-Core --node /absolute/node`.
These deliberately use disposable data; they do not configure a formal app or run
a real Agent/model. `universal-assistants.md` lists remaining remote security gates.
