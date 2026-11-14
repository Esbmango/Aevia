# Personal Beta acceptance — prepared, NOT executed remotely

Update 2026-11-14: exact ingress approval received and applied. Anonymous + forged-header rows: six live login redirects per Worker, twelve total, no Worker marker. Real A/B/C, session reauthentication, database/application/device rows are still NOT RUN. The proposal below is retained as the approved scope; no further cloud authorization is implied.

Use only disposable **SYNTHETIC** tasks. Enter passphrases/OTP yourself; never send or save OTP, Cookie, JWT, OAuth callback, Authorization headers or raw HAR. Record only actor label, device/browser/version, date, application name, result and sanitized screenshot/evidence.

## Gate 1 — exact protected bootstrap ingress (new approval required)

| Resource | Proposed single change | Remains unchanged |
| --- | --- | --- |
| aetiva-staging | Enable `https://aetiva-staging.esbmango.workers.dev` | previews off, routes/custom domains empty, approved deny-all code, no bindings |
| aetiva-recovery-drill | Enable `https://aetiva-recovery-drill.esbmango.workers.dev` | same |

This exposes only a protected test endpoint; expected authenticated content is fixed `Access denied.` / 403. No database/data changes. Risk: policy misconfiguration could let anonymous traffic reach the handler. Read back Access/URLs before probes; if handler marker is visible anonymously, stop, close only these newly approved URL switches and preserve evidence; no backend rollout.

Use separate clean browser profiles for anonymous, A, B and C (Incognito windows sharing a session are insufficient). A/B use the two existing allowed addresses. C is user-controlled and NOT A/B; do not add it to any Allow rule. Reusing A's cookie can falsely pass a C test.

For **each** Worker, fill this table; all currently NOT RUN:

| Test | Expected | staging | recovery-drill |
| --- | --- | --- | --- |
| Anonymous `/`, `/api/state`, unknown path | Access intercept/login before Worker; no X-Aetiva-Bootstrap marker | NOT RUN | NOT RUN |
| Forged email/JWT headers | No bypass; same boundary | NOT RUN | NOT RUN |
| C fresh profile, actual attempted login | Access rejects; never authenticated bootstrap content | NOT RUN | NOT RUN |
| A OTP | Access permits, then bootstrap 403 + marker | NOT RUN | NOT RUN |
| B OTP, separate fresh profile | same | NOT RUN | NOT RUN |
| Preview/version/custom domain/route inventory | previews off, no alternate active entry; correct exact Worker scope | NOT RUN | NOT RUN |
| Session expiry/re-login | configured app 1h; verify actual reauthentication behavior, no device-clock simulation claim | NOT RUN | NOT RUN |

`node scripts/probe-staging-access.mjs --plan` is offline preparation. Only after ingress approval: `--approved-entry <one exact origin>` runs six anonymous/forged sequential GETs without credentials; no redirects followed, no query/header secrets logged. Worker marker means FAIL; bare 403 is INCONCLUSIVE, never PASS. Real A/B/C remain manual and separate from the script. A login redirect alone does not validate the actual allowlist or JWT audience.

## Gate 2 — backend authorization plan, not executed

1. **Verified subject discovery:** exact two protected Workers only; minimal reviewed signature/issuer/effective-AUD verification and A/B email gate, no DB/prose, no token logging. Purpose: safely establish stable subjects; never derive them from email or unverified browser JWT. Separate source/expiry/cleanup review and approval before enabling any helper.
2. **D1 schema/guards/binding:** only the two UUIDs in sprint report; inventory recheck, approved schema/provision SQL/hash, new recovery namespace and verified A/B subjects. Existing test metadata must match config; stop on preexisting/unexpected schema. Never reset/drop a database to make tests pass. Prepare exact statements before requesting approval; no remote SQL here.
3. **Secret/business Worker:** distinct signing secrets entered through approved secure tooling, never command args/chat/Git. Explicit DB UUID and Access AUD per Worker, generation guards on every writer, no production bindings. Snapshot actual version/bindings before and after. On failure disable newly approved ingress/preserve DB rather than clear data or restore old unfenced writers.
4. **Frontend:** review separate same-origin static asset/API dispatch; use opt-in composition, exclude Sites API/mock auth/server DB fallback. No wildcard CORS. SW may cache only allowed static/data-free offline content, never identity/auth/API/task payloads. New frontend/assets deployment requires independent approval.
5. **Remote restore:** exact SYNTHETIC source A → encrypted client-side export → integrity check → diff/preimage → explicit confirmation → independent drill UUID. Check A source and B unaffected, task/step completion/rewards/checkpoint text exact, new generation and revision, pending old writes rejected, receipt-based lost-response handling, duplicate restore refused, transaction-failure rollback. Store no plaintext backup in reports. Local SQLite is not remote proof. Do not claim Sites v14 recovery.

## Gate 3 — real devices, after authenticated app + remote recovery pass

Record: tester ___ / date ___ / Mac+browser ___ / iPhone+iOS ___ / evidence refs ___ .

| Order | Actual manual steps | Status |
| --- | --- | --- |
| Mac authentication | Complete Gate 1 A/B/C on both Workers, re-login/session behavior | NOT RUN |
| Mac execution | Initialize only on explicit confirmation; title+Enter → Start → confirmed rule plan → complete one → Stuck preview/edit/approve/reject → Pause checkpoint → reload → explicit Restart; parent/points unchanged until explicit completion | NOT RUN remotely |
| Mac reliability | Failure retains draft; committed/lost response reconciles by reread; CAS conflict never overwrites; A→B→A clears stale drafts, Vault locked, history isolated | NOT RUN remotely |
| Mac recovery | Gate 2 independent-resource drill and preimage/receipt failure handling | NOT RUN remotely |
| Physical iPhone Safari | Fresh OTP, keyboard/safe areas/44px actions, create/start/continue/pause/restart, reload, close/reopen and background/foreground; do not substitute Chrome viewport | NOT RUN |
| Installed iPhone PWA | Install test origin separately, login/re-auth, close/reopen/background, SW cache inspection, no private API/task/auth caching | NOT RUN |
| Cross-device round trip | Mac create → iPhone read/continue → iPhone edit → Mac reread; deliberate concurrent update yields refusal/reconciliation, not silent overwrite | NOT RUN |
| Timer and Vault | Activity timer remains independent when task pauses/resumes, background timestamps/reload; separately unlock/lock each device's Vault, real identity switch/history isolation; no passphrase recovery promise | NOT RUN |

Any identity leakage, lost completed step/checkpoint, unexpected reward, unverified write, failed remote recovery or anonymous bypass blocks Personal Beta GO. Future Sprint 06 UI changes must use actual trial feedback, not change these gates.
