# 微观白板

微观白板让你边看图、边操作，把一个技术问题拆成几步来学。第一课《SSD 怎样读出一个比特？》用四幅原创示意图，带你从硬盘上的芯片一路看到读出电路。

**[下载 v0.1.3 预发行版的单文件 HTML](https://github.com/SheungYuPau/micro-whiteboard/releases/download/v0.1.3/ssd-whiteboard-0.1.3.html)，用浏览器打开就能开始。** 不需要账号、网络或 API 密钥。拿到源码时，先按[本机运行](#本机运行)生成网页。每次演示只讲一步，点一下图上的部件就能暂停、查看解释。

本项目由 @SheungYuPau 发起并维护。欢迎提交改进建议和拉取请求。是否合并由维护者决定。

[English](README.en.md) · [接入与手机验收](docs/INTEGRATION.md) · [测试记录](docs/VERIFICATION.md) · [课程依据和许可](docs/SOURCES.md)

## 用半分钟试一遍

用允许 JavaScript 的浏览器打开网页。文件管理器的只读预览可能不会执行脚本。

1. 在整块 SSD 图上点「暂停」，观察信号和进度条停住。「继续演示」和「重播」都只播放当前一步。
2. 点「下一步」进入芯片内部。点「读出电路」，再选「打个比方」。解释会变化，仍停在第 2 步的同一幅图。
3. 选「存储单元」，比较低、高阈值样本。到第 3 步观察同一读电压能否让单元导通。
4. 到第 4 步看读出结果。点「上一步」恢复刚才的图、样本和选中部件。只有点「从头看」才重新开始。

每步动画最长 6.5 秒。可用 Tab 选控件，按回车或空格操作。开启系统的减少动态效果后，默认直接显示静止画面。

本课用虚构的单比特单元 SLC 演示两个阈值区间。TLC 和 QLC 分别有 8 和 16 个区间。每个单元存几位与芯片堆叠几层是两个问题。[读图说明与技术来源](docs/SOURCES.md)

## 本机运行

使用 **Node.js 24.19.0 和 npm 11.9.0**。初次安装依赖需要联网。下列命令在项目根目录执行。

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run build
npm start
```

打开 [本机白板](http://127.0.0.1:8787/)。按 Ctrl+C 停止。若端口已占用，类 Unix 终端可运行 `PORT=8788 npm start`。服务只监听本机回环地址。构建后的 `dist/index.html` 包含整节课的图、样式和程序，可以单独保存和离线使用。

## 可选的对话追问

**v0.1.3 预发行版** 优先请求在对话中内嵌白板。请在新对话中选择插件，请它打开这节课。点「读图说明」可核对版本。若仍弹出独立面板，且顶部有「请求内嵌」，可以点一次试试。宿主可能保留全屏。横屏空间较小时，图和本课讲解并排显示。

**Android 原生连续消息流仍待真机验收。** 白板能保留课程讲解，完整的聊天回复由 ChatGPT 显示。若要同时回看两者，建议先用手机浏览器中的 ChatGPT。切换到手机网页后，请在同一账号打开相应对话，按需重新点选部件。新版本的打字、听写和自动带入部件也需要分别复验。[验收步骤与官方反馈](docs/INTEGRATION.md)

本地 MCP Apps 客户端可连接 `http://127.0.0.1:8787/mcp`。本机回环地址只能从同一台机器访问。ChatGPT 插件需要在有权限的宿主中安装和连接，移动端的可用能力由客户端决定。源码、网页和插件安装各自独立。仓库不提供共享的在线服务、插件账号或域名。[接入说明](docs/INTEGRATION.md)

在支持交互视图的宿主中，先要求打开这节课并讲一步。点选部件后，在 **ChatGPT 原输入框** 打字或听写转文字，确认后发送。若回答没有指向选中的部件，点「复制追问」，再粘贴并发送。复制受限时长按显示的句子，选区丢失可点「全选」。明确发出「继续」或点「下一步」才应推进一步。独立网页只接受本地操作和提供预设讲解。

## 测试和打包

```sh
./node_modules/.bin/playwright install --with-deps --only-shell chromium
npm run verify
npm run package
```

- Linux 上安装浏览器的系统依赖可能需要管理员权限。已有 Chromium 可跳过下载，用 `PW_CHROMIUM=/usr/bin/chromium npm run verify`。测试使用本机端口 48735。
- `verify` 执行类型检查、构建、Node 与浏览器测试。允许直接导航到本地 HTML 时，可加 `TEST_FILE_URL=1` 加测下载文件。单独运行 `npm test` 或 `npm run test:browser` 前需要先构建。
- `package` 还需要 Python 3.12 标准库。在构建后执行，检查依赖锁、许可声明、源码隐私、工作流权限和两次构建的字节一致性。`artifacts/` 中会生成单文件 HTML、桌面插件 ZIP、运行包 ZIP 和 SHA-256 清单。
- GitHub Actions 在 push 和 pull request 时运行，只读检出。当前工作流不上传产物、不部署、不提交插件目录审核。详见[验证记录](docs/VERIFICATION.md)与[人工版本流程](docs/RELEASE.md)。

## 项目结构

| 改动 | 从这里开始 |
| --- | --- |
| 教学内容 | `src/content/lesson.ts` 存步骤、问题、解答、部件与样本。修改事实时同步更新[来源](docs/SOURCES.md)。 |
| 图与交互 | `src/app/illustration.ts` 绘制 SVG。`view.ts`、`board.css` 和 `shell.html` 管触控、键盘与布局。`offline.ts` 和 `widget.ts` 共用同一视图。 |
| 状态与协议 | `src/shared/board.ts` 控制暂停、选中、历史和过期结果。`src/mcp/` 提供只读工具、资源、HTTP、Worker 和 stdio。 |
| 配置和打包 | `plugin/` 是桌面清单。`.nvmrc`、`package*.json` 和 `tsconfig.json` 定义环境。`scripts/` 执行构建与校验。 |
| 测试 | `tests/*.test.mjs` 测状态和 SDK，`tests/*.spec.ts` 测浏览器与模拟宿主。CI 见 `.github/workflows/ci.yml`。 |
| 文档 | 双语 README 负责入门，`docs/` 记录来源、接入、实测与回滚，`CHANGELOG.md` 记录变化。 |

## 隐私与许可

独立版不联网、不录音、不读取剪贴板。它只在标签页的 `sessionStorage` 存匿名进度，受限时改用内存。嵌入版可向宿主提交当前步骤、部件和帧等有限状态。模型只可调用经过校验的固定工具，不能向白板注入脚本。白板不保存聊天记录，也没有分析服务。登录、听写、对话和基础设施日志由所用平台另行管理。

本版的原创代码、课文和示意图采用 [MIT 许可证](LICENSE)。再分发时请保留版权和许可声明。第三方依赖及参考资料仍按[各自的许可和权利声明](docs/SOURCES.md)处理。`package.json` 中的 `private: true` 用于防止误发 npm 包。公开源码本身不会启用托管服务。

[更新记录](CHANGELOG.md) · [复现和回滚](docs/RELEASE.md)
