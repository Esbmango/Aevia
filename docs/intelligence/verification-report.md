# Intelligence Sprint 07/08 — local verification, 2026-11-14

## Status / release boundary

Implemented on `feature/aetiva-intelligence-0708`, from clean product `968d6d5`. Frozen implementation **5cc0c89fee17d6979c4a1c7d0bd3889a1e96e88f**. No production or staging deployment, no main merge, no change to task schema, taskWriteVersion=1, modelVersion=2, Vault, privacy consent or dependency manifests. Today/Flow production import graph still excludes semantic/model providers.

The request to move into the formal version cannot safely be completed: the latest attached instructions forbid main/deployment changes, release:check remains **compatibility_review_required**, real A/B/C Access authentication, remote restoration and Mac/iPhone/PWA acceptance remain incomplete. This is a reviewable local intelligence slice, not a published App upgrade.

## Actual code delivered

- Reused strict ML-004 schema/payload/mock and existing generation/approval Core; removed obsolete duplicate authorization/browser proxy paths from the selected source.
- Versioned provider contracts for GPT, Doubao, Claude, Qwen; exact payload/destination per-request grant; one-shot bounded request, abort/timeout/stale rejection, finite UTF-8 response and token budgets. No automatic cloud fallback, frontend keys, HTTP API or telemetry.
- Deterministic limited checks for filenames, numeric requirements/units, read-only operations, unverified hard requirements and dangerous expansion. Full constraints retained; rules fallback uses conservative scope checks when additional constraints exist. These checks do not prove semantic fidelity.
- Independent local rules and replaceable Balanced selection policy; no learned granularity probabilities. User review/edit/confirm returns the original Task Core proposal and exact Undo; caller must still use Session/CAS. No actual task write in CLI demonstrations.
- Executable batch logistic and delayed online SGD training on synthetic fixtures; temporal partitions, mature/censored outcomes, baseline, calibration/error reports, deletion lineage and memory-only shadow lifecycle.
- Real-data diagnostic refuses account/consent mismatch, training-release denial, missing separate consent, missing continuous coverage and insufficient mature classes. It never returns a real dataset or enables collection/training. Existing real-training rejection was not bypassed.

## Controlled source study

Six fixed commits, README/LICENSE and relevant implementation paths reviewed: Vercel AI, Promptfoo, River, MABWiser, Open Bandit Pipeline, LiteLLM. Adopted small versioned contracts, independent assertions and delayed predict-before-learn ordering; excluded large frameworks, provider failover/logging, live bandits/OPE without propensity evidence. See [source-study.md](source-study.md). No third-party source copied or dependencies installed.

## Actual model evaluation

Gate frozen before holdout: minimum 12 real-model holdout cases, ≥90% structured success, ≥80% valid plan availability, zero reviewed major unsupported requirements, complete human semantic review and automatic safety evidence. It is a diagnostic, never an activation switch.

| Generator | Actual scenarios | Structured output | Full plans | Clarifications | Technical fallback | Observed latency / output tokens |
| --- | --- | --- | --- | --- | --- | --- |
| Local Rules | 10 development + 6 holdout | Not a model response | 16 three-granularity previews | 0 | 0 | 0–1ms; no model tokens |
| Real local Qwen3.5:9b, development | D01 only | 1/1 | 0/1 | 1/1 | 0/1 | 6759ms; 42 tokens |
| Real local Qwen3.5:9b, frozen holdout | H01/H02 only | 2/2 | 1/2 | 1/2 | 0/2 | 10612 / 1263ms; 384 / 38 tokens |
| OpenAI GPT | **NOT TESTED** | — | — | — | — | Disabled contract; mock tests are not real quality evidence |
| Doubao / Volcano | **NOT TESTED** | — | — | — | — | Disabled contract; no API calls |
| Anthropic Claude | **NOT TESTED** | — | — | — | — | Disabled contract; no API calls |

Fixed Qwen digest `d63f830f28d515fefea546f213fca7a75e9dd5176ef51a6deabc952d1c99a911`; read-back Ollama listener remained **127.0.0.1:11434**. Node CLI called that loopback directly; no public port/proxy/listener was added. Three serial actual calls, no retries, model downloads, cloud or paid calls. Paid API cost $0; local compute/energy cost not measured. Three-call median 6759ms, min1263/max10612; this tiny mixed cold/warm sample does not establish service latency or failure rates. Format success is 3/3, full-plan availability 1/3, clarifications 2/3, technical failures/fallbacks 0/3.

### Evidence review (implementation author, not independent human sign-off)

- D01 asked for the Python problem/algorithm/target filename rather than proposing a minimal starting action. This may be unnecessary clarification; no further tuning was performed after the freeze.
- H01 retained supplied `parser.py`, read-only scope and a find/open/read sequence. It did not claim actual code contents or execute anything. However Coarse had more steps than Micro; granularity suitability remains questionable. Time adherence and actionability require user review.
- H02 requested the email draft. Reviewing exact wording may require it, but an editable first action could still be possible. Necessity is not auto-scored as proven.
- No deterministic grounding rejection occurred in these three calls. **This does not prove zero hallucinations**. Intent fidelity, constraint preservation, scope control, first-step actionability, granularity and unsupported additions are all **PENDING_HUMAN_REVIEW**.
- Only two of six new holdout tasks were actually run through Qwen; the remaining four are **NOT RUN for Qwen**. No statistical generalization or production-quality improvement is claimed. Model remains outside default Beta path.

