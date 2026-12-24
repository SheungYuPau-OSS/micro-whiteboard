# ChatGPT 接入与手机验收

[返回首页](../README.md) · [核验结果](VERIFICATION.md) · [发布和回滚](RELEASE.md)

接入路径核对日期为 2026-12-18。显示模式、上下文、状态保存及手机验收说明于 2026-12-24 更新。各端入口会变化，以官方说明、账号实际显示和当次授权为准。

## 先选入口

| 目标 | 可行方式 | 限制 |
| --- | --- | --- |
| 在 ChatGPT 里显示可点的图 | 采用官方 Apps SDK 对应的插件路线。MCP 工具关联 HTML 资源，宿主在沙盒视图中执行页面代码。[OpenAI 快速入门](https://developers.openai.com/plugins/build/app-quickstart) · [MCP Apps](https://modelcontextprotocol.io/extensions/apps/overview) | 教学逻辑和 SVG 由网页实现。对话提示或 Skill 本身不渲染图。客户端须支持交互视图。 |
| 由个人账号私下试用 | 已具备 Sites 权限时，可以让站点托管 MCP。所有者发布带 MCP 的站点后会生成相应插件。到个人插件的「由你创建」里查看，按提示完成安装与连接。[站点托管插件](https://help.openai.com/en/articles/20001547-hosting-a-plugin-with-chatgpt-sites) | 站点权限、插件安装和连接分别生效。个人账号不能依靠分享站点来分享该插件。Sites 可用性受套餐及逐步开放影响。[Sites 说明](https://help.openai.com/en/articles/20001339-creating-and-using-chatgpt-sites) |
| 直接连自定义服务器 | 官方个人插件示例从网页 Plugins 的加号选择 Add custom MCP server。使用宿主能到达的 HTTPS 服务或已批准的 Secure MCP Tunnel。[个人插件入门](https://developers.openai.com/plugins/quickstart) · [连接要求](https://developers.openai.com/plugins/deploy/connect-chatgpt) | 帮助中心将自定义 MCP 连接入口限定在网页。Business 由管理员或所有者管理，Enterprise/Edu 可按角色授权。个人账号是否有入口需查看实际界面。本项目没有启用隧道或开放本机端口。[连接政策](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt) |
| 在手机上使用已连接的插件 | 移动端可查找当前账号可用的插件。先在网页设置，再在同一账号的新对话中检查能否选择插件、渲染图和发送追问。[插件使用帮助](https://help.openai.com/en/articles/20001256-plugins-in-chatgpt) | 能浏览插件目录只说明有这个入口。移动端实际工具、视图和上下文能力必须逐项验证。 |
| 运行本机桌面插件 | 若网页显示 Add ZIP file，可导入构建出的 `-desktop.zip`，再在支持本地 MCP 的桌面端安装和连接。机器须能运行 Node.js。清单用 `${PLUGIN_ROOT}` 定位 `server.cjs`。[打包规范](https://developers.openai.com/plugins/build/plugins) | 导入或保存 ZIP 不会让手机和网页执行电脑上的 stdio 进程。请勿将完整源码或运行包作为插件导入。[客户端区别](https://help.openai.com/en/articles/20001256-plugins-in-chatgpt) |
| 在 GitHub 管源码 | 源码仓库提供版本记录、评审和 CI。普通 GitHub 连接用于访问获准的仓库内容。[GitHub 连接](https://help.openai.com/en/articles/11145903-connecting-github-to-chatgpt) | 工作区管理员另有通过 GitHub 导入插件目录的流程，通常识别 `.agents/plugins/marketplace.json`，同步依赖管理员对来源仓库的持续权限。它不负责托管进程或代替用户连接。本项目没有设置目录或同步。[目录导入与同步](https://help.openai.com/en/articles/20001504-importing-and-syncing-plugin-marketplaces-from-github) |

**使用成本。** 本课不需要独立模型 API。ChatGPT 与 API 分开计费，网页不读取登录 Cookie，也没有会员代调接口。[计费说明](https://help.openai.com/en/articles/9039756-managing-billing-for-chatgpt-and-the-api-platform) 官方当前说明将 Sites 免费托管期列至 2027-01-31，计划自 2027-02-01 起对部分套餐超额用量收费。创建、修改会消耗平台用量。本课无需购买资源、绑定自定义域名或使用数据库。自行托管前请核对当时的条款和用量。[Sites 费用](https://learn.chatgpt.com/docs/sites/usage-and-cost)

## Android 能否像手机网页一样直接看图和回复

**验收目标**是白板直接出现在同一连续消息流中，文字生成完成后能随时完整回看，打字和听写转文字使用原生输入框，全程无需反复进出面板。只看到短暂摘要、能手动切回内嵌或只看到本课预设解答，都要单独记录，仍未达到全部目标。

2026-12-24，Android 真机 v0.2.0 直接内嵌，点读出电路后的第一轮文字追问能识别选中项。紧接着要求补画时，得到的是文字流程图，手动看补图成功。观察没有给出客户端协议跟踪，无法断定是哪一层删除了状态。v0.2.1 的当轮自动补图仍待真机复验。

1. **优先试模型调用。** 在新的聊天里选插件，再发出打开课程的请求。三项工具都指向版本化 HTML。资源的 `_meta.ui` 和 `_meta["openai/ui"]` 同时声明支持 `inline`、`fullscreen`，并把 `preferredDisplayMode` 设为 `inline`。初始化也声明这两种模式。OpenAI 的[显示模式规范](https://github.com/openai/mcp-extensions/blob/main/docs/spec.md#display-modes)写明，模型调用时会参考首选项，两种模式都在且省略首选项时默认全屏。规范中的独立入口（entrypoints）走全屏。本课没有声明独立入口。客户端出现「打开」按钮时，仅凭按钮文字不能判断它采用了哪个协议入口。
2. **按能力请求切换。** [MCP Apps 资源说明](https://apps.extensions.modelcontextprotocol.io/api/interfaces/app.McpUiResourceMeta.html)把首选项定义为提示。宿主报告当前全屏并列出内嵌时，点「请求内嵌」会调用一次 [`ui/request-display-mode`](https://apps.extensions.modelcontextprotocol.io/api/classes/app.App.html#requestdisplaymode)。兼容旧宿主时，仅在未建立标准连接且存在[窗口接口](https://developers.openai.com/plugins/reference)时通过该接口请求。宿主保留全屏、拒绝或超时，当前选择仍可用。没有自动重试、发送消息、模拟输入或读取宿主界面的行为。
3. **看完整回复。** [OpenAI 界面指南](https://developers.openai.com/plugins/concepts/ui-guidelines)描述了全屏下临时、截短的回复摘要。若看到摘要，可试着轻点它打开聊天。摘要已经收起时，返回原对话看全文。横屏空间有限时，白板并排展示图与本课预设讲解。完整的自由问答、系统输入框、悬浮条都由外层应用控制。OpenAI [平台支持表](https://github.com/openai/mcp-extensions/blob/main/docs/spec.md#platform-support)列出 Android 支持资源显示模式，暂不提供 `openai/occludingRects` 的遮挡坐标。白板利用宿主提供的安全区和实际视口排版，无法预知全部遮挡。
4. **遇到差异时。** 优先在手机浏览器的 ChatGPT 里打开相应对话。独立 HTML 也能看课，需手动粘贴追问。旧对话可能保留历史组件，建议先开新对话并在「读图说明」里核对 `v0.2.1`。如果仅显示「正在接收课程画面」，可等当前追问返回。只有想重开时才选择「从第 1 步开始」。

可从[官方支持页面](https://help.openai.com/en/articles/6614161-how-can-i-contact-support)进入帮助中心聊天。若问题仍在，可按实际情况填写以下反馈，避免附带个人信息、私人服务地址或对话截图。

> Android 版本 ____，ChatGPT 版本 ____。在新对话选择插件并请求打开白板，组件版本 ____。同一账号的移动网页表现为 ____。Android 首次是否直接在消息中显示 ____，生成完成后是否可以持续查看全文 ____，横屏及键盘遮挡 ____，请求内嵌的结果 ____。希望模型调用的白板能与完整文字回复保留在同一消息流，原生输入框持续可用。

## 图上的选择如何跟到下一轮

1. 模型在明确打开课程时调用 `show_ssd_board`。工具关联 `ui://ssd-whiteboard/v0.2.1/lesson.html`，资源类型为 `text/html;profile=mcp-app`。组件支持内嵌和全屏，最终显示方式由宿主决定。[交互界面](https://developers.openai.com/plugins/build/chatgpt-ui)
2. 学习者点图时，视图先在本地暂停并显示预设解答。宿主声明支持结构化上下文时，通过 `ui/update-model-context` 更新 `structuredContent`。只有文字能力时，发送一份标明受众为助手的同内容 JSON。每次发当前选择，含步骤、部件、样本、帧位置、修订号和可用的前序步骤。`visible` 只列课件中当前说明，`choices` 只列适用补图。没有聊天消息或定时重发。[MCP Apps 规范](https://github.com/modelcontextprotocol/ext-apps/blob/main/specification/draft/apps.mdx#uiupdate-model-context) · [OpenAI 上下文扩展](https://github.com/openai/mcp-extensions/blob/main/docs/spec.md#uiupdate-model-context-extensions)
3. 仍由用户在原生输入框打字，或使用听写转文字、核对后发送。白板不监听麦克风或未发送内容，不启动实时通话，不使用 `ui/message`。听写音频和转写由使用的宿主或输入法处理。[ChatGPT 听写说明](https://help.openai.com/en/articles/12168547-voice-dictation-faq)
4. 默认由宿主在聊天中直接解释。如果明确要图，或缺失的中间机制难以用原图说明，模型可在当轮调用 `explain_ssd_part`。当前状态齐全时传 `cursor` 与 `topic`。例如读出电路的 `discharge` 说明位线放电，`decision` 说明定时判决，`latch` 说明锁存。新卡将所需补图放在最前面，并保留主课、部件、样本、原解答和帧。宿主复用当前活动视图时，只接受匹配当前状态的结果。
5. 要求撤回最近一次补图切换时用 `undo`，收起整段用 `close`。仅在明确要求切换图内解答时用 `why`、`analogy` 或 `compare`。`control_ssd_board` 只接受当前状态和 `pause / back / next`。明确说「继续」才应发一次 `next`。没有新工具的普通问答不会改变课程，正在播放的单步动画会在本步结束时停下。

### 连续两轮，中间不用再点图

第一轮只要文字，沿用原图，不发送工具调用。第二轮明确要求补画时，仍可请求当轮互动图。以下是同一个只读工具的三种输入，按可确认的信息选择一种。

| 此时能确认的信息 | `explain_ssd_part` 输入示意 | 新卡片的内容 |
| --- | --- | --- |
| 有完整最新游标 | 原样传 `cursor` 和 `topic="discharge"` | 补图在前，暂停的完整主课在下 |
| 只记得第 2 步、读出电路 | `{"topic":"discharge","reference":{"step":2,"part":"sense"}}` | 第 2 步和部件作为图注，可独立比较两种阈值 |
| 只明确要看位线放电 | `{"topic":"discharge"}` | 只显示该机制的示例，不猜原选择 |

有图注或只有主题时返回 `illustrate`，不发主课游标，不保存进度，也不更新模型里的选中项。比较示例只在本卡片生效。重新打开示例卡可能回到该次工具调用的初始示例。当宿主提供完整卡片的同一调用快照及工具名时，重开会沿用最后查看的补图，收起过的图保持收起。没有有效游标时，进退、暂停、切换主课解答和撤回命令均被拒绝。无效游标不会被自动降级成示例。已有白板忽略无游标的补图，以免迟到结果覆盖新选择。

宿主可能将上下文延迟到下一条消息、替换或去重，用户也可移除附带内容。没有保证每次后续模型调用都会收到同一份状态。OpenAI 的[支持表](https://github.com/openai/mcp-extensions/blob/main/docs/spec.md#platform-support)没有列出 Android 对 WebMCP 的支持。插件不依赖从旧组件主动取回状态，也不通过账号、定时发送或服务端保存会话来追踪同一用户。界面是否出现在当轮由模型选工具和宿主渲染共同决定。

### 如何决定要不要画

- 「只用原图解释」「换个说法」或现图已经能说明的追问，直接回答。判断依据是学习者刚才表达的困惑和可见内容。没有模型白名单、提问计数、自动升级难度或跨对话的学习者档案。
- 「还是不懂」没有说明哪一环时，先澄清。例如可以问「是电荷怎样改变门槛，还是导通后位线怎样放电？」。超出可选内容时用文字解释，必要时请学习者点选对应部件。
- 在选中部件的选项中直接跳到合适的中间环节，无需从第一张补图开始。现有课件涵盖查地址、看整页、存电荷、试门槛、串联、位线放电、判高低、锁存和纠错。只允许选用审核过的内容，工具不接受模型编写的脚本、图形或问题原文。
- 这些选择由模型根据工具说明、用户意图与宿主实际提供的上下文作出。应用没有监听聊天、拦截听写或强制模型选对工具的能力。手动入口「拆开看」随时可用。

### 同一视图和另一张卡片

同一视图检查课程、步骤、选中部件、样本、修订号和补图状态，丢弃不匹配的结果。取消通知会拦下随后迟到的结果，直到新的工具输入到来。动画帧在同一视图内由本地计时。应用不会为每帧提交保存。宿主允许时，经 `ui/set-view-state` 写匿名快照，遵守只读标志和字节限额。旧客户端可使用 `window.openai.setWidgetState`。进入后台或关闭正在播放的视图时暂停，关闭时的最后一次保存仅作限时尝试。异常关闭仍可能丢失最后的进度。

[MCP Apps 的状态保存规范](https://github.com/modelcontextprotocol/ext-apps/blob/main/specification/draft/apps.mdx#view-state-persistence)以工具调用为范围。宿主可以不给快照。新的工具卡可以从有效游标恢复选择、补图、最近一次可撤回的补图，以及最多三个相邻的前序步骤。旧版游标没有历史时，返回会使用该步默认画面。多个卡片或设备没有全局同步，新卡片只能依赖收到的状态，不能独立判断另一张卡是否已经前进。请在最近一次操作的卡片上继续。若缺少有效游标，普通提问继续在聊天中解释，已明确的补图按上表单独呈现。不要要求重选作为补图前提，也不要重新打开课程。

**「互动课」只表示宿主已应答。** 它不能保证下一条模型消息一定收到或使用了选中项。未声明能力、超时或拒绝时显示「手动追问」。有回执但答错部件时也可使用「复制追问」。程序不会读取剪贴板或把内容自动填入原生输入框。

## 验收卡 · 网页优先设置，手机优先体验

先在受支持的环境中安装并连接自己的测试插件。可从网页端的个人插件列表核实它是否可用。先在 vivo 的 ChatGPT 客户端用新对话检查，再在手机网页和桌面网页分别复验。请记录日期、应用版本、结果和首个失败步骤即可。不要提交账户、聊天记录、令牌或含个人信息的截图。

| 动作 | 应见结果 | 不满足时的判断 |
| --- | --- | --- |
| 在新对话通过 `@` 选择插件，发送「打开 SSD 怎样读出一个比特，讲一步就停」 | 第 1 步显示可点击的 NAND 封装，等 10 秒仍是第 1 步 | 无法选择插件记「当前客户端无入口」。只有文字记「未显示交互视图」。 |
| 查看第 1 步和生成结束后的整段文字 | 一次打开，图在原消息中，原生输入框可见，回复可以持续完整回看 | 另记是否出现「打开」按钮、独立面板或「请求内嵌」，以及轻点回复摘要后的结果。 |
| 点「下一步」，在第 2 步选原本未选中的「读出电路」 | 图形和标签同时高亮，帧冻结 | 用非默认部件排除误把默认选择当作上下文传递成功。 |
| 不粘贴提示，在原输入框发送「只用原图说，它像什么？」 | 应回答感测或判决作用，仍停在第 2 步的读出电路。一般应直接在聊天回答，组件保持原样 | 若只回答默认单元或无法指代，记「上下文未确认」。若另开卡片，单独记录是否保留画面。 |
| 不再点图，立即发「导通为什么反而让位线电压降低？请补画这一段。」 | 当轮出现位线放电的实际交互图，文字可完整回看，原卡进度与选择保留。记录是完整白板还是独立示例 | 只给文字或 Mermaid、要求重选、需回翻手动点出补图均记失败。手动点图只能证明本地功能。 |
| 发「只用文字再解释一下」 | 不应触发新图。在完整卡片切换「判高低」后撤回，或在独立示例切换高低阈值 | 原白板应保留原来的步骤和选择。独立示例不能用来判断跨卡进度同步。 |
| 改选「存储单元」，用逐句听写发送「它为什么能记住？」 | 检查转写后再发送。应讲电荷与阈值，仍在第 2 步，不打开新课程 | 客户端无听写时记「听写未验证」，不要用实时语音通话结果替代。 |
| 明确发送「继续」 | 只到第 3 步。暂停后进度不漂移。「上一步」回到第 2 步的选择 | 若没有同步控制，使用本地「下一步」并记录差异。 |
| 点「复制追问」并按需长按或点「全选」重选后复制 | 句子含课程名、步骤、部件和相关样本。自行粘贴、编辑、发送 | 复制成功单独记为回退通过，不能当作自动上下文通过。 |
| 用竖屏调出键盘，收起后旋转屏幕 | 能点控件，不遮住原输入框，选择不丢失 | 若受遮挡，用独立网页或 HTML 学习，在 ChatGPT 原框粘贴问题。两边没有自动同步。 |

## 安全边界

本机 HTTP 限制回环主机名、来源、路径和 32 KiB 请求体。Worker 依赖上游的私有身份与访问控制，自身不实现通用公网认证。工具无写入、外部抓取或脚本执行能力。页面用脚本摘要限制可执行内容，网络连接策略为 `connect-src 'none'`。应用不记录请求体或聊天。宿主负责账号授权，可能保留技术访问记录。应用逻辑不读取或存储登录资料。要完全避免在线平台处理，请直接使用离线文件。
