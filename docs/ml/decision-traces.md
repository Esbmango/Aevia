# ML-003.4: optional encrypted recovery history

This section supersedes ML-003.3's memory-only limitation **only for explicitly opted-in history**. The live recommendation remains the same local rule and works while locked or opted out.

- `recoveryHistoryEnabled` is a new, separate consent, default OFF even for existing unlocked/authorized users. Both it and `personalizationEnabled` must be enabled. Event collection and intervention consent are not silently enabled or required for this purpose.
- `recoveryHistorySchema` is a strict projection of the validated live trace, excluding its ephemeral authorization/audit/override claims. It retains rule inputs as booleans, source references, version, timestamps, fixed mechanism explanation and the last bounded user action (`viewed`, `dismissed`, `accepted`, `correction_requested`, `corrected`). It never retains checkpoint prose, titles, text hashes or prompts. `corrected` means an explicit editor save succeeded; `accepted` is only recorded after ordinary resume succeeds.
- Persistence requires the actual `EncryptedVault` adapter and the existing identity-checked `BehavioralSession`. Plaintext adapters are refused. No second database/key/transport was added. The new array resides inside the same AES-GCM snapshot and participates in the existing export, lock, revoke and full-erasure controls.
- Consent revision, session generation and `recoveryHistoryEpoch` invalidate delayed writes. Writes and choices are serialized; duplicates do not append. Clear/delete invalidates pending tickets. Account changes close the session and unmount task UI. A stale response cannot restore a lower history epoch in the UI.
- Both decision arrays share **50 total records**, retained for at most **min(configured retention, 7 days)**. Pruning occurs on store access, not by a background process while locked. Preferences changes invalidate decisions. Recovery history does not depend on event retention because no event evidence is consumed.
- Historical validation replays the same `recoveryRule` using stored metadata, checks rule version, source/revision relationships, account, consent and time bounds. `validated_at_capture` describes the original live check; it is not a claim that the task is still current or that the source prose can be reconstructed. Invalid records are not shown/exported as reliable history; malformed encrypted snapshots fail closed without overwriting them.
- Inspect and clear history in Settings. Checkpoint/task deletion clears matching unlocked history. If deletion happens while locked, source references are reconciled on the next unlock **before history is exposed**; encrypted bytes cannot be selectively erased without the key. Editing preserves metadata as explicitly historical evidence, without copying either old or corrected prose. Downloaded exports/backups are outside in-app erasure.

Old encrypted snapshots parse with history OFF and no records. Older clients' strict snapshot schema rejects the added fields rather than silently dropping history, so downgrading may leave the vault unavailable until the updated client is used; ordinary server task management is independent. The existing task API's legacy-client write rejection remains unchanged.

See [verification and limitations](../research/ml0034-release-readiness.md) and [manual device checklist](../research/ml0034-manual-checklist.md). No persistent history is used for training, ranking or probability prediction.

# ML-003.3: explicitly requested recovery advice (original contract)

`recoveryDecisionTraceSchema` adds an **ephemeral**, strict variant in the same contract file. It reuses decision identity/version fields and audit codes, but is deliberately not admitted to the persisted behavioral `decisionTraceSchema` or vault snapshot. `lib/recovery-policy.ts` owns `manual-recovery-v1` and `recovery-audit-v1`; behavioral policies, consent requirements and the production ML disablement remain unchanged.

- Authorization is the user's task-local **查看恢复建议** action, not an inferred grant of behavioral collection, personalization, training or transfer consent. There is no automatic prompt, history access or recommendation persistence. A locked vault or disabled collection does not prevent this ordinary-task operation.
- Evidence contains task/cycle/revision, account epoch, checkpoint ID/reference/revision/time, task-kind/execution/completion flags and whether each manual field is nonempty. Checkpoint prose, task titles, text hashes, behavioral events and probabilities are excluded. The observation window is the instant of the explicit request, not a claim of continuous behavioral coverage.
- The output references `nextPhysicalAction`; rendering resolves it from the current task only after validation. Generic and historical review actions have no prose reference. The validator recomputes the inputs, missing fields, provenance, branch, output and fixed explanation; checks identity, epoch, version, future timestamps and a 15-minute lifetime; and ignores a candidate's claimed audit result. Failure presents no recommendation.
- Rendering and feedback validate automatically. The UI additionally binds the decision to the original checkpoint value with `sameRecoveryRevision`, so even a text-only change with identical metadata hides the old suggestion. Account changes unmount this state through the existing account boundary. Resume uses the ordinary account-pinned, revision-checked task save.
- Accept/dismiss/correction are bounded choices retained only in component memory. Acceptance explicitly requests resume; dismissal and correction requests do not mutate tasks, points or behavioral outcomes. A correction is not saved until the existing editor succeeds. A separately consented, actual resume may produce an ordinary lifecycle event, without checkpoint prose.

Recovery points remain ordinary server-synchronized task notes, **not** encrypted behavioral-vault records. Reading a suggestion adds no network transfer; saving notes or resuming still uses existing same-origin synchronization and identity checks. No notes are sent to external AI providers.

Reproduction requires the same task snapshot, request time and rule version. The trace verifies the branch and source reference, not the semantic quality or a cryptographically attested historical copy of user prose. Navigation/reload removes the transient trace and override; deleted text is not retained for reproducibility. There is no durable recovery audit archive, hidden telemetry or learned confidence. These checks do not protect a compromised, unlocked browser.

See [ML-003.3 verification](../research/ml0033-recovery-verification.md).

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
