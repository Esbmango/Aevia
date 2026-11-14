# Personal Beta Sprint 02 — Today / Flow

日期：2026-11-13。基线 `7a4c6f9`（含 `a75cfd3`、`b752e94`）；继续 `integration/ml004-personal-beta`。
开始时工作区干净。未修改 main、生产 v14、DB/Vault/任务/timer 协议、依赖或托管配置；未推送、部署或调用模型。

## 交付与 UI 差异

| 之前 | 现在 |
| --- | --- |
| Today 通过 Quick Add → Editor 创建任务；概览/Focus 在任务前 | 顶部直接标题输入，Enter/按钮创建；任务先于概览/可选计时，创建后聚焦新任务的开始按钮 |
| Today 标题栏和空态均有新增入口 | 移除 Today 标题栏重复新增和任务空态按钮；保留全局其他内容菜单、其他页面及 Life Editor |
| 多个相近的 ghost 操作并列，恢复备注占较多空间 | 当前行动一个主 CTA；卡住/暂停/换一步为次级，完整计划、恢复点、整份方案和更多建议默认折叠 |
| 无子步骤主要切换执行状态 | 无需拆解可直接开始，进行中可显式完成整个任务或暂停；复用原 Task Core/奖励逻辑 |
| 刷新进行中任务只提示未保留游标 | 主入口先要求选择本轮行动；选择后才可开始，不能直接“完成”一个猜测位置 |
| 活动计时与任务暂停的关系不突出 | 独立活动计时栏固定可见，明确“暂停任务不会停止此计时”，保留显式结束入口 |

新建默认 0 积分，更多设置仍用原 Editor；不要求分类、能量、粒度或模型。创建只保存，开始是第二个显式操作。
`recentTaskId` 只用于临时列表置前/键盘焦点，不是第二套任务状态或执行游标，不写入存储。
标题过长/空白/多行拒绝；失败时保留标题与相同 attempt ID，重试不能覆盖已进展的同 ID 任务。

## 实际浏览器验收（SYNTHETIC）

Chrome 真实页面；模拟账号/仓库和 timer transport，复用真实 Today、TaskAccountSession、TaskStateAPI、时间戳引擎；Vault 锁定、采集默认关闭。
这不是 Sites/Cloudflare 真实身份、远端 DB、真机或生产恢复验收。

| 用例 | 实际观察 |
| --- | --- |
| A 空 Today → 标题 → 创建 → 开始 | Enter 保存一项；焦点转到“开始任务”；点击后 running，未完成、不加积分 |
| B 已有任务继续 | 原 blocked 任务开始同名第 2 步；只切换执行状态 |
| C 完成并继续 | 双击后 `[true,true,false]`，下一步未开始，父任务 false、积分 0 |
| D 卡住细化 | 本地预览不写入；确认后 `[true,true,false,false,false]`，原已完成项保留 |
| E 暂停/保存/刷新 | 暂停自动打开恢复点编辑；手写下一步保存并保留；运行中刷新明确要求重选，无伪造游标 |
| F 保存失败 | 注入一次失败：标题和 inline 错误保留；重试成功只创建一项 |
| G 快速双击 | 创建只一项；完成步骤不连跳；全部步骤完成后父任务仍 false；显式双击父任务完成后累计仅 9 PT |
| H 账号切换 | 合成 A 的未保存草稿在 B 不显示，A 的行动也不出现在 B |
| I 390×844 | 实际 viewport override，document.scrollWidth = innerWidth = 390；被检查的输入/主要操作目标均至少 44×44px |
| J 计时边界 | 独立活动计时从 00:00:00 继续至 00:00:09；暂停任务未使其消失/停止，单独结束后才消失 |

手机宽度截图 `../sprint02-evidence/mobile-today.png`、桌面截图 `../sprint02-evidence/desktop-today.png` 位于仓库外（路径相对 checkout 根目录）。
临时 viewport 已恢复。桌面键盘 Enter/焦点已测；实体 iPhone Safari、软键盘/IME、安装 PWA、长期前后台计时尚未验收。

## 自动检查与写入复核

| 检查 | 结果 |
| --- | --- |
| `npm test` | exit 0，193 passed，0 failed：4 PWA + 177 行为/预测/执行 + 12 release；较 Sprint 01 新增 6 项 |
| `npx tsc --noEmit --incremental false` | exit 0 |
| `npm run build` | exit 0；已有 chunk >500kB、Node experimental glob、Vinext 路由分类提示仍存在 |
| `git diff --check` / staged check | exit 0 |
| pinned v14 / v15 / 候选兼容 | 原有及 Sprint 01 实际源码跨版本序列化/API/Vault/授权/CAS 测试全部通过 |
| 生产路径 | 导入图检查通过；58 个生产 JS 文件未发现模型/语义 Mock/QA 标记；无新增外发生成路径 |
| `release:check` | 干净提交后实测 `allowed:false`、`compatibility_review_required`、exit 1；没有解除或绕过 |

先添加并运行新增合同测试，实施前因缺少 quick-task/flowPresentation 而失败；实现后通过。这是新接口验收的 red，不冒充已复现的数据丢失事故。
新增测试覆盖：标题默认值/非法输入；同 ID 重试不覆盖进度；失败与“写入成功但响应丢失”的 CAS/重读路径；刷新/跨账号/修订失效的选择；完成与下一步；真实 state API 写入对独立 timer、奖励及重复旧请求的保护。
日志保存在本机 `/tmp/aetiva-sprint02-{tests,tsc,build}.log`，不含生产记录。

