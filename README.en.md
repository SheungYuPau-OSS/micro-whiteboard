# Micro Whiteboard

Micro Whiteboard is a Chinese-language teaching tool that lets you explore technical questions one diagram at a time. Its first lesson, “How does an SSD read one bit?”, follows a signal from a NAND package to the sensing circuit in four original diagrams.

**[Download the v0.2.1 prerelease HTML](https://github.com/SheungYuPau/micro-whiteboard/releases/download/v0.2.1/ssd-whiteboard-0.2.1.html) and open it in a browser.** The lesson works offline without an account or API key. If you have the source, [build the page locally](#build-and-run) first. Each animation stops after one step. Tap a labeled component to pause and read an explanation.

This project was started and is maintained by @SheungYuPau. Suggestions and pull requests are welcome. The maintainer decides which changes to merge.

[中文首页](README.md) · [Integration](docs/INTEGRATION.md) · [Verification](docs/VERIFICATION.md) · [Sources and notices](docs/SOURCES.md)

## Try it

Use a JavaScript-capable browser. Some file preview apps disable scripts.

1. Tap **暂停** (pause). The signal and timeline stop together. **继续演示** resumes this step and **重播** replays it.
2. Tap **下一步** (next). On step 2, select **读出电路** (sense circuit) and then **打个比方** (analogy). The explanation changes while the picture stays in place.
3. Tap **拆开看** (look closer). Switch from **判高低** (sensing) to **位线放电** (bitline discharge). **撤回** restores one previous detail. **收起** closes the detail and keeps the original explanation.
4. Pick **存储单元** (cell), compare low and high thresholds and move to step 3 to see what happens under the same read voltage.
5. Step 4 shows the sensing result. **上一步** (back) restores the previous picture and selection within the same view. **从头看** explicitly starts over.

Use Tab and Enter or Space for keyboard input. With reduced motion enabled, the lesson initially displays a still frame. The SLC example uses two threshold ranges for one bit. TLC and QLC use eight and sixteen ranges respectively. Bits per cell and the number of physical layers describe different properties. [Technical sources](docs/SOURCES.md)

## Build and run

Use Node.js **24.19.0** and npm **11.9.0**. Initial installation needs network access. Run in the project root.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run build
npm start
```

Open [the local lesson](http://127.0.0.1:8787/). Stop with Ctrl+C. A POSIX shell can use `PORT=8788 npm start` if the default port is busy. The listener is loopback-only. Copy `dist/index.html` anywhere for the self-contained offline experience.

## Optional follow-up questions

**v0.2.1 is a prerelease.** In a new conversation, select the plugin and ask ChatGPT to open the lesson. Check the version under **读图说明**. The board prefers inline display. If a fullscreen panel still appears, tap **请求内嵌** when available. The host may keep the panel open. Short landscape panels put the diagram beside the lesson notes.

**Try two consecutive questions.** On step 2, tap 读出电路 (sense circuit). Ask “只用原图说，它像什么？” (Explain by analogy using only the original picture.) Leave the board untouched. Now ask “导通为什么反而让位线电压降低？请补画这一段。” (Why does conduction lower the bitline voltage? Draw that part.) Look for an actual diagram in the new reply along with the explanation. With a current cursor, the new card puts the detail first and keeps the paused board below. Say “继续” to advance only when ready.

**If the host drops the cursor**, the same tool can still render a self-contained example. Confirmed step and part information can label the illustration. Compare the two threshold examples without changing the original board. Example cards cannot control the lesson or reconstruct missing progress. If you see one, advance on the original board.

The host model decides whether the current question needs one of nine authored visual explanations across eight components. It can ask for clarification or answer in prose. There is no learner score or fixed question count. Choose details directly when offline. A host may create a new card for a tool call. The lesson cannot edit the transcript.

**Device evidence.** On Android, v0.2.0 appeared in the conversation and the first text-only follow-up identified the selected circuit correctly. A subsequent drawing request produced only a text flowchart. v0.2.1 adds a diagram path for that case. The host model’s tool selection, placement in the current reply, full text retention, dictation and the web clients still need a device check. A text flowchart, a request to reselect or opening the diagram manually does not count as an automatic pass. [Acceptance and feedback](docs/INTEGRATION.md)

A compatible local MCP Apps client can connect to `http://127.0.0.1:8787/mcp`. ChatGPT needs a separately configured, authorized plugin on a supported surface. This repository does not supply a shared production endpoint or plugin account. Mobile availability varies. [Integration and test checklist](docs/INTEGRATION.md)

Ask the plugin to open “SSD 怎样读出一个比特” and stop after one step. Select a part, then type or dictate a question into ChatGPT’s own composer. Review the transcript and send it. If the host misses the selection, tap **复制追问** and paste the question yourself. Long-press the displayed sentence if clipboard access is restricted. Tap **全选** to select it again. Say “继续” (continue) or tap **下一步** to move forward once. The offline page only responds to local actions and provides preset explanations.

## Verify and package

```sh
./node_modules/.bin/playwright install --with-deps --only-shell chromium
npm run verify
npm run package
```

Linux system libraries may require elevated permissions. With an existing browser, skip installation and run `PW_CHROMIUM=/usr/bin/chromium npm run verify`. Keep port 48735 free. On machines that permit local file navigation, set `TEST_FILE_URL=1` to exercise the downloaded file directly.

`verify` checks types, builds and runs Node, SDK and browser tests. Build first if running `npm test` or `npm run test:browser` separately. `package` uses Python 3.12 and its standard library. It checks the lockfile, notices, source privacy, CI permissions and two builds for byte equality. Find the standalone HTML, desktop plugin ZIP, runtime ZIP and checksums in `artifacts/`. Push and pull request CI runs read-only checks. It never uploads packages, deploys services or submits plugins.

## Project map

| Concern | Files |
| --- | --- |
| Lesson | `src/content/lesson.ts` defines reviewed explanations and parts. `src/content/insets.ts` maps parts to causal details. Keep [sources](docs/SOURCES.md) current. |
| Visuals | `src/app/illustration.ts` draws the main SVG. `src/app/inset.ts` draws details from a finite set of symbols. `reply.ts` presents the requested figure in a new tool response. `view.ts`, `board.css` and `shell.html` handle layouts, keyboard and taps. Offline and embedded adapters share one view. |
| State and tools | `src/shared/board.ts` handles snapshots, navigation and stale replies. `supplement.ts` validates partial references for isolated examples. `src/mcp/` implements read-only tools and resources over HTTP, Worker and local stdio. |
| Configuration | `plugin/` contains manifests. `.nvmrc`, `package*.json`, `tsconfig.json` and `scripts/` define the build. |
| Regression and docs | `tests/`, `playwright.config.ts` and `.github/workflows/ci.yml` cover checks. Both READMEs, `docs/` and [the changelog](CHANGELOG.md) describe operation and limitations. |

## Privacy and licensing

The offline app makes no network requests, captures no audio and never reads the clipboard. It saves only anonymous lesson progress in tab-scoped session storage where available, falling back to memory. The embedded version can send structured lesson state, including up to three preceding steps, visible course text and available choices to a supporting host. Only bounded, validated tool inputs affect the view. The application stores no conversation and has no analytics service. The host handles sign-in, dictation, chat and infrastructure logs separately.

The original code, lesson text and diagrams in this version are available under the [MIT License](LICENSE). Keep the copyright and permission notice when redistributing them. [Third-party dependencies and references](docs/SOURCES.md) retain their own terms. The npm `private: true` flag prevents accidental package publication. [Build and rollback](docs/RELEASE.md)
