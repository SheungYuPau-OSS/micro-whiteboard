# 课程依据与第三方许可

[返回首页](../README.md) · [平台文档与支持边界](INTEGRATION.md)

本课使用虚构硬盘，不含品牌、客户资料、个人设备数据或真实测量值。板卡、阵列、单元截面、单元串、位线曲线、图标和动画均用项目内的 SVG、CSS 和 TypeScript 绘制。文字、比喻、几何关系和配色为本课编写。没有复制资料中的插图、截图、视频、字体或商标。外部链接只用于阅读和复核，白板加载时不会请求这些网站。

## 每一步的依据

| 画面 | 教学判断 | 核对来源 |
| --- | --- | --- |
| 1 · 找芯片 | 主控使用映射找到闪存中的位置。封装可含多个晶粒，单个封装里有很多单元。实际读出通常按页完成，本课只追踪一位。 | [Samsung 关于 FTL 与地址映射的说明](https://semiconductor.samsung.com/news-events/tech-blog/a-brief-history-of-data-placement-technologies/) · [Cai 等关于 SSD 结构、纠错与恢复的综述](https://research.ece.cmu.edu/safari/pubs/1706.08642.pdf#page=3) |
| 2 · 看单元 | 绝缘存储区域内的电荷会改变阈值。用一个或多个阈值区间的边界区分编码状态。 | [铠侠 NAND 基础](https://www.kioxia.com/en-jp/rd/technology/nand-flash.html) · [铠侠多比特单元原理](https://www.kioxia.com/en-jp/rd/technology/multi-level-cell.html) |
| 3 · 试通路 | 同一串里，其余单元施加通过电压。对被选中的单元施加读电压，观察它在这次试探下能否明显导通。 | [Cai 等，SAFARI 技术报告 2015-006，第 2.2 节](https://users.ece.cmu.edu/~omutlu/pub/flash-read-disturb-errors_safari-tr15.pdf#page=2) |
| 4 · 读结果 | 选用先对位线充电、再检测是否放电的例子。感测结果会锁存，在完整读操作中还有页缓冲与纠错等环节。 | [欧洲专利局 EP 2201573 B1 所述常见读出方式](https://data.epo.org/publication-server/rest/v1.2/publication-dates/20160413/patents/EP2201573NWB1/document.pdf#page=8) · [SSD 读出与纠错综述](https://research.ece.cmu.edu/safari/pubs/1706.08642.pdf#page=3) |

v0.2.0 增加的九组小图沿用上表的依据。查地址、看整页对应第 1 步。存电荷、试门槛、串联对应第 2、3 步。位线放电、判高低、锁存和纠错对应第 4 步。为回答追问，可以在更早的步骤展开它们。三个小图表示因果关系，不表示等长的时间间隔。所有新增图形由项目内置的几何符号组成，未引入外部素材或依赖。

v0.2.1 在放电图中把位线等效成小电容。按照 `Q = CV`，在电容值近似不变且参照电位固定时，预充后的正电荷减少，位线电压随之下降。存储单元中被隔离的电荷控制通断。实际阵列还会受寄生耦合、漏电和取样时刻影响。[OpenStax《大学物理》第 2 卷 8.1 节](https://openstax.org/books/university-physics-volume-2/pages/8-1-capacitors-and-capacitance)

### 图里省略了什么

- 图中的「芯片」指可见的 NAND 封装。方格阵列、少数串联单元、放大的电荷区和旁边的感测电路是不同尺度的示意。方格位置、电子图标数量、电压棒长度和动画时长没有测量意义。视频帧率、真实纳秒时序或精确电压值无法由图推断。
- SLC 表示一个单元存 1 比特，具有 2 个区间。TLC 为 3 比特、8 个区间。QLC 为 4 比特、16 个区间。芯片的物理堆叠层数独立于这套分类。[铠侠从 SLC 到 QLC 的说明](https://blog-us.kioxia.com/post/2025/01/22/flash-memory-matters-the-alphabet-soup-of-nand-flash-from-slc-to-qlc-and-everything-in-between)
- 本例约定低阈值、导通、位线电压降到判决基准以下对应 1，另一种情况对应 0。字线读电压和感测电路的比较基准有不同的作用。实际器件也会采用其他编码、感测方式、校准和多次读出。
- 切换样本比较的是两个已写好的单元。读操作不会主动编程或擦除单元。这里没有模拟长期泄漏、反复读取引起的读扰、磨损、温度变化和重试。[读扰及其影响](https://users.ece.cmu.edu/~omutlu/pub/flash-read-disturb-errors_safari-tr15.pdf)

以上资料核对于 2026-12-18。参考文献的权利归各自权利人所有。

## Third-party notices · 依赖与许可

独立演示的 JavaScript 只含本项目代码，构建时强制检查。嵌入资源和服务器包含打包、压缩过的依赖。`scripts/build.mjs` 按构建输入收集所用包的许可与声明原文。以下摘要以本版锁文件和构建结果为准，分发时应保留原文。

| 构建涉及的包 | 版本 | 包元数据与说明 |
| --- | --- | --- |
| `@modelcontextprotocol/client`、`core`、`server` | 2.6.0 | Apache-2.0 |
| `@modelcontextprotocol/node` | 2.1.3 | Apache-2.0 |
| `@modelcontextprotocol/ext-apps` | 2.2.0 | MIT（见下方过渡安排） |
| `@hono/node-server`、`hono` | 2.1.13、4.13.27 | MIT |
| `@opentelemetry/api` | 1.9.1 | Apache-2.0。传递依赖，项目未注册采集、导出或分析服务。 |
| `eventsource`、`eventsource-parser` | 3.0.7、3.1.1 | MIT |
| `jose`、`pkce-challenge`、`zod` | 6.3.1、5.0.2、4.6.7 | MIT |

**MCP 上游许可过渡。** 已逐一查阅本版本使用的五个 MCP 包内的 `LICENSE`。五个文件都说明部分旧贡献仍适用 MIT，已获再许可同意及新的代码贡献适用 Apache-2.0。上游文档另有条款。表中的字段只代表包元数据。构建保留每个包的完整声明，不把整组 SDK 统一标成一种许可。[上游许可说明](https://github.com/modelcontextprotocol/ext-apps/blob/main/LICENSE)

- 运行包与桌面 ZIP 都含 `THIRD_PARTY_NOTICES.txt`。构建后也可查看 `dist/ssd-whiteboard/THIRD_PARTY_NOTICES.txt`。Worker 和 HTTP 文件附有声明，嵌入页用不可见的 `template#notices` 附带页面依赖的声明。单独交付这些文件时也要保留声明。
- 直接使用的开发工具有 TypeScript 7.1.2 和 Playwright Test 1.66.1（Apache-2.0）、esbuild 0.28.2 和 Node 类型定义 24.19.5（MIT）、axe-core 的 Playwright 适配器 4.14.1（MPL-2.0）。编译器、测试工具、操作系统字体和浏览器不随成品分发。
- `package-lock.json` 固定依赖的来源、版本与完整性摘要。CI 使用 [actions/checkout](https://github.com/actions/checkout/commit/3d3c42e5aac5ba805825da76410c181273ba90b1) 和 [actions/setup-node](https://github.com/actions/setup-node/commit/949feb2413d6458794dcd2491c4babbbce0c15c1) 的指定提交，不将 Actions 打包进应用。
- 本版原创代码、课文和图示采用 [MIT 许可证](../LICENSE)。该授权不涵盖依赖和外部资料。单文件 HTML 内嵌原作声明，运行包与桌面 ZIP 分别附带 LICENSE。打包或更新依赖时请重新核对实际分发物和上游许可。

### 依赖核查口径

本版锁文件有 76 条外部包记录，含不同平台的工具二进制变体。元数据中 [MIT](https://opensource.org/license/mit) 42 条、[Apache-2.0](https://www.apache.org/licenses/LICENSE-2.0) 30 条、[MPL-2.0](https://www.mozilla.org/en-US/MPL/2.0/) 2 条、[ISC](https://opensource.org/license/isc) 2 条。完整包名、版本、平台、来源和摘要见 [package-lock.json](../package-lock.json)。这些数字反映锁定的元数据，不代表每个变体都随成品分发。

在 Linux x64 检出中安装了 31 个包，实查各自的元数据和本地许可文件。`@esbuild/linux-x64` 是构建工具的可选平台二进制，其包标注 MIT，上层 `esbuild` 提供 LICENSE.md。它未打入分发文件。其余平台的可选变体只核查锁文件元数据，未下载执行。实际进入打包分析的 13 个依赖均有许可原文，已逐项比对。无第三方示意素材、字体文件或模型输出脚本进入课程。

构建后运行 `node scripts/check-licenses.mjs` 可复核元数据和许可原文是否保留。`npm run package` 也执行该检查。若依赖集合改变，先审阅新包，再更新核查清单与此表。
