# 实验版本的构建与回滚

[返回首页](../README.md) · [测试记录](VERIFICATION.md) · [接入和真机验收](INTEGRATION.md)

## 重现 0.2.1

从对应标签或源码快照进入一个干净目录。若使用 Git，可用 `git rev-parse HEAD` 核实待测提交。开发环境为 Node.js 24.19.0、npm 11.9.0，打包使用 Python 3.12 标准库。

```sh
npm ci --ignore-scripts --no-audit --no-fund
./node_modules/.bin/playwright install --with-deps --only-shell chromium
npm run verify
npm run privacy
npm run package
(cd dist && sha256sum -c SHA256SUMS)
(cd artifacts && sha256sum -c SHA256SUMS)
```

已有 Chromium 的受管机器可跳过下载，使用 `PW_CHROMIUM=/usr/bin/chromium npm run verify`。不支持 `sha256sum` 时可用 `shasum -a 256 -c SHA256SUMS`。依赖的当次公开漏洞通告可用 `npm audit` 另查。

`package` 先检查环境、锁文件、工作流权限和源码，再重新生成 8 个文件并逐字节比对摘要，核对第三方许可声明。ZIP 条目固定顺序、时间和文件模式。在第二份干净检出中重复操作，使用 `cmp` 比较两份 `artifacts/SHA256SUMS`。记录的复现结果仅覆盖实测平台和工具链。

| 文件 | 用途 |
| --- | --- |
| `artifacts/ssd-whiteboard-0.2.1.html` | 含完整课程的独立页面。无需账号、网络和模型 API。 |
| `artifacts/ssd-whiteboard-0.2.1-desktop.zip` | 供支持本机 MCP 的桌面宿主导入，根目录内有两份清单、stdio 程序、LICENSE 和第三方声明。 |
| `artifacts/ssd-whiteboard-0.2.1-runtime.zip` | 解压后可打开 `index.html` 或执行 `node http.mjs`。`server/index.js` 是需要上游访问控制的 Worker 构建物。 |
| `dist/widget.html` | 由兼容的 MCP Apps 宿主读取。无需向聊天页面手工注入代码。 |

## 版本检查清单

1. 修改版本时同步更新 `package.json`、`package-lock.json` 根版本、`plugin/plugin.json`、用例和文档。构建时将版本写入服务元数据和资源 URI。若状态格式不兼容，更新课程标识、补迁移或降级回归。
2. 从干净检出运行上述检查。逐项核实图文来源、许可文件和依赖清单。更新依赖后复查实际分发的第三方代码及完整声明。只把本项目文件纳入 Git，不提交站点配置、会话、个人资料、临时日志、依赖目录或生成文件。
3. 公开源码前审阅所有可见提交、消息、作者字段、标签和分支。`npm run privacy` 检查当前工作树，不能代替对整个 Git 历史的审查。本项目的源码历史从 0.1.1 快照开始，0.1.2 引入 MIT 许可。旧候选快照保留当时的声明和版本标识。
4. 保留每次测试的版本、平台和结果。GitHub Actions 回执应与同一提交核对。模拟宿主、原生界面、实体手机的结果分别记录。尚未验证的体验应在实验版本说明中明确列出。
5. 当前工作流仅做只读检查和本机打包。公开实验源码不触发正式版发布、托管、付费资源开通或插件目录提交。发布运行包、开通网络服务和提交插件审核分别由维护者决定。

## 预发行与缓存

本次预发行保留 `v0.1.2`、`v0.1.3` 和 `v0.2.0`。发布人核对候选提交与 [Actions](https://github.com/SheungYuPau/micro-whiteboard/actions/workflows/ci.yml)，再把新标签 `v0.2.1` 指向已验提交，选择 **Set as a pre-release**。只附上三件发行文件与 `artifacts/SHA256SUMS`。从公开入口重下四件，核对长度、摘要、标签和预发行标志。正式发行另行决定。

更新托管服务时，复核受众和旧版本，核对运行包中 `server/index.js` 的摘要。三个工具、资源列表与 `resources/read` 应指向同一个新版本地址。打开新对话，从「读图说明」核对版本，旧消息可能保留原卡片。沿用兼容的匿名快照，不清除浏览器数据。GitHub 发布不会自动更新任何插件。

### 缓存、旧进度与插件

- 新资源使用 `ui://ssd-whiteboard/v0.2.1/lesson.html`，服务和工具结果分别带版本号。核对 `explain_ssd_part` 的必填字段只剩 `topic`。若仍要求 `cursor`，查看工具清单和「读图说明」，在新会话重选插件。不要清空聊天或浏览器存储。旧卡片可能保持原版本。
- 课程标识沿用 `ssd-read-v1`。新快照标记 `version: 2`，接受旧版的无版本匿名记录。旧卡片保留原样。v0.2.0 沿用同一主课快照格式。独立示例不创建快照。v0.1.3 能读回主步骤、样本、选中部件、讲解和帧，会忽略新补图。切换文件、设备或宿主可能没有共享存储。
- 人工更新托管版前，记录前一版本标识、服务文件摘要和访问范围。只替换经核对的服务构建物。更新后核对同一连接、私有访问范围、插件版本、内嵌声明和三项工具实测。不要把托管配置、连接标识或私密地址放入发行包。若异常，恢复先前已验证版本并检查其构建指纹和旧工具调用。

## 出现问题时

- **本机试用**　保留上一个经过核验的包与 SHA-256，换回其 HTML，或停用有问题的桌面插件。若客户端限制降级，可先使用独立网页。
- **代码**　在单独的恢复副本里运行 `git switch --detach v0.2.0`，重新安装并构建。回滚时可换成已验证的其他提交号，并核对该版本的许可与校验值。需要撤回共享分支上的改动时，采用经过审阅的 `git revert` 提交，避免重写他人的历史。
- **自行托管**　先确认访问名单及成本边界。由所有者手动恢复之前的已验证版本并复测。没有合适版本时可以停用服务，改用本地 HTML。切换本地分支不会自动影响线上版本。

## English quick reference

Build in a fresh checkout of the intended revision. Run the commands above and compare both checksum files in a second clean checkout. Retain the previous verified package. Restore a known tag in a separate checkout or use a reviewed revert on a shared branch. CI only checks and prepares local artifacts. Publishing a service, shipping binaries and submitting to a directory are separate manual decisions.
