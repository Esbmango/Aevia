# AETIVA Chinese / English glossary

The Chinese text is the source; English is a translation that must keep the same meaning, especially for terms that
describe behaviour, data handling or consent. Catalog: `lib/i18n/en.ts` (keys are the Chinese strings).
Review status: drafted during the UI refresh; pending review by a native English reviewer (ChatGPT review agreed).

## Fixed terms

| 中文 | English | Notes |
| --- | --- | --- |
| 恢复点 | recovery point | A note the user saves to restart a task; never "checkpoint" or "bookmark" |
| 暂时跳过 | skip for now | Skipping is not failure; never "skip" alone where the source says 暂时 |
| 撤销 | undo | Reverses the user's own last action; "revoke" only for authorizations (撤销授权) |
| 行为采集 / 事件收集 | behavior capture / event collection | Local, consent-gated; never "tracking" |
| 独立活动计时 | independent activity timer | Separate from task execution; pausing a task never stops it |
| 活动计时 | activity timer | |
| 拆解 | breakdown / break down | Splitting a task into steps |
| 粒度 | granularity | Micro / Balanced / Coarse |
| 步骤 / 子步骤 | step | |
| 行动 | action | |
| 任务 | task | |
| 待办 | to-do | |
| 每日任务 | daily mission | |
| 每日行动 | daily action | |
| 积分 / PT | points / PT | |
| 标语 | motto | |
| 季度目标 | quarterly goal | |
| 本机 / 本设备 | this device | Data that never leaves the device |
| 云端 | cloud | AETIVA's synced storage |
| 授权 | consent (privacy) / authorization (integrations) | |
| 令牌 | token | |
| 口令 | passphrase | Local data passphrase; never uploaded |
| 个性化建议 | personalized suggestions | |
| 本地规则 | local rules | Fixed, deterministic; not ML |
| 工作台 | workspace | |

## Conventions

- Sentence case for buttons and headings; no exclamation marks.
- Keep reassurance clauses that describe behaviour ("not recorded as a failure", "nothing is saved automatically"):
  they are product guarantees, not tone.
- Placeholders `{0}`, `{1}` must survive translation (unit-tested). Measure words (项, 步) may translate to nothing.
- When one Chinese word needs different English in different places, use a context key such as `项目#section`.
- Language names are shown in their own language (中文 / English) and are not translated.

## Known gap (i18n-3, not in this batch)

Messages produced inside business modules (`lib/…`: account loading, completion toasts, recovery policy, breakdown
templates and task-type labels, time formatting) stay in Chinese when the UI is English. Settings shows
"Some explanations are still in Chinese." while English is active.