数据改动另做写入调用链复核及独立的合同比对/真实 API 测试（不是第二位工程师的人工签字）：

- QuickTask 只保留输入、pending/generation、一次创建的 ID；不直接 fetch/持久化。ID 匹配才允许确认已有创建，标题仅作冲突防护，不用标题推断进度。
- 父任务完成先核对完整任务快照及页面写锁，再复用 `completeTodo → creditAction → save`；步骤完成仍由 `executeStep`，不调用父任务奖励。
- UI 派生函数 `flowPresentation` 不写数据；旧账号/旧 task snapshot 的游标不能成为当前行动。账号/epoch 变化和在途回执仍走原 session 验证。
- 对照 Sprint 01，12 个 schema/writer/identity/timer/dependency/release 文件逐字未变；自动边界检查增加保护实际 `/api/state`、`/api/timer` 路由。
- 所有数据仍由 Home 唯一 State、写锁和原认证/CAS 入口负责；没有组件自行给积分、改任务协议或绑定计时。

## 提交与文件责任

- `006ca36`（3 文件）：`lib/quick-task.ts` 标题构造/重试状态；`components/quick-task.tsx` 输入/错误/防重复草稿；`tests/behavior/quick-task.test.ts` 三项数据验收。
- `777cc7e`（7 文件）：`app/page.tsx` 既有状态/API 接线、入口顺序/焦点、父任务快照守卫；`app/globals.css` 局部响应式/触控样式；`components/adaptive-execution.tsx` 单行动操作；`lib/adaptive-execution.ts` 只读 Flow 派生；`components/task-decomposition.tsx` 主动求助入口文字；`components/time-tracker.tsx` 独立计时说明；`tests/behavior/sprint02-flow.test.ts` 三项恢复/执行/计时边界测试。
- 本报告的验证提交（3 文件）：`tests/behavior/beta-boundary.test.ts` writer 合同比对；`tests/browser/integration.tsx` 空态场景和仅测试 timer transport；本报告。

## Engineer Handoff

- 创建：`QuickTask.submit → createQuickTodo → HomeContent.createTodayTask → quickTaskStatus → upsert → save → TaskAccountSession.write('/api/state') → createTaskStateAPI → repository CAS`。
- 步骤：`AdaptiveExecution.action → executeStep/transitionTask → write → HomeContent.saveExecution → validExecutionUpdate → save`；Continue 只设置内存中下一选择，未自动开始/完成。
- 父任务：`finishTask → onComplete/toggleTask → completeTodo + creditAction → save`。检查重复完成时先看 pending/write lock、精确 snapshot、revision，再看 Task Core，勿在 JSX 重新计算奖励。
- 细化：`refinementTask/Action → TaskDecomposition → validated DecisionTrace → approveRefinement → saveExecution`。只替换选中未完成位置，超过 300 字安全降级。
- 恢复：`TaskRecovery → saveRecoveryPoint → saveRecovery → save`；建议用已有 ML-003 验证/历史边界。普通同步备注不是 Vault 密文。
- 计时：`ActiveTimer/TimeTracker → HomeContent.timerCommand → session.write('/api/timer')`；`useClock` 只刷新显示，时间戳和任务状态各自独立。
- 定位失败：503 先核对存储/连接、保留 draft；409 先重读核对账号/revision，再重试，禁止自动覆盖；“不能完成”先检查是否已明确选择/开始及 cursor snapshot。
- 本地复现：用项目 Node 22 跑 `node scripts/dev-integration.mjs`；`/tests/browser/integration.html?scenario=empty` 为空态，去掉 query 为计划场景。两者独立 SYNTHETIC sessionStorage；测试数据仅在本地 origin 的 `aetiva.synthetic.sprint02.empty` / `.flow` 两个 sessionStorage 键，可在 DevTools 仅删除这两个键；不清理生产 origin 或 Vault。工具不进入生产路由。
- 不随意改：`lib/life.ts`、TaskSession/StateAPI、两个 API writer、`lib/time.ts`、Recovery schema、Vault/consent/DecisionTrace、release gate。变更需要协议/账号/CAS/旧客户端/恢复专项审查。

## 剩余风险与 Sprint 03 建议

游标、预览、未保存草稿和撤销仍仅在内存；刷新不能恢复精确执行位置或未保存输入。CAS 拒绝冲突，不自动合并；响应丢失须重读确认，不能把失败提示当作确定未写入。
活动计时与任务仍无原子关联。未提供离线任务编辑、后台通知、系统时钟突变保证；不能把本地模拟认证/数据库当生产验收。
仍需另一位工程师/用户审查、真实 A/B 身份与隔离恢复演练、解锁 Vault 历史检查和真机 Safari/PWA。现在只允许本地 UX 试用，不是生产/真实日用 Beta 的发布批准。

Sprint 03 优先设计最小本机导航提示：在账号认证和服务器状态加载后，用 accountId/taskId/cycle/revision/精确步骤快照摘要验证提示；失效就要求重选，不按标题匹配，不写完成状态。先审数据最小化、过期/删除和账号清理，再实现。
稳定 Step ID、跨设备游标、task-linked timer 如需持久协议升级，应单独设计迁移/旧客户端拒写/回滚与恢复测试；未经批准不升级。保留 ML-003 用户亲写下一步优先、历史恢复点明确标识；不能拿备注猜执行进度。
