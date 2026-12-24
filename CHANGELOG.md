# 变更记录 · Changelog

## 0.2.0 · 2026-12-24 · 预发行

- 默认沿用现有画面在聊天中解释。遇到具体卡点，能在八个部件间选用九种静态补图。支持直接选中某一环、撤回一次、收起和离线点选。
- 补图复用主图、帧位置和原解答。工具游标可带最多三个前序步骤。拒绝过期与不相容的补图，处理取消、保存限制、后台暂停、延迟回执和旧快照。
- 保留三项工具、内嵌首选项、原生输入框、复制回退、锁定依赖、MIT 和只读 CI。新增交互、资源开销与可访问性回归。上一版有 Android 内嵌实测，新版真机表现待复验。

Ordinary questions should stay in chat. Nine optional visual explanations show intermediate causes without replacing the main diagram. A bounded cursor preserves earlier steps across supported views. Undo, offline access, delayed results, cancellation and legacy snapshots are covered by regression tests. Android and host model decisions still require testing on this build.

## 0.1.3 · 2026-12-24 · 预发行

- 模型调用时首选内嵌，保留全屏能力。宿主支持时可点「请求内嵌」。Android 连续对话显示仍须真机验证。
- 全屏横屏空间有限时，图和本课讲解并排显示。复制回退滚动到完整提示，支持重新全选。读图说明显示版本号。
- 延迟的追问不再被自动打开的第 1 步挡住。保留旧版匿名快照格式、三项工具、依赖、MIT 许可及只读 CI。扩展模拟宿主和触控回归。

This prerelease prefers inline display, compacts short fullscreen views and improves manual copy. Delayed follow-ups no longer compete with an automatic reset. The host controls presentation and reply visibility. Android acceptance is pending.

## 0.1.2 · 2026-12-18 · 实验版

- 原创代码、课文和图示采用 MIT 许可证。单文件 HTML 内嵌声明，两个 ZIP 均附带 LICENSE。第三方声明保持原文。
- 双语首页先介绍离线用法，署明项目发起人与维护者。维护者决定是否合并拉取请求。
- 沿用 0.1.1 的课程、交互、依赖和 CI。版本号、MCP 资源地址与分发校验随本版更新。旧候选标签保持原义。

This experimental version adds the MIT license for original work, retains third-party notices, credits the maintainer and checks the license in the distributed files. The lesson, interaction logic, dependency versions and CI are unchanged.

## 0.1.1 · 2026-12-18 · 实验版

- 提供面向长期公开开发的源码快照。沿用 0.1.0 的课程、SVG、状态机、MCP 实现和只读 CI 工作流，更新项目名称、版本和使用说明。
- 增加对托管实例、内部链接、签名链接和部署配置的检查。打包时核查锁文件的许可字段与分发物里的第三方声明。
- 补充双语入门说明和手机验收路径。ChatGPT 原生输入框与 vivo 真机仍需单独验证。

Experimental source snapshot based on 0.1.0. It keeps the lesson, application logic and workflow, adds checks for internal links and dependency notices and documents unverified host behavior.

## 0.1.0 · 2026-12-18 · 原型

- 完成四步 SSD 互动课、两个阈值样本、部件选择、暂停、返回和复制追问。
- 提供离线 HTML、MCP Apps 视图、三个只读工具、HTTP、Worker 和桌面 stdio 入口。
- 固定运行时与依赖，加入触屏回归、输入校验、隐私检查和可复现构建。

Initial prototype with a four-step lesson, portable HTML, an MCP Apps view and local regression tests. The exportable source history starts from the 0.1.1 snapshot.
