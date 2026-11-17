# Authorization list and mobile setup — 2026-11-17

Source commit: `864883e`, branch `integration/ml004-personal-beta`.

## Change

- `components/integration-credentials.tsx`: unrevoked rows stay in the main list;
  revoked rows are in a native, initially closed disclosure. They have no revoke
  or rotate controls. No new mutation, removal API or storage preference.
- `tests/browser/credentials.tsx`: explicit synthetic active/revoked fixtures.
- `mobile-quickstart-zh.md`: exact manual Siri setup, current Gemini prerequisites
  and missing remote gateway. `assistant-setup.md` links the guide.
- `persona-create-proposal.md`: reviewable design only. User deferred Persona
  implementation. No Laurentina source, formal App or permissions changed.
- Retained credentials and receipts still fence replay. This is display cleanup,
  not server deletion or quota reclamation; existing lifetime cap remains 100.

## Verification actually run

| Check | Result |
| --- | --- |
| npm test | 255/255: PWA 4, behavior 239, compatibility 12 |
| Full staging tests | 129/129, no skips; cumulative automatic tests 384 |
| TypeScript | Passed |
| Framework and staging builds | Passed; existing bundle/brand asset warnings |
| Diff / staged credential-literal and private-artifact inspection | Passed |
| Release gate after source commit | `compatibility_review_required`, not bypassed |

Actual local browser component checks, synthetic transport only: revoked row
hidden initially; expand/read/collapse works; only active row has mutation
controls; list refresh retains collapse and makes GET only (POST 0, GET 2);
account switch clears previous active/revoked rows. The QA fixture's simultaneous
connect/remount initially failed closed; explicit list refresh then read the empty
B list. This was not a production account switch or production write test.
No new automated test count is claimed for these browser interactions.

## Existing Staging deployment

- Before: `845c6d7f-0557-4617-a079-c507d6bfee29`.
- After, 100%: `3e72cc1e-d8e0-422c-a466-0fb224a3bf5a`.
- Deployment: `23dac00d-d3b4-449f-8ff2-33fae9ad73f0`.
- Frontend: `/assets/index-kb5PA3pU.js`.
- Worker SHA-256 is IDENTICAL to the previous deployed backend:
  `2e82d72601189258abdd43223da32e167c214662e0149db127b6462efd7c014a`.
- Version readback: all bindings identical, including the same D1 and original
  secret binding names. No SQL, Access change, secret update, new resource,
  task/Vault mutation, production v14 operation or main push.
- Authenticated Chrome loaded the new asset, navigated Today → Life → 设置,
  read real credential metadata with GET HTTP 200, and displayed
  `查看已撤销授权（2）` closed by default. No alert or one-time token field.
- Three anonymous HTTP reads returned Cloudflare 403. The small response did not
  identify an Access login page or the bootstrap body; these are NOT counted as
  proof of Access policy behavior. No policy was changed. Positive verification
  here is the existing authenticated UI and unchanged control-plane bindings.

Rollback: redeploy the previous reviewed UI version if necessary; database
restoration is neither needed nor an appropriate way to undo a display change.

## Still unverified / deferred

Physical Siri/iPhone, Android Gemini, installed-PWA handoff and mobile cross-device
round trips were not executed. No importable signed shortcut or public MCP/OAuth
URL exists. Persona Chat remains unsupported pending its separate implementation.
The existing create-only credential does not gain read/update scopes from this UI.
