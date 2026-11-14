# Sprint 03 — Independent Review + Safe Restart

基线 `abb5b68`，保留 Sprint 01/02 的全部提交；分支 `integration/ml004-personal-beta`。开始时工作区干净。
先只读审查，再修复有证据的问题，再实现 Restart。独立审查代理没有参与实现，做了源码审查、SYNTHETIC 诊断及独立临时编译；不以旧报告作为结论。
未操作 main、生产 v14、生产数据、云资源或真实账号；未推送/部署/调用模型/训练。

## A. 独立审查发现与处理

下表前四项位置指 `abb5b68` 基线；后续位置指本轮实现。未发现有充分证据的 P0，结论只覆盖本次审查路径，不是整体安全证明。

| 级别 | 代码证据与复现 | 处理 |
| --- | --- | --- |
| P1 | `components/quick-task.tsx:18`、`lib/quick-task.ts:10`：写入成功但响应丢失 → 重读 → 仅纠正首尾空格 → 新 ID 产生同一规范标题的重复任务 | `resolveQuickAttempt` 按 Task Schema trim 后的标题复用**同一内存 attempt**，并保留原 ID；实际组件浏览器流程只显示一项 |
| P1 | `components/life-editor.tsx:28`：`[A:true,B:false]` 文本重排为 B/A，按行号把 true 转给 B | `editorSubtasks` 不再转移状态；存在完成记录时文本列表只读，并拒绝不安全改写；未完成部分仍可走拆解预览 |
| P2 | `components/time-tracker.tsx:6–7`、`lib/time.ts:16`：墙钟跳变使耗时突变/负数钳零，没有异常提示 | 显示层比较 wall/monotonic 差值；不可信时显示“待核对”，不改 timer 时间戳或任务 |
| P2 | `tests/browser/integration.tsx:47` timer transport 不是生产 route；原 `quick-task.test.ts:23` 没经过组件标题变化逻辑 | 补实际 QuickTask 浏览器丢响应流程；仍明确区分模拟身份/仓库/timer 与真实远端验收 |
| P1（本轮复审） | 在途确认期间本机提示被撤回/替换，旧响应仍可能设置 cursor；新任务渲染早于 effect 清理时旧提示可能套到新索引 | 验证结果绑定完整内存源快照；加入 raw slot/account/epoch/选择撤销代次 lease，读取后再取 TaskSession lease；设置 cursor 前最终重验 |
| P1（本轮复审） | Restart 重读使“读取中打开旧 Editor → 新 revision 到达 → 旧 draft 保存”成为可达覆盖路径 | `app/page.tsx:69` 的 `saveEditor → assertEditorSave` 在 upsert 前比较 opened 完整快照、ID/kind；拒绝后保留 draft；忙碌按钮禁用只是辅助 |
| P2 维护风险 | `HomeContent` 仍集中接任务、奖励、财务、计时及设置，原通用 upsert 边界较宽 | 保留唯一任务状态/写入所有者；新增导航存储与 UI hook 分离，不新建任务状态框架；未扩张重构 |

最终独立复核：上述阻断性 P1 已修复，未见剩余 P0、隐式服务器写入或正文落入导航存储。
审查者从当前源码独立编译验证了“同 executionRevision、恢复点已变化也会拒绝旧 Editor”，而非只检查版本号。
原 CAS/epoch/账号重验、精确快照 Undo、局部细化完整输入及父任务奖励独立路径仍在。

## B. 本机 Restart 实现与边界

- 一个可替换的非权威导航槽：`localStorage['aetiva.restart.navigation.v1']`，只保存 `version/accountId/taskId/cycleId/executionRevision/stepIndex/taskDigest/stepsDigest/savedAt`。
- 不保存标题、步骤/恢复点正文、Vault 内容、候选、模型输出或执行 started 标记。schema 严格、raw 上限 2048 字符，不是行为日志或训练数据。
- 必须先认证 ready 且完成服务器任务加载；此前不读写导航槽，不写默认提示。显式选择、开始或暂停选中步骤后才尝试记录。
- 校验账号、task/cycle/revision、未完成位置、步骤顺序摘要与整个任务快照摘要；结果还绑定当前不可变内存源，避免渲染窗口错配。
- 用户点击“核对并选择这一步”后重新读服务器。导航 lease 与读取后的 TaskSession lease 必须持续有效，最后只创建 `started:false` 的内存 cursor；仍需显式开始。
- 手写的当前恢复点先展示入口，本机提示降为次级。保存恢复点会改变完整快照，旧提示保守失效；不影响手写内容。
- 未完成校验时明确写“尚未保存”；写入成功且对应当前选择后才显示保存提示。可清除；不可用/冲突/损坏/过期一律手动重选，不阻断任务。

