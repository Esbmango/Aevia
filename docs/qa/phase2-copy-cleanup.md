# Phase 2 — auxiliary copy cleanup

Source: the approved cleanup table in the batch-1 implementation plan, applied with approval correction 7
(privacy, data-transfer, authorization, security and destructive-operation notices stay visible; nothing that must be
read beforehand goes into a fold). Deleting and folding only; no remaining sentence was reworded.

| Location | Copy | Done |
| --- | --- | --- |
| Today position bar | YOU ARE HERE · 看见现在，走向你选择的方向。 | Deleted; "展开时间线" moved to the Today heading |
| Sidebar timeline marks | PAST · YOU ARE HERE · AHEAD | Deleted |
| Sidebar tagline | YOUR LIFE. ADAPTIVELY. | Already absent at base `346faf4`; kept on the launch screen only |
| Timeline intro | 过去的记录，今天的位置，下一步的方向。 | Deleted (the Focus link stays) |
| Time headings | Focus 把时间留给此刻 / Weekly rhythm 每周时间分布 / Time log 本周记录 | One title each: Focus / 每周时间分布 / 本周记录 (record count kept) |
| Time eyebrow | YOUR TIME, YOUR LIFE | Deleted |
| Install card | Install AETIVA 让生活控制台随手可及 | Subtitle deleted |
| Momentum | Momentum 最近的方向 · 14 DAYS | Subtitle deleted; "近 14 天" |
| Motto history | History · N 个过去的版本 | "N 个旧版本" |
| Today overview | 今天与待安排 / 各币种分别记录 / 按自己的节奏开始 | Deleted; the events tile still shows the first event |
| Quick add dialog | 把新的计划和记录放进你的工作台。 | Deleted; dialog declares no description (no screen-reader warning) |
| Editor dialog | 按自己的计划填写，保存后随时可以修改。 | Deleted; same |
| Quick task input | 只写标题即可。创建后点击开始；需要时再拆解。 | First-use hint (below) |
| Task execution status | 尚未开始 · 无自动完成或催促 | Status kept; repeated suffix deleted |
| Launch screen | 正在连接你的生活轨迹 | "正在连接…" |
| Momentum footnote | 同期记录时间 … · 行动次数与时间趋势，不合成为人生评分。 | Data kept; second half deleted |
| Activity timer | 计时保存后，刷新或关闭页面也不会中断。一次记录一项活动。 | Folded under "说明" |
| Micro decomposition | Micro 的首个动作旨在约 2 分钟内开始；… | Folded under "说明" |
| Decomposition undo | 只在任务与版本完全未变化时撤销。… | Folded under "说明" |
| Local navigation hint | 仅本机导航提示，最多保留 24 小时；… | **Kept visible** — local data-retention notice (correction 7) |
| Decomposition preview / sync | 预览只在本页；确认后步骤作为普通任务内容同步… | **Kept visible** — data-transfer notice (correction 7) |
| Recovery suggestion source | 本地固定规则 · 由你主动查看 / 只使用这条任务备注 · 无需开启行为采集 | **Kept visible** — data-source / consent notice (correction 7) |
| Task meta, timer boundary, time-reliability warning, recovery note warning, privacy page, import/delete confirmations, empty states | — | Kept, unchanged |

## Quick-task first-use hint

- **Trigger:** the hint shows under the quick-task field on a device until the first task is successfully added
  through that field. A failed save keeps it.
- **Storage:** one device-only flag, `localStorage['aetiva-hint-quick-task-v1'] = 'seen'`. No task content, never
  sent to the server, not synced across devices; clearing site data shows the hint again.
- **Rendering:** read with `useSyncExternalStore` (server snapshot "seen"), so there is no hydration mismatch; the input
  references the hint through `aria-describedby` only while it is shown.

## Verification

- 18 interaction tests (2 new for the hint), all passing.
- axe: no new violations (196 → 192 nodes); undersized targets 496 → 494; the moved Today heading link meets 44 px.
- Computed-style diff limited to the two removed elements; screenshots and DOM re-recorded as the Phase 2 reference.
