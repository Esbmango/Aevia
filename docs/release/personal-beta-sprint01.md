# Personal Beta Sprint 01 — C1/C2 与规则集成验证

日期：2026-11-13；分支：`integration/ml004-personal-beta`；基线：`1d0c8d8`。
只完成数据正确性及必要规则接线。未 merge ML-004.7、未修改 main、未推送/部署、未接触生产数据。

## 工作保全与提交范围

开始时保留已有 5 个 tracked 修改、11 个未跟踪文件；先保存 tracked 二进制 diff、状态清单及未跟踪文件副本/SHA256。
备份位于仓库外 `../sprint01-before/`，不是数据库或 Vault 备份。没有 reset/clean 或覆盖原工作。

- `a75cfd3`：规则生成/上下文、预览编辑确认、精确快照撤销、可选行为事件元数据；7 文件。
- `b752e94`：执行核心/界面、Today 接线、恢复点编辑钩子、局部完整输入和回归测试；8 文件。
- 本报告所在验证提交：导入边界、实际 v15 跨版本测试、仅本地 SYNTHETIC QA 工具及报告。

## C1 — 撤销正确性

`undoApprovedPlan` 仅在账号+epoch、任务及应用后整个快照（包括 executionRevision/cycle）完全一致时，恢复原始 subtask 快照。
不使用规范化标题匹配撤销身份；同名 `[true,false,false]` 精确恢复，不推断完成状态。
后续开始、完成、重排、恢复点/任务修改、版本变化、跨账号和重复撤销均拒绝。
只恢复步骤数组并增加已有执行修订号，不改变父任务完成、积分或恢复点。
撤销凭据只在内存，刷新/离开后不能撤销；用户仍可手动编辑。

## C2 — 局部细化输入完整性

`refinementAction` 保留选中未完成行动或当前恢复点的完整 nextPhysicalAction。
临时 `scopedAction` 只用于本地规则和上下文摘要绑定；不新增持久字段。
Micro 加入阅读入口，Balanced 加入核对，Coarse 保留原行动；三者都包含完整原行动，禁止套父项目模板。
完整输入超过既有单步骤 300 字容量、含多行或不支持字符时，显示原文并明确拒绝生成，要求手动调整；没有静默截断。
确认再校验完整输入、DecisionTrace、账号/epoch、任务精确快照；仅替换选中未完成位置。
恢复点建议为显式预览/确认后的插入，保留原步骤及恢复点原文。用户仍能主动编辑建议，规则不保证理解全部语义。

## 不变量及生产边界

`modelVersion=2`、`taskWriteVersion=1`、Task Core、TaskAccountSession、CAS、TaskStateAPI、任务/恢复点 schema、Vault、授权和 release gate 保持基线不变。
package/lock、数据库/迁移、托管配置也无变化。
生成器只接受可重现的本地规则；LLM adapter 不被调用；错误规则输出回退到已校验本地策略。
生产导入图和实际 client/server JS 检查未发现 Qwen/模型代理、语义 Mock 或 QA fixture。
生成没有新外发路径；用户确认的步骤仍走原有普通任务同步，不能称为 Vault 密文。
行为反馈只在既有 consent + unlocked Vault 边界内记录引用/粒度，不复制步骤、恢复点或临时上下文正文。

## 实际自动验证

| 检查 | 实际结果 |
| --- | --- |
| `npm test` | exit 0，187 passed / 0 failed：4 PWA + 171 行为/预测/执行 + 12 release |
| 相对 v15 Release-001 | 133 → 187，净增 54 项（含此前选择性集成）；本轮新增 10 项 Sprint/边界/跨版本测试 |
| `npx tsc --noEmit --incremental false` | exit 0 |
| `npm run build` | exit 0；仍有 chunk >500kB、Node experimental glob、Vinext 路由分类提示 |
| `git diff --check` / staged check | exit 0 |
| 实际 pinned v14 + 候选 | 原有 8 项跨版本及 3 项 gate 检查通过；不是生产数据库恢复测试 |
| 实际 pinned v15 + 候选 | 新增双向序列化/API 写入、步骤完成、恢复点/积分、CAS/legacy 拒写检查通过 |
| `release:check` | 干净提交后实测 `allowed:false`、`compatibility_review_required` / exit 1；门禁未解除 |

测试全部为 SYNTHETIC；没有模型调用或个人行为训练。完整日志保存在本机 `/tmp/aetiva-sprint01-{tests,tsc,build}.log`。
源码边界检查不能证明整个浏览器/供应链永远无外发；本次只核对变更路径与构建产物。

## 本地浏览器验证（模拟账号/存储）

Chrome 实际页面，`scripts/dev-integration.mjs` 仅监听 127.0.0.1:5186；真实 Today、TaskAccountSession/API 代码，模拟身份/仓库，sessionStorage 只存 SYNTHETIC。
Vault 锁定、采集默认关闭。此工具不作为生产路由，也未计为真实认证/D1/iPhone/PWA 验收。

- 确认故障后草稿仍在，第二次确认成功；随后撤销同名步骤，DOM 复核 `[true,false,false]`。
- 开始执行后尝试旧撤销，显示明确拒绝，父任务仍未完成、积分 0。
- 超长恢复下一步完整显示，显示“未截断、未生成方案”，页面未崩溃。
- 局部预览保留尾部“只查看、不修改代码、最多5分钟”；没有生成父项目实现模板。
- 合成 A→B→A 不显示另一账号预览/撤销；刷新保留同步步骤及恢复点，内存撤销清除。
- 刷新进行中任务明确要求重选行动，没有声称恢复持久游标。

截图保存在仓库外 `../sprint01-evidence/`；浏览器观测与自动测试相互补充，不代表真实设备或生产验收。

## 剩余 P0、风险与下一步

C1/C2 已有可重复回归证据；允许进入下一步本地 Today/Flow UX 集成，不表示可发布本人数据 Beta。
仍需解决/验收：当前步骤游标刷新后不持久（继续手动重选）、任务暂停与独立 Focus 计时的 UX 边界、真实 A/B 身份和隔离恢复演练、实体 iPhone Safari/PWA/后台恢复、解锁 Vault 历史检查/删除。
并发 CAS 只拒绝冲突，不自动合并；失败/冲突的草稿在当前页保留，刷新不能保证恢复未保存文本。
普通任务同步及设备存储原有风险未消除；本轮测试不能证明零数据丢失或误改风险。
正式发布仍 NO-GO；release gate、数据恢复与人工批准不可替代。下一轮只做低阻力 Today/Flow UX，不扩展模型/协议/基础设施。

## 完整文件范围（22 个）

- 规则提交：`lib/{task-decomposition,task-decomposition-context}.ts`、`lib/behavior/lifecycle.ts`、`components/task-decomposition.tsx`、`tests/behavior/{decomposition,decomposition-context,sprint01-undo}.test.ts`。
- 执行提交：`lib/adaptive-execution.ts`、`components/{adaptive-execution,task-recovery}.tsx`、`app/{page.tsx,globals.css}`、`tests/behavior/{adaptive-execution,sprint01-refinement,recovery-integrity}.test.ts`。
- 验证提交：`scripts/{dev-integration,test-release-compatibility}.mjs`、`tests/behavior/beta-boundary.test.ts`、`tests/browser/{integration.html,integration.tsx}`、`tests/release/sprint01-v15.test.mjs`、本报告。