TTL 为 24 小时；未来时间和到期记录不使用，下次可访问的认证读取会删除。页面关闭时无法定时物理擦除，浏览器也可随时驱逐数据。
登出/确认账号 epoch 改变时尽力清除唯一槽，未知身份暂时隐藏；不因普通刷新先清空提示。存储完全不可访问时不能承诺物理清除，但不会给不同账号使用。
跨标签页 `storage` 事件撤销旧确认并重验；同步 raw 比较减少覆盖，但不是跨进程原子 CAS。竞态最多保守丢弃/替换导航提示，不作为任务进度权威。
现有步骤没有稳定 ID；字段完全相同的未完成步骤互换无法由旧协议识别，提示只表示已验证快照中的位置，不承诺跨重排的语义身份。TTL 也依赖设备墙钟，不是防篡改期限。
浏览器本机导航存储**未加密**；哈希仅匹配快照，不抵御已控制同源脚本的攻击者。它不是 Vault、可信审计历史或数据库备份。

## C. 实际验证

| 检查 | 实际结果 |
| --- | --- |
| `npm test` | exit 0：207 passed / 0 failed，4 PWA + 191 行为/预测/执行 + 12 release；比 Sprint 02 新增 14 项 |
| TypeScript | `npx tsc --noEmit --incremental false` exit 0 |
| 生产构建 | `npm run build` exit 0；已有 chunk 大小、Node experimental glob 和 Vinext 路由分类提示保留 |
| diff / dependency | `git diff --check` exit 0；14 个 schema/writer/身份/隐私/依赖/托管/gate 文件逐字保持基线 |
| 跨版本 | pinned v14/v15/候选的原 serializer、API、Vault/授权及 gate 测试通过；不等于远端数据库恢复 |
| 生产模型边界 | 导入图检查通过；58 个生产 JS 文件没有 Qwen/模型代理/语义 Mock/QA 入口标记 |
| release gate | 干净提交后实测 `allowed:false`、`compatibility_review_required` / exit 1；未绕过 |

失败先行证据：`/tmp/aetiva-sprint03-red.log` 两个旧 P1；`...-race-red.log` 快照绑定/撤回；`...-editor-red.log` 旧 Editor 覆盖。提取旧逻辑作为可测边界后，断言实际失败，再修复。
最终日志 `/tmp/aetiva-sprint03-{tests,tsc,build}.log`，仅 SYNTHETIC。测试覆盖同名/顺序/完整快照、TTL/未来/损坏、删除/完成、预认证、拒绝存储、账号/epoch/异步失效、并发替换/撤回、重建 Store、时钟跳变和同版本恢复点变化。

Chrome 实际 UI 操作（非 React 单元测试）：

- 丢响应后标题和错误仍在；重读看到一项，删除首尾空格重试后仍一项。
- Editor 已有完成列表 readonly，说明可见；不按行号重排完成状态。
- 选择第 3 步，等到本机保存提示后刷新，显示上次第 3 步；确认后仍 blocked/未开始、父任务未完成/无奖励。
- 当前手写恢复点入口优先；任务已 running 时刷新仍不自动选/开始，提示与默认手选入口区分。
- 注入服务器并发修改后点击恢复，重读最新任务并拒绝旧提示，保留手动选择。
- 注入延迟读取，确认中撤回槽并发出模拟 storage 事件，再释放响应，旧选择没有复活。这是同页故障注入，**不是**真实共享远端 DB 的多标签页验收。
- 已确认提示落盘后模拟登出，页面隐藏；重新模拟登录后没有旧提示。模拟存储不可用时仍能选择/开始真实 UI 中的任务。
- 活动计时刷新后仍按时间戳显示；模拟该测试页 Date.now 前跳时显示“待核对”，没有自动停止/改任务。重载恢复正常显示后再手动结束。
- 390×844 实际 viewport：documentWidth=innerWidth=390；已恢复 viewport。截图在仓库外 `../sprint03-evidence/restart-confirmation.png`（相对 checkout 根目录）。

