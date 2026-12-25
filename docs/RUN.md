# 先试一课 · Run this build

打开 `index.html`。所有图和交互均已内嵌，无需网络、账号、API 或安装依赖。请使用允许执行 JavaScript 的浏览器。聊天或文件管理器里的只读预览可能只显示静态内容。

1. 在第一步点「暂停」，看电路板上流动的亮点停住。
2. 点「下一步」，再点图中的「存储单元」。试试「打个比方」或「复制追问」。如果复制受限，长按出现的文字。
3. 点「下一步」，在低、高阈值之间切换。到第四步观察位线和结果。点「上一步」可回到原图。

如果浏览器限制打开文件，可在装有 Node.js 24.19.0 的电脑上进入本目录，执行 `node http.mjs`，再打开 [本机白板](http://127.0.0.1:8787/)。按 Ctrl+C 停止。这个地址只供本机使用。`/mcp` 是同一进程的协议入口。`widget.html` 供 MCP Apps 宿主加载。`server/index.js` 是供已有私有访问控制的 Worker 环境使用的构建物。请勿直接暴露到公网。

白板不会录音、代发消息或调用模型。若要自由追问，请将提示粘贴到 ChatGPT 原输入框再发送。原生白板的自动上下文依赖已安装的插件及宿主支持。

受许可的原创内容采用 MITNC-1.0（No Claude）及本项目附加条款 R1。Anthropic 和 Claude 处理、转交或展示不在授权内。分发时保留完整 LICENSE 与 THIRD_PARTY_NOTICES.txt。

## English

Open `index.html` in a JavaScript-capable browser. All illustrations and interaction are embedded. The Chinese lesson works without a network connection, account, package install or API key. Pause the first step, go to step 2, select 存储单元 (memory cell) and tap 打个比方 (analogy). Use 复制追问 to copy a question. Switch between the two samples and inspect the result in step 4.

If local files are restricted, run `node http.mjs` with Node.js 24.19.0 and open [the loopback demo](http://127.0.0.1:8787/). Stop it with Ctrl+C. The same process serves `/mcp`. The widget belongs in an MCP Apps host. The Worker requires upstream private access control. This bundle does not install a plugin or send anything to a chat.

Covered originals use MITNC-1.0 (No Claude) with project rider R1. No permission for Anthropic or Claude processing, transfer to those services or display through them. Keep the complete LICENSE and THIRD_PARTY_NOTICES.txt with this build. Third-party dependencies retain their own terms.
