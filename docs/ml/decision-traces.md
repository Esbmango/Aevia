# ML-002 additions

Task-adjacent `blocked-task-v2` traces include `{taskId,cycleId}` scope and only that execution cycle's eligible blockage count. `outcome-unavailable-v1` traces distinguish `predictionTarget:start` and `conditional_completion`; they expose no probability and mark reliability unsupported. Plain-language UI is directly derived from the validated trace, with expandable input/transfer/reliability/override/audit details. The automatic gate and post-decision read run even if audit details remain closed. User correction annotates only the decision, without changing points or creating failure labels.

See [current architecture](architecture.md) and [verification](ml002-verification.md). The original gate contract follows; it remains applicable except for these registered versions and optional schema fields.

---

# DecisionTrace and mandatory validation

Executable contract: `lib/behavior/decision-schema.ts`. The current production allowlist contains two deterministic rule versions and no learned models. The format is strict: arbitrary prompts, task text, raw event arrays and extra feature fields are rejected.

| Field | Evidence retained |
| --- | --- |
| `decisionId`, `timestamp` | Unique decision and UTC decision time |
| `userId`, `type`, `mechanism`, `version` | Account, intervention/prediction category, actual known rule/model version |
| `featureSchemaVersion` | `decision-features-v1` |
| `provenance` | Local/no-data source, observation start/end, eligible event count/digest, data epoch, consent revision, observation-coverage status |
| `featureInputs` | Only the actual consumed numeric `blockedCount` for the current rule; empty for fallback |
| `missingFeatures`, `excludedFeatures` | Continuous coverage/validated model unavailable; task text, energy, actual duration and synthetic events excluded |
| `output` | Selected action or future independently named start/conditional-completion probabilities |
| `reliability` | Rule: not applicable; fallback: unsupported. No calibrated probability is claimed |
| `explanation` | Known rule reason code and text independently recomputed by the validator |
| `transfer` | This release requires `none`; `attempted` is rejected |
| `userOverride` | Optional bounded choice/correction and timestamp; no free-text personal narrative |
| `audit` | Validator version, passed/fallback status and bounded rejection codes |

Eligible rule input is an account-owned, non-synthetic `step_blocked` event within the seven-day window, both occurring and ingested by the decision time. The SHA-256 digest covers only eligible IDs/types/occurrence times/ingestion times/source, in event-ID order. It does not copy raw records or unused context into the trace. The count is the actual rule input. For a fallback, count is zero, digest is of an empty list, and the window has no duration.

The store and feature pipeline must be trusted code. A digest is an integrity comparison against the current source records, not an independent signature, provenance attestation or proof against a malicious origin. Data epoch/consent revision prevent reuse after known deletion/revocation, but cannot stop restoration of an entire old browser backup. No remote monotonic ledger or rollback-proof hardware exists in this release.

## Enforcement

`store.decide` builds a known rule candidate or receives an untrusted candidate. `enforceDecisionGate` verifies schema, account, consent, timestamps, retention, generations, transfer status and allowlisted version. It then independently recomputes eligible evidence, the exact feature vector, rule output, reliability and explanation. Candidate-provided `audit: passed` is not trusted. All model/prediction candidates are release-disabled, even if they claim good evaluation.

Any critical failure returns a newly generated `safe-none-v1` trace with failure codes only; rejected features, outputs, foreign account IDs and narratives are not preserved. It contains no probability. Storage failure means the UI does not present the proposed recommendation; it reports unavailability and core tasks remain usable. The user need not read JSON to trigger any protection.

Persisted traces are re-audited when inspected. Retention/capacity deletion, task-history deletion and consent changes remove affected evidence conservatively. At most 50 traces are retained for at most seven days, within the same encrypted snapshot as events. Collection and personalization consent are required to persist them; otherwise an explicitly requested fallback can be shown in memory only.

## Reproduction, corrections and explanation

For fixed eligible records, consent, time and rule version, inputs, output and explanation are deterministic. Decision UUIDs, encryption salts/IVs and the time of a new user request are intentionally not deterministic. A correction annotates the original decision rather than rewriting its inputs or output. An override changes no task records, completion labels or reward points. Revocation/deletion wins over historical reproducibility: the system does not keep a shadow log solely to reproduce an erased decision.

No LLM may invent an explanation afterward. Future statistical models must retain their exact transformation/version and decision mechanism evidence. Nondeterministic providers require a declared reproducibility limit, provider/artifact version and sampling controls, with a verification design that does not silently retain raw prompts. None are admitted in the current release.

`auditEvaluationReport` is a future registry-review preflight, not a training pipeline or production model approval. It checks declared temporal/coverage metadata, freshness, sample/class floors, baseline and previous-run Log Loss/Brier regressions, and calibration-error drift. Initial review floors (100 samples, 20 per class), tolerances (0.02 Log Loss, 0.01 Brier, 0.02 calibration drift) and calibration-error ceiling (0.10) are conservative engineering gates, not scientifically validated sufficiency guarantees. M2 must justify/refine them with a declared protocol, uncertainty and real authorized data. A fabricated report can pass metadata checks; production admission still remains disabled.

The transfer field is evidence checked by this module, not packet capture. Tests also prohibit network adapters in behavioral core source and assert no network calls during decisions. These checks do not detect arbitrary malicious scripts or all future exfiltration routes; a future transfer feature requires a separately reviewed broker and integration-level monitoring.