身份、仓库、故障、timer transport 均为 SYNTHETIC；没有执行生产认证、SQL adapter 或真实用户数据访问。
开发中改变 Hook 结构曾触发 HMR Hook-order / 重复 createRoot 警告；已整页刷新后重新执行上述实际流程，未把热更新中间态当作验收，也未据此声称冷启动存在同类故障。
未覆盖：实体 iPhone/PWA、真实登录/登出与 A→B→A、真实共享服务器多标签页、浏览器关闭重开/私密模式驱逐、24h 实际等待、真实 OS 时钟调整/系统睡眠与长时间后台。Store 重建/TTL/后台节流是合成自动测试，不冒充这些实测。
首次加载前就错误的设备时钟（尤其向前偏移）不能仅靠本页 monotonic 对比可靠发现；显示 guard 不是校时服务，不改变已有服务器时间戳规则。

## D / E. 协议、隐私与验收结论

`modelVersion=2`、`taskWriteVersion=1`、Task Core、两个 API writer、timer 协议、DB、Vault/consent/DecisionTrace 格式及 Release 门禁没有改变。
新增的只是本机导航格式 v1。旧客户端忽略它；正文仍走原任务同步，不宣称加密。没有把导航变成行为特征、模型训练或外发数据。

代码层面可以进入下一轮**受控的真实身份/Beta 环境验收**；环境真实接线、资源隔离、远端 CAS/恢复和设备证据仍须先满足。不能直接导入唯一真实数据或宣布日用/生产 GO。
本轮不创建环境、不部署、不扩大访问权限；发布仍 NO-GO，需 release review、数据恢复证据及用户授权。

## F. Engineer Handoff 与提交

- `feb2e36`（5 文件）：QuickTask/quick-task、LifeEditor/task-editor 及 `sprint03-review.test.ts`，修复审查发现。
- `1670cfe`（7 文件）：restart-navigation Store、use-restart-navigation hook、TaskAccountBoundary、AdaptiveExecution、Home、局部 CSS、导航回归。
- `c302abd`（3 文件）：clock-view、TimeTracker、时钟显示回归。
- 本报告的证据提交：browser QA 故障控制、beta-boundary 扩展及本报告。

调用链：显式选择 → hook.record → makeRestartHint / Store.record → 当前作用域/源/slot 重验 → localStorage；不是任务保存。
恢复：hook.read（认证及加载后）→ 完整快照绑定 → Adaptive 提示 → Home.restoreNavigation → 原 session.read → validateRestartHint + 两类 lease → child.isCurrent → started:false cursor → 用户另行开始 → 原 saveExecution/API/CAS。
Editor：保留 opened snapshot → saveEditor → assertEditorSave → 原 upsert/save；409/过期时保留 draft，先核对重读，禁止盲目 rebase。
时钟：wall + performance 样本只影响显示；真正 timer start/stop 仍走原 timerCommand 与 API，不能在时钟异常或任务暂停时自动重放。

定位 Bug：先查 ready/loaded 与账号 epoch，再查 hint 原 slot/TTL/task source/steps digest；在途问题查选择撤销代次和 post-read session lease。不要打印真实 task/恢复点/JWT 来调试。
复现用项目 Node22 跑 `node scripts/dev-integration.mjs`；flow 与 `?scenario=empty` 两个本地场景。新增 fault 按钮只能在 tests/browser 中，不能导入生产。
已保存任务由 Home 唯一 State 负责；导航 hook/Store 不能调用 task/timer API、完成步骤或奖励。不要把两个 generation 合并：同内容重读不能随意撤销合法选择，但撤回事件必须使确认失效。
不随意改 Task Core、Session、API writers、Vault/consent/DecisionTrace 或 release gate。稳定 Step ID/跨设备位置、原子任务计时、真实幂等创建与 Home 拆分属于后续独立设计，不在本轮扩协议。
