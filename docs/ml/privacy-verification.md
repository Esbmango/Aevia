> Historical Privacy Gate verification below. For current ML-002 results, browser checks and remaining gaps see [ml002-verification.md](ml002-verification.md). Real task actions and synthetic offline M2 infrastructure are now implemented; production learned inference, real-data training and external sharing remain disabled.

# Privacy/verifiability verification record

Scope: the M1 privacy extension before M2 training. No statement here certifies security, regulatory compliance, causal benefit or full auditability. All automated behavioral data and evaluation reports are synthetic fixtures, including explicitly labeled live-shaped inputs used to test production eligibility checks.

## Implemented safeguards and checks

| Requirement / intentional violation | Implemented protection | Verification |
| --- | --- | --- |
| Collection without consent | Collection flag defaults off and is checked within atomic write | Default-off and queued-write-after-revoke tests |
| Training/transfer without separate permission | Independent fields; enabling either is refused; production capabilities hard-disabled | Consent and release-gate tests, including forged enabled fields |
| Cross-account access | Server-derived namespace, browser account checks before/after operations, scoped vault key, account AAD, snapshot/trace ownership | Identity, session account-switch, mixed partition, ciphertext-swap and foreign-trace tests |
| Plaintext leakage at rest | AES-GCM vault with non-persisted passphrase-derived key; old plaintext browser factory locked down | Real Web Crypto round trips; stored envelope checked for absence of known fixture text, features and passphrase |
| Wrong password/tampering | Authenticated decryption fails without overwriting prior data | Wrong-passphrase and ciphertext mutation tests |
| Stale unlocked key | Lock invalidates in-flight writes; rekey changes salt/key atomically | Lock-during-transaction and rekey/reopen tests |
| Future/late input leakage | Occurrence and ingestion cutoffs, fixed rule window and digest recomputation | Future events, later ingestion and future-window injection tests |
| Missing/forged trace | Strict schema; status is not trusted; no unrestricted raw-data fields | Missing/malformed/extra-field tests |
| Invented feature/output/explanation | Independently recompute the known rule and explanation | Separate feature, digest, output and narrative mutation tests |
| Insufficient evidence/invalid model | No production learned model is admitted, probabilities suppressed | Unknown/outdated/model-candidate tests and safe fallback assertions |
| Evaluation/calibration drift | Future-registry metadata/metric preflight | Intentionally regressed Brier, calibration, stale report, missing coverage and sample-floor tests; does NOT prove reported evidence is truthful |
| Unexpected transfer | No behavioral transport installed; attempted-transfer trace denied; only same-origin identity GET has network access in module source | Runtime fetch-spy, identity-request/no-body checks and source-boundary regression test |
| Revocation/deletion/retention | Atomic removal of traces on consent/data changes; generation checks; full erase resets consent | Revoke, task erase, full encrypted erase, stale generation, expired event/decision tests |
| Overrides/autonomy | Annotate decision only; no task/reward state mutations | Original input/output/events preserved in override test; source-dependency guard |
| Restart/storage failure | Reopen encrypted snapshot with correct key; unsupported/quota errors return unavailable | Reopening, corruption, quota, capacity and absent-storage tests |

`npm test` runs existing PWA protections plus foundation/privacy tests. `npx tsc --noEmit` checks the full app. Focused ESLint checks include the behavioral code, new component, endpoint and tests. The final run passed 53 tests (49 behavioral foundation/privacy tests plus 4 PWA tests), full-app TypeScript, focused ESLint with zero warnings, the synthetic demo and whitespace checks. The delivery report records production build and publication identifiers.

## Browser verification performed

The local preview initially lacked its local-only D1 table. The existing initialization SQL was applied to the empty local database; no production database or migration was changed. The normal Today screen then loaded, and Settings displayed the locked privacy section in the current narrow browser viewport. Labels, passphrase input, explanation of default-off behavior, deletion disclosure and ordinary task navigation were visible. No passphrase or production consent was changed during browser inspection.

The full unlocked Settings interaction path was not exercised with a real user's passphrase. Encryption, consent/revoke/delete, account-switch and override paths were tested through the actual library with synthetic state and mocked authentication/storage boundaries. Manual browser acceptance of unlock/export/rekey/delete across Safari/iPhone/installed PWA, accessibility review and live multi-account session testing remain additional release verification, not completed guarantees.

## What remains outside these guarantees

- Manually seeded M1 partitions under unrelated developer-supplied IDs are not automatically enumerated or migrated into an authenticated account. Matching plaintext partitions fail closed and can be explicitly erased; cleanup of unrelated test identifiers remains with the originating test/profile.
- Local storage is still same-origin storage. XSS, malicious extensions or compromised app code can access plaintext while unlocked or capture a passphrase. Non-extractable Web Crypto keys are not hardware isolation. Dropped JavaScript references do not guarantee memory zeroization.
- Account binding relies on Sites correctly providing trusted authentication headers. Browser before/after checks are not server-side authorization for arbitrary local data. Hostile same-origin code, complete browser-profile access and all session races are outside this test proof.
- The transfer regression tests are not packet capture, a browser sandbox or comprehensive data-loss prevention. No future provider/analytics adapter may be enabled merely because these tests pass.
- Retention is lazy; closed/locked browser storage is not swept in the background. Full deletion cannot recall downloaded plaintext exports, OS/browser backups or information a user already shared elsewhere.
- Audit digests compare against retained source data; they are not signed independent attestations. Restoring an entire old encrypted snapshot can roll back local consent/generation counters. Rollback resistance would require a separately designed trusted monotonic mechanism.
- Rejected candidate raw inputs are intentionally discarded. Reason codes describe validation at the time, but a later auditor cannot fully reconstruct a discarded malicious candidate. Deletion takes priority over keeping enough evidence for historical reproduction.
- Model-evaluation metadata is not verified against real artifacts/datasets yet. Thresholds are preliminary review gates, not validated statistical adequacy. M2 still needs authorized data, observation coverage, censored outcomes, model-artifact binding and held-out evaluation/calibration.
- Future training caches/models require lineage and explicit deletion/retraining/unlearning handling before activation. There are no such artifacts now; this release does not claim to unlearn a trained model.
- Nondeterministic LLM/model providers are unsupported; no retrospective LLM-generated explanations are accepted.

## Release boundary

Core task management remains independent. M2 training, learned inference, external transfers and automatic task collection remain disabled/unimplemented. Privacy settings authorize purposes without granting an unavailable capability. This gate must be retained when future model adapters are introduced, with the unresolved items above reviewed as part of that change.
