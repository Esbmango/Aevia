# ML-002 integration threat update

Review baseline: `c003d06b7425b8cf192d3b74953161546794dfe5`. Prior encryption, purpose separation, local-first storage and no-egress rules remain. New risks and controls:

| Risk | Control | Residual limit |
| --- | --- | --- |
| Task from account A saved after login changes to B | Server requires loaded account namespace AND revision; local receipt bound to returned account and live vault session | Depends on trusted hosting auth; compromised same-origin code remains outside protection |
| Delayed event after revoke/delete | Atomic account/consent/data-epoch lease; no offline replay queue; deleted vault instance invalidated | Whole-profile backup rollback is not prevented |
| Failed/ambiguous cloud save logged as an action | Events only after successful response | Successful task with failed local write becomes a missing observation |
| Unobserved time labeled failure | Real action-only coverage, no inactivity negatives; immature/missing/undo labels censored | Real representative coverage and negative labels remain unavailable |
| Stale/forged contextual recommendation | Task-cycle rule, independent trace recomputation, re-read before display; consent/lock/data/task changes clear view | UI unit tests alone are not an independent security audit |
| Synthetic metrics used to activate ML | Synthetic-only trainer; explicit synthetic reports; production flags/model registry closed | Future real model activation requires separate review |
| Retained derived model after deletion | No real model exists; offline source/generation lineage invalidates synthetic artifacts | No claim of machine unlearning, erasing exports or hardware memory isolation |

Security and verifiability remain bounded: encrypted localStorage protects locked copied ciphertext, **not an already compromised unlocked browser**. Traces/digests are local consistency evidence, not externally signed attestations. No Laurentina/LLM/analytics behavioral transfer is implemented. Passphrase loss cannot be recovered. See [actual verification](ml002-verification.md).

---

# Privacy gate: threat model and M1 gap assessment

Scope: AETIVA's optional behavioral intelligence subsystem. This assessment precedes M2 training. It is not a certification, penetration test or claim of regulatory compliance.

## Assets, actors and trust boundaries

Sensitive assets include event metadata, derived features, predictions, corrections, consent, and future training artifacts. Task titles and notes are not behavioral features. Ordinary task management already uses authenticated cloud storage; that existing task flow is separate from the local behavioral subsystem.

Protect against accidental collection/transfer, account-switch mistakes, stale consent, malformed or dishonest model outputs, temporal leakage, retained derived records after deletion, and a copied locked browser-storage file. Also consider same-origin script/XSS compromise, malicious extensions, an unlocked shared device, malicious source changes, browser/OS backups, clock manipulation and network/session failures. Browser-side controls cannot defeat a compromised origin, unlocked process or operating system.

Trust boundaries: authenticated server identity → browser account binding; user consent → local collection/use; encrypted local storage → unlocked memory; event history → feature inputs → audited decision → UI; optional future exports/provider adapters. No behavioral data should cross into D1, Laurentina, LLM providers, analytics or WebMCP automatically.

## M1 gaps found by source inspection

| Priority | Gap | Required response before learned predictions |
| --- | --- | --- |
| Critical | Only collection/intervention flags; no training, personalization or transfer consent | Separate purposes, default off, explicit revoke and versioned consent |
| Critical | No decision gateway, model registry, provenance or output audit | Fail-closed validation; only registered reproducible rules allowed initially |
| High | Browser localStorage contains plaintext; pseudonyms are not encryption | Encrypted vault with keys outside persistent browser storage; locked by default |
| High | Browser identity not connected to trusted authentication | Same-origin authenticated account namespace; revalidate before every UI operation; lock on account/session change |
| High | Deletion only removes raw events, because derived artifacts did not exist | Atomic invalidation of decisions/derived state; no detached audit database |
| High | No inspect/export/revoke/delete UI | Lightweight privacy/transparency section in existing Settings |
| High | No adversarial privacy/provenance tests | Intentionally inject consent, identity, time, schema and model/evaluation failures |
| Medium | Retention only runs while store is accessed | Disclose lazy enforcement; never present expired records; avoid claiming background erasure |
| Medium | Existing tests simulate storage reopening only | Add real cryptographic round trips and UI checks; distinguish remaining device/security testing |

M1 has no models, predictions, LLM calls or automatic UI collection. This lowers present exposure but does not make its plaintext storage or future integration safe by itself.

## Protection design for this change

Use browser Web Crypto AES-256-GCM for a bounded encrypted account snapshot, with fresh random nonces and account/version binding as authenticated additional data. Derive a non-extractable key from a user-held passphrase using PBKDF2-HMAC-SHA-256, a random salt, and 600,000 iterations. Do not persist the key or passphrase beside ciphertext. Keep keys in memory only while unlocked. Require a long passphrase, clear password inputs promptly, lock on page hiding/unmount, and provide explicit erase without requiring the forgotten passphrase. There is no recovery escrow; forgotten passphrases cannot be recovered. This trades convenience for protection of copied storage when locked.

This design does not stop XSS or an extension from observing an unlocked vault or capturing a passphrase. It does not provide hardware-backed key isolation, remote attestation, tamper-proof historical logs or guaranteed erasure from browser/OS backups. A future native keystore/WebAuthn design needs separate platform evaluation. Avoid claiming that changing localStorage to IndexedDB alone would solve origin/script access risks.

Keep event and bounded decision records together under the same encrypted snapshot and deletion lifecycle. Store only features actually consumed by the rule, a digest/count/window for eligible data, mechanism-derived explanation codes and a bounded override. Do not copy raw histories into a separate audit store. Rule reproducibility is supported; nondeterministic models stay disabled until their provenance and verification protocol is implemented.

All personalized learned predictions and training remain unavailable in production. External behavioral transfer remains unavailable even if a legacy/malformed preference claims consent. Only explicit user-triggered local export may create a plaintext download, with an explanation that the downloaded copy leaves vault protection. Core task management must continue when the vault is locked, unavailable or opted out.

## Evidence and remaining review

Implementation/test results will be recorded in `privacy-verification.md`. Unit tests show specific invariants under tested inputs, not system-wide security. Release gates still include real browser checks, account-boundary behavior, manual code review and future independent security review before claiming stronger assurance.

References: [OWASP HTML5 Security](https://cheatsheetseries.owasp.org/cheatsheets/HTML5_Security_Cheat_Sheet.html) describes same-origin/XSS risks in browser storage; [OWASP Cryptographic Storage](https://cheatsheetseries.owasp.org/cheatsheets/Cryptographic_Storage_Cheat_Sheet.html) informs authenticated encryption and key separation; [OWASP Password Storage](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html) informs the PBKDF2 work factor. These references are design guidance, not a compliance attestation for this application.
