# Credential creation incident — 2026-11-16

Fix source: `6e73e7d`, UUID canonicalization: `7c5c2b2`.
Branch `integration/ml004-personal-beta`; starting clean HEAD `8172bad`.

## Read-only findings before any repair

- Expected Cloudflare account, D1 UUID and bindings matched. Live Worker was
  `f4f06bcd-97ae-48e3-b333-71c174fe744f`, advanced scopes enabled.
- D1 already contained **three** active `Laurentina` credentials and matching
  grant rows: America/New_York, 30 days, `tasks:create` only. No token or stored
  token hash was selected. Do not click create again to discover whether it worked.
- The failing tab loaded **`/assets/index-8vlvkQRD.js`**, with no independent
  scope options. A fresh page at the same origin loaded **`index-DxhWrkWZ.js`**,
  displayed all three scopes and read metadata without errors. This demonstrates
  a long-lived old frontend; it does not establish a Service Worker cache defect.
- The old UI accepts only `aetiva_ct1` tokens. Advanced issuance returns `aetiva_at2`
  with `i2_` IDs. Local exact-field reproduction returned HTTP **201**, after which
  the old token regex rejects the response and produces the generic UI message.
  The missing explicit scopes also explain the three create-only grants.
- The original request's Network response was not retained. No historical POST
  status, CPU failure or response body can be retroactively claimed as captured.
  Database writes are independently proven; synthetic 201/parser reproduction
  explains the observed failure. No evidence established an auth expiry, CAS or
  missing-grant-table failure as the cause. Fresh authenticated metadata access
  was valid. No cookie, JWT, HAR, secret value or Keychain entry was inspected.

## Repair

- Advanced owner issuance now requires **explicit scopes and a UUID requestId**.
  Stale UI requests receive `409 credential_client_upgrade_required` before
  credential/grant insertion. No permissive fallback to an unreadable v2 token.
- Canonical request UUID becomes the existing credential primary-key suffix.
  Retained rows fence concurrent/replayed issuance, including after revocation.
  Duplicate requests return `409 credential_request_already_used`, never another
  token or an existing token's plaintext. Upper/lowercase UUIDs are the same intent.
  No new table, task-schema, taskWriteVersion or Vault-format change.
- Credential/grant insertion remains one atomic D1 batch with an in-transaction
  assertion. Ignored or failed grant insertion cannot leave a credential orphan.
- UI has a synchronous single-flight guard. Successful one-time delivery no
  longer depends on a second list request. Received tokens remain masked/in-memory
  through read-only list failures and cannot be fetched again after closing.
- Uncertain mutations lock further changes until a successful **read-only** list
  refresh and explicit user review. No automatic mutation retry. Same-label warning
  makes existing grants visible; no label-based identity matching or auto-revocation.
- Shared response validation checks legacy/current token formats and exact token
  ID binding. HTTP errors, HTML/non-JSON, lost responses and scope changes remain
  fail-closed. Diagnostic UI includes version/method/status/code only, no body,
  credential, JWT, account ID or task contents.
- Existing fresh identity/epoch/generation checks and revision CAS remain. Account
  change/unmount prevents displaying old responses. Normal browser authentication,
  Access policies, permissions, Task Core and history are not bypassed.

## Tests actually executed

An added stale-UI regression **failed first**: expected 409 but observed 201;
116 existing tests passed. After repair:

| Check | Result |
| --- | --- |
| `npm test` | 255/255 (4 PWA, 239 behavior, 12 compatibility) |
| Full staging tests | **129/129**, no skips; 13 additions, total **384** |
| TypeScript | Passed |
| Framework production / staging build | Both passed; existing size/route warnings |
| Diff / credential-literal inspection | Passed; no new dependencies/private artifacts |
| Release gate | Remains `compatibility_review_required` |

New tests cover stale creation requests, current 30-day issuance/parser, missing
or wrong-ID tokens, HTTP status/HTML errors, loss without retry, account/epoch
fencing, concurrent/revoked/cross-account replay, three transaction failures,
ignored grant insertion and uppercase UUIDs. Existing task/import/timer regressions
remain intact. All write tests use synthetic accounts/local SQLite.

Actual isolated browser component tests (`tests/browser/credentials.html`):
double click → one POST/one grant; list failure preserves received token; closing
removes token/reveal control; committed-but-lost response blocks resubmission;
refresh performs GET only and still requires user review; malformed 201 result
does not expose a token; account switch clears the previous secret. QA is not a
deployed route or real-account mutation. Development HMR reset the disposable
fixture during edits; completed scenarios were rerun from an explicit reload.

## Deployment and real verification

- Only existing `aetiva-staging` updated. No remote SQL, schema migration, Access
  change, secret update, task/history write, Vault operation or Keychain install.
- Before: `f4f06bcd-97ae-48e3-b333-71c174fe744f`.
- Initial repair: `6bfbbd4d-157b-4245-abc6-c0fb07960ffa`.
- Final: **`845c6d7f-0557-4617-a079-c507d6bfee29`** (100%);
  deployment **`1b9d73d5-2166-44ae-8e91-bf4ae4d7a74e`**.
- Worker SHA-256:
  `2e82d72601189258abdd43223da32e167c214662e0149db127b6462efd7c014a`.
- Frontend: **`/assets/index-CRsVc_ve.js`**, diagnostic `aetiva-credentials-2`.
  Final backend-only UUID normalization retained this exact frontend asset.
- Control-plane readback: same D1, all nonsecret variables, both secret binding
  names. No new public route/domain/gateway, no paid-plan change.
- Original tab was reloaded only after checking that **no one-time token field
  existed**. Live UI now shows all three choices, the three existing grants,
  no errors, and actual **GET HTTP 200 credential_list_loaded**.
- Four anonymous root/State/credential GET/POST checks were edge-blocked by the
  original Access login (302). This is not a positive signed-in issuance test.
- Original three grants' metadata was unchanged after rollout. No original secret
  read, replacement, rotation, revocation or deletion was attempted.

## User confirmation and metadata reconciliation

The user confirmed seeing and saving an AETIVA one-time token, then identified
the corresponding list record by its nonsecret suffix **bf01cf73**. Read-only
metadata matches that suffix to one of the three existing active `Laurentina`
grants: America/New_York, 30-day lifetime, **tasks:create only**. The unchanged
row count is therefore consistent with identifying an existing credential; it
does not by itself indicate failed token delivery. No duplicate issuance,
revocation, rotation or permission expansion is needed to reconcile this report.

Record token delivery as **user-reported**, metadata matching as verified, and
real Laurentina use as **not yet tested**. The secret was not inspected or tested,
and no live creation POST status was captured. New post-fix issuance and Mac PWA,
iPhone/Android issuance remain unverified. Do not ask the user to generate another
credential merely to obtain a positive test result. Read/update scopes require
separate explicit authorization; they are not implied by this saved credential.

## Handoff / recovery

Use the updated browser window, or explicitly refresh/reopen an old installed PWA
once. Confirm `aetiva-credentials-2` and choose the intended independent scopes.
The three old grants are create-only; new read/update rights require explicit
consent. Old secrets cannot be redisplayed; the user decides whether to revoke or
rotate a specifically selected grant. Never delete or overwrite them automatically.

No D1 rollback is needed. The previous Worker version is a code reference, but it
reintroduces this old-client issuance mismatch; prefer a forward fix or reviewed
temporary stop of credential issuance. Never use database restore to undo a UI
problem. Keep current grants/receipts/tasks; release gate and production v14 remain
unchanged. New diagnostics must never be expanded to log bodies or secrets.
