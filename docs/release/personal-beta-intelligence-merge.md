# Personal Beta × Intelligence 07/08 — local integration

2026-11-14. User authorized merging the work; local product integration only. No deployment, push, main change, Cloudflare operation or production-data access.

## Merge scope

- Target: `integration/ml004-personal-beta`, previous HEAD `5cbbe44` (Sprint 01–03 + optional Sprint 04C staging transport and Access evidence).
- Source: `feature/aetiva-intelligence-0708`, HEAD `8a7b25f310fdace30f59fbea65ba8f5aef5dfd8e`; implementation freeze `5cc0c89fee17d6979c4a1c7d0bd3889a1e96e88f`.
- Shared ancestor `968d6d5`; both worktrees clean before merge. `git merge --no-ff --no-commit` merged without conflicts; checks completed before recording the merge commit. Both parents retained for review/reversal of code only.
- Integrated additive provider contracts, strict structured validation, one-shot authorization, cancellation/timeout/budgets, conservative policy, existing Task Core approval bridge, synthetic learning/replay/shadow modules, tests, scripts and evidence.
- No staged differences from target in `app/`, `components/`, staging transport, Task Core state/session/recovery APIs, behavior/Vault, existing prediction pipeline, database/schema, PWA, dependencies or release checker. Existing account/consent/CAS/taskWriteVersion=1/modelVersion=2 boundaries retained.

## Actual verification of combined tree

| Check | Actual result |
| --- | --- |
| `npm test` | **241 pass, 0 fail**: PWA4 + behavior/prediction/staging/intelligence/learning225 + release compatibility12 |
| `npx tsc --noEmit` | Exit0 |
| `npm run build` | Exit0; existing vinext route static-classification warning remains |
| `node scripts/verify-staging-contract.mjs ../release0032` | **29 pass, 0 fail** against clean actual `edac5de` handler/repository, synthetic JWT/JWKS and disposable local SQLite |
| `node --test tests/staging-access.test.mjs` | **2 pass, 0 fail**, synthetic HTTP contract fixtures |
| `node scripts/intelligence-demo.mjs` | Exit0: actual synthetic parameter updates, shadow erase, candidate→policy→confirmed Core proposal; no actual task write |
| `git diff --cached --check` | Passed before merge commit |

Total **272 local automated cases passed** (241+29+2). These are not remote D1, actual OTP identity, physical-device or production-browser acceptance. Previously recorded Qwen evidence is reused, not rerun or rebranded as new model validation during this merge.

## Activation and release remain separate

- The new intelligence modules are merged into the product repository, **not enabled in Today/Flow's production import graph**. Local rules continue as before. GPT/Doubao/Claude transports remain disabled; no paid model, new endpoint or secret is configured.
- Qwen remains Node-only synthetic local evaluation. Its frozen small-sample quality gate failed. Synthetic training is executable; **REAL TRAINING NOT YET RUN**. No real behavioral-data collection or training consent enabled.
- Existing `release:check` is retained. Merged code still requires compatibility review, database recovery evidence and release approval; merging locally is not authorization to publish.
- Main was `8ca8108de258ce47026997506d599f8f6ee396d0` before merge and is checked again after commit. Production Sites v14, D1, Vault and account permissions untouched.
- A/B/C actual OTP, remote CAS/restoration, independent reviewer sign-off and physical Mac/iPhone/PWA acceptance remain incomplete. **NO-GO for production release or important personal data.**

Historical intelligence reports describe their separate pre-merge branch and remain valid evidence for that frozen source. This document records the subsequent combined-tree verification. Start with [the intelligence handoff](../intelligence/engineer-handoff.md) and [Sprint 04/05 handoff](personal-beta-sprint04b05.md). Locate the exact merge with `git log --merges --oneline integration/ml004-personal-beta`.
