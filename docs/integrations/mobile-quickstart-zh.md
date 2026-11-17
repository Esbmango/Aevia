# 手机接入 AETIVA：Siri 与 Android Gemini

核对日期：2026-11-17。网站为
[AETIVA Personal Beta](https://aetiva-staging.esbmango.workers.dev/)。

| 入口 | 当前状态 |
| --- | --- |
| iPhone Siri → 快捷指令 → 网页确认 | 网页功能已上线；快捷指令需本人设置、真机验收 |
| Android Gemini → 自定义 MCP | Google 提供连接入口；AETIVA 公网 MCP/OAuth 网关尚未部署 |
| Laurentina Persona Chat | 用户决定稍后实施；当前只有 Work MCP 接入 |

## iPhone：设置一次「添加到 AETIVA」快捷指令

不需要 AETIVA 接入令牌或 Cloudflare Service Token。使用 Safari 中当前
已登录的 AETIVA 账号，最后由你在网页确认保存。先用 Safari 登录网站。

在 iPhone「快捷指令」中新建，名称设为「添加到 AETIVA」，按顺序添加：

1. **听写文本 / Dictate Text**。把结果存为变量 `TaskText`。
   如果为空，显示「没有内容，未创建任务」并停止快捷指令。
2. **重复 / Repeat**，次数设为 **32**。在重复内部放一个
   **随机数 / Random Number**，最小 0，最大 9；然后结束重复。
3. **合并文本 / Combine Text**：输入选择「重复结果」，分隔符选「自定」，
   内容留空。得到 32 位数字。
4. **替换文本 / Replace Text**，输入为刚合并的文本，打开「正则表达式」：

   查找：`^(.{8})(.{4}).(.{3}).(.{3})(.{12})$`

   替换为：`$1-$2-4$3-8$4-$5`

   将结果存为变量 `RequestID`。它只是本次草稿的唯一编号，不是密钥。
   不需要第三方 UUID 服务或所谓原生「Generate UUID」动作。
5. **URL 编码 / URL Encode**，输入明确选择 `TaskText`，不是 RequestID。
6. **文本 / Text**，填入下面模板。方括号部分要替换成快捷指令的
   **变量胶囊**，不要把方括号文字原样留在里面：

   ```text
   https://aetiva-staging.esbmango.workers.dev/#aetiva-title=[URL编码结果]&request=[RequestID]
   ```

7. **打开 URL / Open URLs**，输入为上一步文本。

先在快捷指令里点运行，用「SYNTHETIC Siri 接入测试」测试。网页应显示
「从 Siri 添加到 AETIVA」草稿，核对标题和日期后点击「确认添加任务」。
只有网页返回「任务已保存」才算成功。然后可对 Siri 说「添加到 AETIVA」
启动同一个快捷指令，再听写任务。Apple 支持用快捷指令名称启动：
[Siri 运行快捷指令](https://support.apple.com/guide/shortcuts/run-shortcuts-with-siri-apd07c25bb38/ios)、
[重复动作与重复结果](https://support.apple.com/guide/shortcuts/use-repeat-actions-apdc11deb2c1/ios)。

注意：说「明天」目前只是标题的一部分，日期需在草稿中明确选择；不自动
猜日期或时间。保存结果不确定时保留现有草稿，先读取最新状态核对，不要
重新运行快捷指令制造另一份请求。URL fragment 不发给 HTTP 服务端，但
浏览器/快捷指令本机历史仍可能保留文字，因此不用于私密记录。

尚未实测：实体 iPhone 听写、Access 重新登录是否保留草稿、Safari/PWA
跳转、重复提交、Mac/Android 实际同步。没有可安装的已签名 shortcut 文件；
本说明不会提供虚构安装链接。

## Android Gemini：先核对入口，等待 AETIVA 网关

Google 当前说明允许在 **Gemini 网页**添加自定义 MCP 应用，连接后供网页
与移动 Gemini 使用。文档列出美国、18 岁以上、个人 Google 账号、英文及
Keep Activity 开启等限制；以你账号实际可见功能为准：
[Google 官方设置说明](https://support.google.com/gemini/answer/17209137?hl=en)。

你现在可以先在 Android 浏览器打开 `gemini.google.com`，进入：
**设置 → Connected Apps（有时在 Personal Intelligence 内）→ Custom apps**。
只检查是否有「添加自定义应用」，暂时不填写 AETIVA 网站地址或令牌。

原因：当前 AETIVA 对外是受 Service Auth 保护的 REST API 和本机 stdio
连接器。网页首页、`/api/state`、任务 REST URL 都不是可直接填入 Gemini 的
MCP 服务地址；仓库里的 MCP/OAuth 网关仅本地实现，没有上线入口。

后续独立批准该网关部署并验收后，才可以：添加其真实 HTTPS MCP URL →
按服务端注册的 OAuth 流程关联 → 在 AETIVA 只授予 `tasks:create` → 在 Gemini
用 `@` 选择 AETIVA → 确认创建 → 用返回任务 ID 核对。无需把 Cloudflare
Service Secret、AETIVA Bearer 或 Mac Keychain 内容粘给 Gemini。

本轮不开放网关、不改 Access、不新增云端资源或订阅收费服务。当前立即
可用的替代操作是打开 AETIVA PWA，用 Android 键盘听写任务标题并保存；
这属于网页语音输入，不声称 Gemini 已能直接调用任务 API。

## 已撤销授权为什么保留

Settings → 外部工具接入默认只展开未撤销授权。已撤销条目统一收起，
可按需查看；展开/收起不会写数据库、恢复令牌或改变权限。
底层条目继续阻止旧请求重新签发，防止重复授权。没有物理删除接口、
没有释放现有凭据上限；保留的历史条目仍计入原有总上限 100。
不要通过清表或删除回执来清理列表。