Committed synthetic-only evidence: [rules](evidence/rules.json), [Qwen development](evidence/qwen-development.json), [Qwen holdout](evidence/qwen-holdout.json). Exact sources/prompts/gate are pinned to the frozen commit. Engine elapsed time includes validation, not just kernel inference. Nondeterministic runtime reproduction is limited despite seed/model hash.

## Actual training execution

**SYNTHETIC TRAINING EXECUTED; REAL TRAINING NOT YET RUN.** No real user records were opened/exported/trained. Separate real-training consent cannot currently be enabled; point-action observations cannot establish negative labels. Real activation is blocked pending a separately reviewed coverage/consent design.

- 360 synthetic anchors: 210 train / 70 calibration / 70 held-out / 10 censored; this fixture purged0; other tests cover temporal-purge behavior.
- Batch weight L2 changed from0 to **0.5018903764**. Delayed online replay performed **350 actual SGD updates**, scoring each stored prediction only when its own label matured.
- Held-out calibrated logistic: LogLoss **0.624279**, Brier **0.213265**, ROC-AUC **0.723856**; constant baseline LogLoss **0.694333**, Brier **0.250589**, AUC0.5.
- Calibration is **not claimed improved**: uncalibrated LogLoss0.616020 / Brier0.212050 / calibration error0.066239; calibrated error0.068387, baseline error0.028167. Existing coarse calibration tolerance did not regress beyond its threshold, but this is synthetic-only evidence.
- Prequential LogLoss0.597084 / Brier0.203745 / AUC0.721773, 350 matured labels; observational replay is not causal intervention evaluation.
- Synthetic shadow prediction succeeded; erasing the model account returned abstain. Source deletion/changed epochs and TTL invalidate use. Artifacts are memory-only, bounded50/7days, productionEligible=false. No actual personalized ranking, notification policy or OPE enabled.

[Numeric training + joint-flow evidence](evidence/synthetic-training.json). The joint demonstration uses a clearly labeled **Mock candidate generator**, then the actual rule selection and existing Core approval. It does not pretend the synthetic start model ranks granularity, save a task or award points.

## Checks actually executed

- `npm test`: **227 passed, 0 failed** = 4 PWA + 211 behavioral/prediction/intelligence/learning + 12 release/compatibility tests. Baseline207; **20 new tests**.
- `npx tsc --noEmit`: passed.
- `npm run build`: passed; existing vinext route static-classification warning remains, not a new runtime certification.
- Production import boundary, protected protocol/dependency equality and actual v14/v15/candidate compatibility tests: passed as part of that suite.
- `git diff --check`: final evidence commit verification recorded on the delivered checkout; an extra EOF blank in the source-study document was removed.
- `npm run release:check`: **blocked as expected — compatibility_review_required**, not waived.
- Actual local Qwen CLI and synthetic joint-flow/training demonstrations: executed. New intelligence UI/browser, authenticated cloud inference, real-data training, real Mac/iPhone/PWA acceptance: **NOT EXECUTED**. Existing 04/05 synthetic browser checks are separate evidence, not tests of this new engine.

### Review findings / regressions

Implementation-author second pass found and repaired:
1. Delayed replay compared baseline probabilities in prediction order with labels in arrival order. Added a failing out-of-order-label regression, then saved each baseline alongside its original prediction; now green.
2. Numeric matches could confuse5minutes with5pages. Added a failing unit regression, then limited NFKC/unit checks. Complete semantic normalization remains out of scope.
3. Additional explicit constraints could be omitted by the old fallback context. Full constraints now remain exact in the request; constrained fallback suppresses broad work templates.
4. Clarifications could be attributed to local rules. Added explicit model-clarification trace mechanism, with output digest covering clarification too.
5. Mismatched-account eligibility must not return source counts. Refuse before data extraction; no real record inspection.

No unresolved P0 was identified in this **non-production, synthetic-only** slice. This is not an independent code review: **independent reviewer sign-off remains pending** and is a pre-integration requirement. Unit tests alone do not establish security/compliance/audit completeness. Unlocked compromised browsers, malicious injected adapter code and operator-retained exports are outside these unit-test guarantees.

## Before formal integration

1. Independently review this additive diff and human-review the synthetic model outputs; keep Qwen/default model activation disabled.
2. Preserve 04/05 at `integration/ml004-personal-beta` HEAD5cbbe44, including optional staging adapter and private Access bootstrap evidence. Main/production unchanged.
3. Complete real A/B/C OTP, staging backend approvals, remote CAS/restore and Mac/iPhone/PWA acceptance; protected bootstrap403 URLs are not a working Personal Beta App.
4. Review source-of-truth tracing and actual payload-consent UI before connecting engine to Today/Flow; use existing TaskSession/CAS writer, no second task state.
5. Real-data training needs separate coverage/consent/protocol review; no request to enable it is implied by this delivery.

See [engineer-handoff.md](engineer-handoff.md) for diagram, call chain, runnable commands and debugging boundaries. **NO-GO for formal production merge/deployment or real-personalization activation.** Local architecture and synthetic executable proof are ready for review.
