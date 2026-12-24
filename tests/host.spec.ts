import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { expect, test, type Page } from "@playwright/test";
import type { Cursor, modelContext } from "../src/shared/board.ts";

type Settings = {
  context?: Record<string, unknown>;
  displayReply?: "inline" | "fullscreen" | "reject" | "silent";
  defer?: boolean;
  legacy?: boolean;
  storage?: { maxBytes: number; readOnly?: boolean };
  delayFirst?: boolean;
  textOnly?: boolean;
};
type FakeHost = {
  capabilities?: { availableDisplayModes: string[] };
  requests: string[];
  steps: number[];
  tornDown?: boolean;
  pending?: number | string;
  methods: string[];
  contextText?: string;
  context?: ReturnType<typeof modelContext>;
  saved?: Record<string, unknown>;
};
declare global { interface Window { hostTest: FakeHost } }

// A deliberately small parent window. The iframe receives the real resources/read bytes.
// The test, not a model, maps the submitted example intent to a real MCP tool call.
async function mount(page: Page, html: string, initial: unknown, mode: "yes" | "no" | "reject", saved?: Record<string, unknown>, settings: Settings = {}) {
  await page.setContent('<!doctype html><html lang="zh"><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body style="margin:0"><iframe sandbox="allow-scripts" style="width:100%;height:685px;border:0" id="view"></iframe><div id="composer" style="height:56px">模拟宿主的输入区</div></body></html>');
  await page.evaluate(({ html, initial, mode, saved, settings }) => {
    const iframe = document.querySelector<HTMLIFrameElement>("#view")!;
    const host = window.hostTest = { methods: [], requests: [], steps: [] } as FakeHost;
    const send = (data: object) => iframe.contentWindow!.postMessage({ jsonrpc: "2.0", ...data }, "*");
    window.onmessage = event => {
      if (event.source !== iframe.contentWindow) return;
      const { method, id, params } = event.data;
      if (!method) {
        if (id === "close-view" && event.data.result) host.tornDown = true;
        return;
      }
      host.methods.push(method);
      if (method === "ui/initialize") {
        if (settings.legacy) return;
        host.capabilities = params.appCapabilities;
        send({ id, result: {
          protocolVersion: params.protocolVersion, hostInfo: { name: "test-host", version: "1.0.0" },
          hostCapabilities: { viewState: settings.storage ?? { maxBytes: 8192 }, ...(mode !== "no" ? { updateModelContext: settings.textOnly ? { text: {} } : { structuredContent: {} } } : {}) },
          hostContext: { theme: "light", platform: "mobile", displayMode: "fullscreen",
            safeAreaInsets: { top: 4, bottom: 18, left: 0, right: 0 }, viewState: saved ?? null, ...settings.context },
        } });
      } else if (method === "ui/notifications/initialized") {
        if (!settings.defer) send({ method: "ui/notifications/tool-result", params: initial });
      } else if (method === "ui/request-display-mode") {
        host.requests.push(params.mode);
        if (settings.displayReply === "reject") send({ id, error: { code: -32601, message: "unavailable" } });
        else if (settings.displayReply !== "silent") send({ id, result: { mode: settings.displayReply ?? "fullscreen" } });
      } else if (method === "ui/update-model-context") {
        if (settings.textOnly) {
          host.contextText = params.content[0].text;
          send({ id, result: {} });
          return;
        }
        host.steps.push(params.structuredContent.cursor.step);
        if (settings.delayFirst && host.steps.length === 1) host.pending = id;
        else if (mode === "reject") send({ id, error: { code: -32601, message: "unavailable" } });
        else { host.context = params.structuredContent; send({ id, result: {} }); }
      } else if (method === "ui/set-view-state") {
        host.saved = params.state;
        send({ id, result: {} });
      }
    };
    iframe.srcdoc = html;
  }, { html, initial, mode, saved, settings });
  if (settings.defer) {
    await expect.poll(() => page.evaluate(() => window.hostTest.methods)).toContain("ui/notifications/initialized");
    return;
  }
  await expect(page.frameLocator("#view").locator("#app")).toHaveAttribute("aria-busy", "false");
}
async function notify(page: Page, params: unknown) {
  await page.evaluate(p => {
    document.querySelector<HTMLIFrameElement>("#view")!.contentWindow!.postMessage({
      jsonrpc: "2.0", method: "ui/notifications/tool-result", params: p,
    }, "*");
  }, params);
}
async function prepare(baseURL: string) {
  const client = new Client({ name: "mock-host", version: "0.1.0" }, { versionNegotiation: { mode: "auto" } });
  await client.connect(new StreamableHTTPClientTransport(new URL("/mcp", baseURL)));
  const tool = (await client.listTools()).tools.find(t => t.name === "show_ssd_board")!;
  const uri = (tool._meta?.ui as { resourceUri: string }).resourceUri;
  const resource = (await client.readResource({ uri })).contents[0]!;
  if (!("text" in resource) || typeof resource.text !== "string") throw new Error("Expected HTML");
  return { client, html: resource.text, initial: await client.callTool({ name: tool.name, arguments: {} }) };
}
test.use({ viewport: { width: 360, height: 780 }, hasTouch: true, isMobile: true });

test("sandboxed MCP App · select → native-turn context → explanation → explicit next, stale reply ignored", async ({ page, baseURL }) => {
  const { client, html, initial } = await prepare(baseURL!);
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(e.message));
  try {
    await mount(page, html, initial, "yes");
    const view = page.frameLocator("#view");
    const board = view.locator("#app");
    const context = () => page.evaluate(() => window.hostTest.context?.cursor);
    await expect(view.locator("#mode")).toHaveText("互动课");
    await expect(board).toHaveAttribute("data-step", "1");
    await expect(view.locator("body")).toHaveCSS("padding-bottom", "18px");
    await expect(view.locator("input,textarea,[contenteditable]")).toHaveCount(0);
    await view.locator("#next").tap();
    await view.locator("button[data-part=sense]").tap();
    await expect.poll(async () => (await context())?.part).toBe("sense");
    const selected = (await context())!;
    expect(selected.step).toBe(2);
    const frame = await view.locator("#diagram").innerHTML();
    const explanation = await client.callTool({ name: "explain_ssd_part", arguments: { cursor: selected, topic: "analogy" } });
    await notify(page, explanation);
    await expect(view.locator("#answer")).toContainText("尺子");
    await expect(board).toHaveAttribute("data-selected", "sense");
    await expect(board).toHaveAttribute("data-step", "2");
    expect(await view.locator("#diagram").innerHTML()).toBe(frame);
    await expect.poll(async () => (await context())?.revision).toBe(selected.revision + 1);
    const request = { cursor: (await context())!, action: "next" };
    // Represents an already-submitted “继续”. No dictation, microphone or model is simulated.
    const next = await client.callTool({ name: "control_ssd_board", arguments: request });
    await notify(page, next);
    await expect(board).toHaveAttribute("data-step", "3");
    await notify(page, explanation);
    await notify(page, next);
    await notify(page, initial);
    await notify(page, { structuredContent: { lesson: "ssd-read-v1", action: "explain", topic: "<invalid>", origin: selected } });
    await expect.poll(async () => (await context())?.step).toBe(3);
    await view.locator("#previous").tap();
    await expect(board).toHaveAttribute("data-step", "2");
    await expect(board).toHaveAttribute("data-selected", "sense");
    await expect(view.locator("#answer")).toContainText("尺子");
    const host = await page.evaluate(() => window.hostTest);
    expect(host.methods).toContain("ui/notifications/initialized");
    expect(host.methods).toContain("ui/set-view-state");
    expect(host.methods).not.toContain("ui/message");
    expect(host.methods).not.toContain("tools/call");
    expect(host.methods).not.toContain("notifications/message");
    expect(Object.keys(host.context!).sort()).toEqual(["choices","cursor","instruction","lesson","partName","playback","title","visible"]);
    await mount(page, html, initial, "yes", host.saved);
    await expect(board).toHaveAttribute("data-step", "2");
    await expect(board).toHaveAttribute("data-selected", "sense");
    await mount(page, html, explanation, "yes");
    await expect(board).toHaveAttribute("data-step", "2");
    await expect(board).toHaveAttribute("data-selected", "sense");
    await expect(view.locator("#answer")).toContainText("尺子");
    expect(errors).toEqual([]);
  } finally { await client.close(); }
});

for (const mode of ["no", "reject"] as const) {
  test("host context " + mode + " · explicit copy fallback, sandboxed manual selection, controls do not reset", async ({ page, baseURL }) => {
    const { client, html, initial } = await prepare(baseURL!);
    try {
      await mount(page, html, initial, mode);
      const view = page.frameLocator("#view");
      await view.locator("#next").tap();
      await view.locator("button[data-part=array]").tap();
      await expect(view.locator("#mode")).toHaveText("手动追问");
      await view.locator("#copy").tap();
      await expect(view.locator("#prompt")).toContainText("第 2 步");
      await expect(view.locator("#prompt")).toContainText("存储阵列");
      await expect(view.locator("#copy-status")).toContainText("长按");
      await expect(view.locator("#app")).toHaveAttribute("data-selected", "array");
      expect((await page.evaluate(() => window.hostTest.methods))).not.toContain("ui/message");
      await view.locator("#next").tap();
      await expect(view.locator("#app")).toHaveAttribute("data-step", "3");
    } finally { await client.close(); }
  });
}

test("short mobile frame after composer resize keeps selection and scrollable controls", async ({ page, baseURL }) => {
  const { client, html, initial } = await prepare(baseURL!);
  try {
    await page.setViewportSize({ width: 320, height: 640 });
    await mount(page, html, initial, "yes");
    const view = page.frameLocator("#view");
    const frame = page.locator("#view");
    await frame.evaluate(el => { el.style.height = "560px"; el.style.display = "block"; });
    await view.locator("#next").tap();
    await view.locator("button[data-part=cell]").tap();
    const before = await view.locator("#diagram").innerHTML();
    // Reserve the lower area for host UI while the inline content can scroll.
    await frame.evaluate(el => { el.style.height = "236px"; });
    await page.setViewportSize({ width: 320, height: 320 });
    const composer = page.locator("#composer");
    await expect(composer).toBeInViewport({ ratio: 1 });
    await view.locator("#copy").tap();
    await expect(view.locator("#prompt")).toContainText("第 2 步");
    await expect(view.locator("#prompt")).toBeInViewport({ ratio: 1 });
    await expect(view.locator("#app")).toHaveAttribute("data-selected", "cell");
    expect(await view.locator("#diagram").innerHTML()).toBe(before);
    await expect(composer).toBeInViewport({ ratio: 1 });
    const overlap = await page.evaluate(() => {
      const hostUI = document.getElementById("composer")!.getBoundingClientRect();
      const board = document.getElementById("view")!.getBoundingClientRect();
      return hostUI.top < board.bottom || board.width > window.innerWidth;
    });
    expect(overlap).toBe(false);
    await view.locator("#next").tap();
    await expect(view.locator("#app")).toHaveAttribute("data-step", "3");
    await view.locator("#previous").tap();
    await expect(view.locator("#app")).toHaveAttribute("data-selected", "cell");
    expect(await view.locator("#diagram").innerHTML()).toBe(before);
  } finally { await client.close(); }
});

const modes = { availableDisplayModes: ["inline", "fullscreen"] };
async function hostEvent(page: Page, method: string, params: Record<string, unknown>) {
  await page.evaluate(({ method, params }) => {
    document.querySelector<HTMLIFrameElement>("#view")!.contentWindow!.postMessage({
      jsonrpc: "2.0", method, params, ...(method === "ui/resource-teardown" ? { id: "close-view" } : {}),
    }, "*");
  }, { method, params });
}

test("late follow-up never publishes step one or resets a restored cursor", async ({ page, baseURL }) => {
  const { client, html, initial } = await prepare(baseURL!);
  try {
    await page.clock.install();
    const cursor: Cursor = { step: 2, sample: "high", part: "sense", frame: 1111, revision: 7 };
    const reply = await client.callTool({ name: "explain_ssd_part", arguments: { cursor, topic: "analogy" } });
    await mount(page, html, initial, "yes", undefined, { defer: true });
    const view = page.frameLocator("#view");
    await page.clock.fastForward(2050);
    await expect(view.locator("#start-here")).toBeVisible();
    expect(await page.evaluate(() => window.hostTest.steps)).toEqual([]);
    await notify(page, reply);
    await expect(view.locator("#answer")).toContainText("尺子");
    await expect(view.locator("#start-here")).toBeHidden();
    await expect.poll(() => page.evaluate(() => window.hostTest.steps)).toEqual([2]);
    const saved = await page.evaluate(() => window.hostTest.saved);
    await mount(page, html, initial, "yes", saved, { context: {
      toolInfo: { tool: { name: "show_ssd_board", inputSchema: { type: "object" } } },
    } });
    await expect(view.locator("#app")).toHaveAttribute("data-selected", "sense");
    await expect(view.locator("#app")).toHaveAttribute("data-sample", "high");
    await expect(view.locator("#answer")).toContainText("尺子");
    await expect.poll(() => page.evaluate(() => window.hostTest.steps)).toEqual([2]);
  } finally { await client.close(); }
});

test("explicit open can render without waiting for a replay, unknown context needs a tap", async ({ page, baseURL }) => {
  const { client, html, initial } = await prepare(baseURL!);
  try {
    await mount(page, html, initial, "yes", undefined, { defer: true, context: {
      toolInfo: { tool: { name: "show_ssd_board", inputSchema: { type: "object" } } },
    } });
    const view = page.frameLocator("#view");
    await expect(view.locator("#app")).toHaveAttribute("data-step", "1");
    await notify(page, initial);
    await expect.poll(() => page.evaluate(() => window.hostTest.steps)).toEqual([1]);
    await mount(page, html, initial, "yes", undefined, { defer: true });
    await view.locator("#start-here").tap();
    await expect(view.locator("#app")).toHaveAttribute("data-step", "1");
    await expect.poll(() => page.evaluate(() => window.hostTest.steps)).toEqual([1]);
  } finally { await client.close(); }
});

for (const displayReply of ["inline", "fullscreen", "reject", "silent"] as const) {
  test("only a tap requests inline, host reply " + displayReply + " preserves selection", async ({ page, baseURL }) => {
    const { client, html, initial } = await prepare(baseURL!);
    try {
      await mount(page, html, initial, "yes", undefined, { context: modes, displayReply });
      const view = page.frameLocator("#view");
      const action = view.locator("#request-inline");
      await view.locator("#next").tap();
      await view.locator("button[data-part=sense]").tap();
      await expect.poll(() => page.evaluate(() => window.hostTest.context?.cursor.part)).toBe("sense");
      const before = await page.evaluate(() => window.hostTest);
      expect(before.capabilities?.availableDisplayModes).toEqual(["inline", "fullscreen"]);
      expect(before.requests).toEqual([]);
      await action.tap();
      if (displayReply === "inline") {
        await expect(action).toBeHidden();
        await expect(view.locator("#display-status")).toBeHidden();
      } else {
        await expect(view.locator("#display-status")).toContainText("未确认内嵌");
        await expect(action).toBeEnabled();
      }
      await hostEvent(page, "ui/notifications/host-context-changed", { displayMode: "inline" });
      await expect(action).toBeHidden();
      await expect(view.locator("#display-status")).toBeHidden();
      const after = await page.evaluate(() => window.hostTest);
      expect(after.requests).toEqual(["inline"]);
      expect(after.methods).not.toContain("ui/message");
      expect(after.saved).toEqual(before.saved);
      expect(after.context).toEqual(before.context);
      expect(after.steps).toEqual(before.steps);
    } finally { await client.close(); }
  });
}

test("inline mobile and desktop modes keep their layout and never force a popout", async ({ page, baseURL }) => {
  const { client, html, initial } = await prepare(baseURL!);
  try {
    const view = page.frameLocator("#view");
    await mount(page, html, initial, "yes", undefined, { context: { ...modes, displayMode: "inline" } });
    await expect(view.locator("#request-inline")).toBeHidden();
    await expect(view.locator(".layout")).toHaveCSS("display", "block");
    await expect(view.locator("input,textarea,[contenteditable]")).toHaveCount(0);
    await view.locator("#next").tap();
    await view.locator("button[data-part=cell]").tap();
    const picture = await view.locator("#diagram").innerHTML();
    await page.setViewportSize({ width: 1200, height: 860 });
    await hostEvent(page, "ui/notifications/host-context-changed", { displayMode: "fullscreen", availableDisplayModes: ["fullscreen"], platform: "desktop" });
    await expect(view.locator(".layout")).toHaveCSS("display", "grid");
    await expect(view.locator("#request-inline")).toBeHidden();
    expect(await view.locator("#diagram").innerHTML()).toEqual(picture);
    expect(await page.evaluate(() => window.hostTest.requests)).toEqual([]);
  } finally { await client.close(); }
});

test("landscape keeps the diagram, controls and course explanation in view, then survives a keyboard resize", async ({ page, baseURL }) => {
  const { client, html, initial } = await prepare(baseURL!);
  try {
    await page.setViewportSize({ width: 780, height: 416 });
    await mount(page, html, initial, "yes", undefined, { context: modes });
    const view = page.frameLocator("#view");
    const frame = page.locator("#view");
    await frame.evaluate(el => { el.style.height = "360px"; el.style.display = "block"; });
    await expect(view.locator(".layout")).toHaveCSS("display", "grid");
    await view.locator("#next").tap();
    await view.locator("button[data-part=cell]").tap();
    for (const id of ["diagram", "answer", "copy", "previous", "play", "next"]) {
      await expect(view.locator("#" + id)).toBeInViewport({ ratio: 1 });
    }
    const picture = await view.locator("#diagram").innerHTML();
    await hostEvent(page, "ui/notifications/host-context-changed", {
      theme: "dark", safeAreaInsets: { left: 32, right: 18, top: 4, bottom: 18 },
    });
    await expect(view.locator("body")).toHaveCSS("padding-left", "32px");
    await expect(view.locator("html")).toHaveAttribute("data-theme", "dark");
    await frame.evaluate(el => { el.style.height = "236px"; });
    await page.setViewportSize({ width: 740, height: 292 });
    await expect(page.locator("#composer")).toBeInViewport({ ratio: 1 });
    await view.locator("#copy").tap();
    const prompt = view.locator("#prompt");
    await expect(prompt).toBeInViewport({ ratio: 1 });
    await expect(view.locator("#copy-status")).toContainText("长按");
    expect(await prompt.evaluate(() => getSelection()?.toString())).toEqual(await prompt.textContent());
    await prompt.evaluate(() => getSelection()?.removeAllRanges());
    await view.locator("#select-prompt").tap();
    expect(await prompt.evaluate(() => getSelection()?.toString())).toEqual(await prompt.textContent());
    await expect(page.locator("#composer")).toBeInViewport({ ratio: 1 });
    await view.locator("#next").tap();
    await view.locator("#previous").tap();
    await expect(view.locator("#app")).toHaveAttribute("data-selected", "cell");
    expect(await view.locator("#diagram").innerHTML()).toBe(picture);
    await view.locator("#guide").tap();
    await expect(view.locator("#version")).toHaveText(/^v\d+\.\d+\.\d+$/);
    await view.locator("#close-guide").tap();
    await expect(view.locator("#guide")).toBeFocused();
  } finally { await client.close(); }
});

test("teardown stops an active frame and ignores late tool and mode replies", async ({ page, baseURL }) => {
  const { client, html, initial } = await prepare(baseURL!);
  try {
    await mount(page, html, initial, "yes", undefined, { context: modes, displayReply: "silent" });
    const view = page.frameLocator("#view");
    await view.locator("#request-inline").tap();
    await hostEvent(page, "ui/resource-teardown", {});
    await expect.poll(() => page.evaluate(() => window.hostTest.tornDown)).toBe(true);
    const before = await page.evaluate(() => window.hostTest.steps);
    const frame = await view.locator("#diagram").innerHTML();
    const reply = await client.callTool({ name: "control_ssd_board", arguments: {
      cursor: (await page.evaluate(() => window.hostTest.context?.cursor))!, action: "next",
    } });
    await notify(page, reply);
    await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    await expect(view.locator("#app")).toHaveAttribute("data-step", "1");
    expect(await view.locator("#diagram").innerHTML()).toBe(frame);
    expect(await page.evaluate(() => window.hostTest.steps)).toEqual(before);
  } finally { await client.close(); }
});

test("safe areas, rotation and every part remain touchable at narrow and short sizes", async ({ page, baseURL }) => {
  const { client, html, initial } = await prepare(baseURL!);
  try {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await mount(page, html, initial, "yes", undefined, { context: modes });
    const view = page.frameLocator("#view");
    const sizes = [
      [280, 420, 0, 0], [320, 236, 16, 16], [360, 640, 0, 0],
      [600, 320, 16, 16], [740, 236, 32, 18], [844, 390, 44, 10], [915, 412, 28, 28],
    ] as const;
    for (const [width, height, left, right] of sizes) {
      await page.setViewportSize({ width, height: height + 56 });
      await page.locator("#view").evaluate((el, h) => {
        el.style.height = h + "px";
        el.style.display = "block";
      }, height);
      await hostEvent(page, "ui/notifications/host-context-changed", { safeAreaInsets: { left, right, top: 4, bottom: 18 } });
      await expect(view.locator("body")).toHaveCSS("padding-left", left + "px");
      for (const step of [1, 2, 3, 4]) {
        const problems = await view.locator("#app").evaluate(() => {
          const stage = document.querySelector("figure")!.getBoundingClientRect();
          const controls = [...document.querySelectorAll("button")].map(el => el.getBoundingClientRect());
          const parts = [...document.querySelectorAll(".hotspot")].map(el => el.getBoundingClientRect());
          const errors: string[] = [];
          if (document.documentElement.scrollWidth > window.innerWidth) errors.push("overflow");
          if (controls.some(b => b.width > 0 && Math.min(b.width, b.height) < 43.95)) errors.push("target");
          if (parts.some(b => b.left < stage.left - 1 || b.right > stage.right + 1 || b.top < stage.top || b.bottom > stage.bottom)) errors.push("clip");
          if (parts.some((a, i) => parts.slice(i + 1).some(b => a.right > b.left && a.left < b.right && a.top < b.bottom && a.bottom > b.top))) errors.push("overlap");
          return errors;
        });
        expect(problems, width + "×" + height + " step " + step).toEqual([]);
        await view.locator("#next").tap();
      }
      await expect(view.locator("#app")).toHaveAttribute("data-step", "1");
    }
  } finally { await client.close(); }
});

test("older ChatGPT bridge can switch on request and keep the selected scene", async ({ page, baseURL }) => {
  const { client, html, initial } = await prepare(baseURL!);
  try {
    // No MCP handshake. Simulate only documented window.openai fields in the sandbox.
    await page.addInitScript(output => {
      if (window === window.parent) return;
      const bridge = {
        toolOutput: output, displayMode: "fullscreen", requests: [] as string[],
        requestDisplayMode: async ({ mode }: { mode: string }) => {
          bridge.requests.push(mode);
          bridge.displayMode = mode;
          window.dispatchEvent(new Event("openai:set_globals"));
          return { mode };
        },
      };
      Object.defineProperty(window, "openai", { value: bridge });
    }, initial.structuredContent);
    await mount(page, html, initial, "yes", undefined, { legacy: true });
    const view = page.frameLocator("#view");
    await view.locator("#next").tap();
    await view.locator("button[data-part=cell]").tap();
    const picture = await view.locator("#diagram").innerHTML();
    const requests = () => view.locator("body").evaluate(() => (window.openai as { requests?: string[] })?.requests);
    expect(await requests()).toEqual([]);
    await view.locator("#request-inline").tap();
    await expect(view.locator("#request-inline")).toBeHidden();
    expect(await requests()).toEqual(["inline"]);
    expect(await view.locator("#diagram").innerHTML()).toBe(picture);
    await expect(view.locator("#app")).toHaveAttribute("data-step", "2");
    await expect(view.locator("#app")).toHaveAttribute("data-selected", "cell");
  } finally { await client.close(); }
});

const inline = { ...modes, displayMode: "inline" };
const uiSettled = (page: Page) => page.evaluate(() => new Promise<void>(resolve =>
  requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
const contextOf = (page: Page) => page.evaluate(() => window.hostTest.context!);

test("ordinary reply stays outside the view, a missing mechanism updates only the inset", async ({ page, baseURL }) => {
  const { client, html, initial } = await prepare(baseURL!);
  try {
    await mount(page, html, initial, "yes", undefined, { context: inline });
    const view = page.frameLocator("#view");
    await view.locator("#next").tap();
    await view.locator("button[data-part=sense]").tap();
    await expect.poll(async () => (await contextOf(page)).cursor.part).toBe("sense");
    await uiSettled(page);
    const selected = await contextOf(page);
    expect(selected.instruction).toContain("不调用工具");
    expect(selected.choices).toHaveProperty("discharge");
    expect(selected.visible.join("")).toContain("判决基准");
    const methods = () => page.evaluate(() => window.hostTest.methods.filter(m => m === "ui/update-model-context" || m === "ui/set-view-state"));
    const before = await methods();
    const watch = await view.locator("#app").evaluateHandle(root => {
      const changes = { all: 0, main: 0 };
      new MutationObserver(entries => {
        changes.all += entries.length;
        changes.main += entries.filter(entry => {
          const el = entry.target instanceof Element ? entry.target : entry.target.parentElement;
          return !!el?.closest("#diagram,#answer,#description,#elapsed");
        }).length;
      }).observe(root, { subtree: true, childList: true, attributes: true, characterData: true });
      return changes;
    });
    // The test chooses the no-tool route. Only the synthetic parent changes.
    await page.evaluate(() => {
      const host = document.querySelector("#composer")!;
      host.textContent = "只用原图说，它像什么？";
      host.insertAdjacentText("afterend", "像按时读刻度的尺子，读出电路把比对结果记下来。");
    });
    await uiSettled(page);
    expect(await watch.jsonValue()).toEqual({ all: 0, main: 0 });
    expect(await methods()).toEqual(before);
    expect(await contextOf(page)).toEqual(selected);
    // “导通怎么会让位线电压降低？补画中间环节。” Only the ID goes to MCP.
    const detail = await client.callTool({ name: "explain_ssd_part", arguments: { cursor: selected.cursor, topic: "discharge" } });
    await notify(page, detail);
    await expect(view.locator("#inset-note")).toContainText("电压下降");
    await expect.poll(async () => (await contextOf(page)).cursor.inset).toBe("discharge");
    const after = await contextOf(page);
    await expect(view.locator("#inset-cue")).toHaveText("补图 · 位线放电");
    await expect(view.locator(".instruction")).toBeHidden();
    expect(after.cursor).toMatchObject({ ...selected.cursor, revision: selected.cursor.revision + 1 });
    expect((await watch.jsonValue()).main).toBe(0);
    await uiSettled(page);
    const stable = await watch.jsonValue();
    await notify(page, detail); // replay of the same packet
    await notify(page, await client.callTool({ name: "explain_ssd_part", arguments: { cursor: after.cursor, topic: "discharge" } }));
    await notify(page, initial);
    await notify(page, { content: [], isError: true });
    await uiSettled(page);
    expect(await watch.jsonValue()).toEqual(stable);
    expect((await methods()).length).toBe(before.length + 2);
    expect(await page.evaluate(() => window.hostTest.requests)).toEqual([]);
    expect(await page.evaluate(() => window.hostTest.methods.some(m => /ui\/message|tools\/call/.test(m)))).toBe(false);
    await watch.dispose();
    await view.locator("button[data-part=cell]").tap();
    await notify(page, detail);
    await uiSettled(page);
    await expect(view.locator("#app")).toHaveAttribute("data-selected", "cell");
    await expect(view.locator("#inset-panel")).toBeHidden();
  } finally { await client.close(); }
});

test("fresh cards carry a prior selection and explanation across explicit next, back, undo and late replies", async ({ page, baseURL }) => {
  const { client, html, initial } = await prepare(baseURL!);
  try {
    await page.emulateMedia({ reducedMotion: "reduce" });
    const view = page.frameLocator("#view");
    await mount(page, html, initial, "yes", undefined, { context: inline });
    await view.locator("#next").tap();
    await view.locator("button[data-part=cell]").tap();
    await view.getByRole("button", { name: "打个比方" }).tap();
    await view.locator("#inset-toggle").tap();
    await expect.poll(async () => (await contextOf(page)).cursor.inset).toBe("charge");
    const first = (await contextOf(page)).cursor;
    const explain = (cursor: Cursor, topic: string) => client.callTool({ name: "explain_ssd_part", arguments: { cursor, topic } });
    const turn = (cursor: Cursor, action: string) => client.callTool({ name: "control_ssd_board", arguments: { cursor, action } });
    const threshold = await explain(first, "threshold");
    await mount(page, html, threshold, "yes", undefined, { context: inline });
    await expect(view.locator("#inset-note")).toContainText("读电压高于");
    await expect(view.locator("#answer")).toContainText("门闩");
    await expect.poll(async () => (await contextOf(page)).cursor.inset).toBe("threshold");
    const next = await turn((await contextOf(page)).cursor, "next");
    await mount(page, html, next, "yes", undefined, { context: inline });
    await expect.poll(async () => (await contextOf(page)).cursor.step).toBe(3);
    await expect(view.locator("#inset-panel")).toBeHidden();
    const back = await turn((await contextOf(page)).cursor, "back");
    await mount(page, html, back, "yes", undefined, { context: inline });
    await expect.poll(async () => (await contextOf(page)).cursor.inset).toBe("threshold");
    await expect(view.locator("#answer")).toContainText("门闩");
    const current = (await contextOf(page)).cursor;
    expect(current).toMatchObject({ step: 2, part: "cell", frame: first.frame, topic: "analogy", prior: "charge" });
    const delayed = await explain(current, "string");
    await notify(page, await explain(current, "undo"));
    await expect.poll(async () => (await contextOf(page)).cursor.inset).toBe("charge");
    await notify(page, delayed);
    await notify(page, next);
    await notify(page, threshold);
    await uiSettled(page);
    await expect(view.locator("[data-focus-id=charge]")).toHaveAttribute("aria-pressed", "true");
    await notify(page, await explain((await contextOf(page)).cursor, "close"));
    await expect(view.locator("#inset-panel")).toBeHidden();
    await expect(view.locator("#app")).toHaveAttribute("data-step", "2");
    await expect(view.locator("#answer")).toContainText("门闩");
    expect(await page.evaluate(() => window.hostTest.requests)).toEqual([]);
  } finally { await client.close(); }
});

test("cancelled work never replaces a chosen scene, even if a valid result arrives late", async ({ page, baseURL }) => {
  const { client, html, initial } = await prepare(baseURL!);
  try {
    const view = page.frameLocator("#view");
    await mount(page, html, initial, "yes", undefined, { defer: true });
    await hostEvent(page, "ui/notifications/tool-cancelled", { reason: "user" });
    await expect(view.locator("#loading")).toContainText("取消");
    await notify(page, initial);
    await uiSettled(page);
    expect(await page.evaluate(() => window.hostTest.steps)).toEqual([]);
    await view.locator("#start-here").tap();
    await view.locator("#next").tap();
    await view.locator("button[data-part=sense]").tap();
    await expect.poll(async () => (await contextOf(page)).cursor.part).toBe("sense");
    const cursor = (await contextOf(page)).cursor;
    const result = await client.callTool({ name: "explain_ssd_part", arguments: { cursor, topic: "discharge" } });
    await hostEvent(page, "ui/notifications/tool-input", { arguments: { cursor, topic: "discharge" } });
    await hostEvent(page, "ui/notifications/tool-cancelled", { reason: "cancelled" });
    await notify(page, result);
    await uiSettled(page);
    expect((await contextOf(page)).cursor).toEqual(cursor);
    await expect(view.locator("#inset-panel")).toBeHidden();
    await hostEvent(page, "ui/notifications/tool-input", { arguments: { cursor, topic: "discharge" } });
    await notify(page, result);
    await expect(view.locator("#inset-note")).toContainText("电压下降");
  } finally { await client.close(); }
});

test("readonly and undersized host state permit local teaching but no storage writes", async ({ page, baseURL }) => {
  const { client, html, initial } = await prepare(baseURL!);
  try {
    for (const storage of [{ maxBytes: 8192, readOnly: true }, { maxBytes: 64 }]) {
      await mount(page, html, initial, "yes", undefined, { context: inline, storage });
      const view = page.frameLocator("#view");
      await view.locator("#next").tap();
      await view.locator("button[data-part=sense]").tap();
      await view.locator("#inset-toggle").tap();
      await expect.poll(async () => (await contextOf(page)).cursor.inset).toBe("decision");
      const { methods, saved } = await page.evaluate(() => window.hostTest);
      expect(methods).not.toContain("ui/set-view-state");
      expect(saved).toBeUndefined();
    }
  } finally { await client.close(); }
});

test("teardown persists the last active frame once, never starts a new turn", async ({ page, baseURL }) => {
  const { client, html, initial } = await prepare(baseURL!);
  try {
    await mount(page, html, initial, "yes", undefined, { context: inline });
    const view = page.frameLocator("#view");
    await view.locator("#next").tap();
    await view.locator("button[data-part=sense]").tap();
    await view.locator("#inset-toggle").tap();
    await view.locator("#play").tap();
    await expect.poll(async () => (await contextOf(page)).playback).toBe("playing");
    const context = await contextOf(page);
    await expect.poll(() => view.locator("#elapsed").evaluate(el => el.style.transform))
      .not.toEqual("scaleX(" + (context.cursor.frame / 6500) + ")");
    await uiSettled(page);
    const before = await page.evaluate(() => window.hostTest);
    await hostEvent(page, "ui/resource-teardown", { reason: "navigation" });
    await expect.poll(() => page.evaluate(() => window.hostTest.tornDown)).toBe(true);
    const after = await page.evaluate(() => window.hostTest);
    const saves = (host: FakeHost) => host.methods.filter(m => m === "ui/set-view-state").length;
    expect(saves(after)).toBe(saves(before) + 1);
    expect(after.steps).toEqual(before.steps);
    expect((after.saved!.scene as Cursor).frame).toBeGreaterThan(context.cursor.frame);
    await mount(page, html, initial, "yes", after.saved, { context: inline });
    await expect.poll(async () => (await contextOf(page)).playback).toBe("paused");
    await expect(view.locator("#inset-note")).toContainText("判决基准");
    expect((await contextOf(page)).cursor.frame).toEqual((after.saved!.scene as Cursor).frame);
  } finally { await client.close(); }
});

test("a stale model-context rejection cannot disable a newer selection after a small inline resize", async ({ page, baseURL }) => {
  const { client, html, initial } = await prepare(baseURL!);
  try {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await mount(page, html, initial, "yes", undefined, { context: inline, delayFirst: true });
    const view = page.frameLocator("#view");
    await view.locator("#next").tap();
    await view.locator("button[data-part=cell]").tap();
    await view.locator("#inset-toggle").tap();
    await expect.poll(async () => (await contextOf(page)).cursor.inset).toBe("charge");
    await page.setViewportSize({ width: 320, height: 292 });
    await page.evaluate(() => {
      const frame = document.querySelector<HTMLIFrameElement>("#view")!;
      frame.style.height = "236px";
      frame.style.display = "block";
      frame.contentWindow!.postMessage({ jsonrpc: "2.0", id: window.hostTest.pending, error: { code: -32603, message: "old" } }, "*");
    });
    await uiSettled(page);
    await expect(view.locator("#mode")).toHaveText("互动课");
    await view.locator("[data-focus-id=threshold]").tap();
    await expect(view.locator("#inset-note")).toContainText("读电压高于");
    await expect(view.locator("#app")).toHaveAttribute("data-step", "2");
    expect(await page.evaluate(() => document.querySelector("#composer")!.getBoundingClientRect().top)).toBe(236);
    expect(await view.locator("body").evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(await page.evaluate(() => window.hostTest.requests)).toEqual([]);
  } finally { await client.close(); }
});

test("24 different local MCP expansions keep the main drawing and publish only one state per change", async ({ page, baseURL }) => {
  const { client, html, initial } = await prepare(baseURL!);
  try {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await mount(page, html, initial, "yes", undefined, { context: inline });
    const view = page.frameLocator("#view");
    await view.locator("#next").tap();
    await view.locator("button[data-part=sense]").tap();
    await expect.poll(async () => (await contextOf(page)).cursor.part).toBe("sense");
    await uiSettled(page);
    const before = await page.evaluate(() => window.hostTest);
    const drawing = await view.locator("#diagram > svg").elementHandle();
    const cursor = before.context!.cursor;
    const mcp: number[] = [], viewUpdate: number[] = [];
    const options = ["discharge", "decision", "latch"];
    for (let i = 0; i < 24; i++) {
      const origin = (await contextOf(page)).cursor;
      const topic = options[i % options.length]!;
      const start = performance.now();
      const params = await client.callTool({ name: "explain_ssd_part", arguments: { cursor: origin, topic } });
      mcp.push(performance.now() - start);
      expect(params.isError).not.toBe(true);
      // Time delivery to the next context event on a simulated parent. This excludes
      // model time, display paint, remote latency and Playwright transport.
      viewUpdate.push(await page.evaluate(({ params, revision }) => new Promise<number>(resolve => {
        const child = document.querySelector<HTMLIFrameElement>("#view")!.contentWindow!;
        function listen(event: MessageEvent) {
          if (event.source !== child || event.data.method !== "ui/update-model-context" ||
              event.data.params.structuredContent.cursor.revision !== revision) return;
          window.removeEventListener("message", listen);
          resolve(performance.now() - start);
        }
        window.addEventListener("message", listen);
        const start = performance.now();
        child.postMessage({ jsonrpc: "2.0", method: "ui/notifications/tool-result", params }, "*");
      }), { params, revision: origin.revision + 1 }));
      expect((await contextOf(page)).cursor).toMatchObject({
        step: 2, sample: cursor.sample, part: "sense", frame: cursor.frame, inset: topic, revision: origin.revision + 1,
      });
    }
    await uiSettled(page);
    expect(await drawing.evaluate(el => el.isConnected)).toBe(true);
    const after = await page.evaluate(() => window.hostTest);
    const methods = after.methods.slice(before.methods.length);
    expect(methods.filter(m => m === "ui/set-view-state")).toHaveLength(24);
    expect(methods.filter(m => m === "ui/update-model-context")).toHaveLength(24);
    expect(methods).not.toContain("ui/message");
    expect(methods).not.toContain("tools/call");
    expect(after.requests).toEqual([]);
    const stats = (values: number[]) => {
      const sorted = values.slice().sort((a,b) => a - b);
      const percentile = (n: number) => Number(sorted[Math.ceil(sorted.length * n) - 1]!.toFixed(2));
      return { samples: values.length, p50ms: percentile(.5), p95ms: percentile(.95) };
    };
    console.log("Loopback MCP and simulated host", JSON.stringify({ mcp: stats(mcp), viewUpdate: stats(viewUpdate) }));
  } finally { await client.close(); }
});

const explainTool = "explain_ssd_part";
const replyContext = { ...inline, toolInfo: { tool: { name: explainTool, inputSchema: { type: "object" } } } };
const inspectDiagram = (page: Page) => page.frameLocator("#view").locator("#inset-chain").evaluate(el => {
  const rect = el.getBoundingClientRect();
  return { inFrame: rect.top >= 0 && rect.bottom <= innerHeight && rect.right <= innerWidth && rect.left >= 0,
    overflow: document.documentElement.scrollWidth > innerWidth, signs: el.querySelectorAll("li svg").length };
});

test("a text-only turn consumes context, then an explicit diagram arrives in this reply without a second tap", async ({ page, baseURL }) => {
  const { client, html, initial } = await prepare(baseURL!);
  try {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await mount(page, html, initial, "yes", undefined, { context: inline });
    const view = page.frameLocator("#view");
    await view.locator("#next").tap();
    await view.locator("button[data-part=sense]").tap();
    await expect.poll(async () => (await contextOf(page)).cursor.part).toBe("sense");
    const cursor = (await contextOf(page)).cursor;
    const existing = await view.locator("#diagram").innerHTML();
    const before = await page.evaluate(() => window.hostTest);
    // Synthetic text lives only in the parent. No real user conversation is involved.
    await page.evaluate(() => {
      document.querySelector("#composer")!.textContent = "只用原图说，它像什么？";
      document.querySelector("#composer")!.insertAdjacentText("beforebegin", "第 2 步的读出电路像一把有刻线的尺子。");
      delete window.hostTest.context;
    });
    await hostEvent(page, "ui/notifications/host-context-changed", { "openai/modelContext": null });
    await uiSettled(page);
    expect(await contextOf(page)).toBeUndefined();
    expect(await view.locator("#diagram").innerHTML()).toBe(existing);
    const after = await page.evaluate(() => window.hostTest);
    expect(after.steps).toEqual(before.steps);
    expect(after.saved).toEqual(before.saved);

    // Only the confirmed reference survives the first reply. The harness chooses
    // the tool, while its validation, MCP result, resource and browser are real.
    const reference = { step: 2, part: "sense" };
    const result = await client.callTool({ name: explainTool, arguments: { topic: "discharge", reference } });
    expect(result.structuredContent).toMatchObject({ action: "illustrate", topic: "discharge", reference });
    expect(result.structuredContent).not.toHaveProperty("origin");
    await notify(page, result); // An unanchored response cannot alter an existing card.
    await uiSettled(page);
    expect(await view.locator("#diagram").innerHTML()).toBe(existing);
    await expect(view.locator("#reply")).toBeHidden();
    expect((await page.evaluate(() => window.hostTest)).saved).toEqual(before.saved);
    await mount(page, html, result, "yes", undefined, { context: replyContext });
    await expect(view.locator("#reply-heading")).toHaveText("第 2 步 · 读出电路 · 位线放电");
    await expect(view.locator("#inset-chain")).toContainText("位线预充沿串放电电压下降");
    await expect(view.locator("#inset-note")).toContainText("小电容");
    expect(await inspectDiagram(page)).toEqual({ inFrame: true, overflow: false, signs: 3 });
    await expect(view.locator("#app")).not.toHaveAttribute("data-step", /.+/);
    await expect(view.locator("#answer")).toBeHidden();
    await expect(view.locator("#next")).toBeHidden();
    await expect(view.locator("input,textarea,[contenteditable]")).toHaveCount(0);
    await view.locator("#example-high").tap();
    await expect(view.locator("#inset-chain")).toContainText("仍然较高");
    await notify(page, result);
    await notify(page, initial);
    await notify(page, await client.callTool({ name: "control_ssd_board", arguments: { cursor, action: "next" } }));
    await uiSettled(page);
    await expect(view.locator("#inset-chain")).toContainText("仍然较高");
    await expect(view.locator("#start-here")).toBeHidden();
    const host = await page.evaluate(() => window.hostTest);
    expect(host.methods.filter(m => /set-view-state|update-model-context|ui\/message|tools\/call/.test(m))).toEqual([]);
    expect(host.requests).toEqual([]);
  } finally { await client.close(); }
});

test("a fresh fully anchored reply puts the diagram first and carries the paused board below it", async ({ page, baseURL }) => {
  const { client, html } = await prepare(baseURL!);
  try {
    const cursor = { step: 2, part: "sense", sample: "low", frame: 943, revision: 8, topic: "analogy",
      history: [{ step: 1, part: "chip", sample: "low", frame: 105, revision: 4 }] };
    const packet = await client.callTool({ name: explainTool, arguments: { cursor, topic: "discharge" } });
    await mount(page, html, packet, "yes", undefined, { context: replyContext });
    const view = page.frameLocator("#view");
    const ctx = await contextOf(page);
    expect(ctx.cursor).toEqual({ ...cursor, revision: 9, inset: "discharge" });
    await expect(view.locator("#reply #inset-note")).toContainText("电压下降");
    await expect(view.locator("#answer")).toContainText("尺子");
    await expect(view.locator("#app")).toHaveAttribute("data-selected", "sense");
    expect(await inspectDiagram(page)).toEqual({ inFrame: true, overflow: false, signs: 3 });
    expect(await view.locator("#app").evaluate(el => el.querySelector("#reply")!.getBoundingClientRect().bottom <=
      el.querySelector("#diagram")!.getBoundingClientRect().top)).toBe(true);
    await notify(page, packet);
    await view.locator("[data-focus-id=decision]").tap();
    await view.locator("#inset-undo").tap();
    await expect(view.locator("#reply-heading")).toContainText("位线放电");
    await view.locator("#reply-close").tap();
    await expect(view.locator("#reply")).toBeHidden();
    await expect(view.locator("#inset-toggle")).toBeFocused();
    await view.locator("#inset-toggle").tap();
    await expect(view.locator(".ask #inset-panel")).toBeVisible();
    await view.locator("#previous").tap();
    await expect(view.locator("#app")).toHaveAttribute("data-step", "1");
    await notify(page, packet);
    await uiSettled(page);
    await expect(view.locator("#reply")).toBeHidden();
    await expect(view.locator("#app")).toHaveAttribute("data-step", "1");
    expect((await contextOf(page)).cursor.frame).toBe(105);
  } finally { await client.close(); }
});

test("no cursor or reference: delayed diagram has no false reset, guessed step or unsolicited context", async ({ page, baseURL }) => {
  const { client, html, initial } = await prepare(baseURL!);
  try {
    await page.setViewportSize({ width: 280, height: 480 });
    await mount(page, html, initial, "no", undefined, { context: replyContext, defer: true });
    const view = page.frameLocator("#view");
    const packet = await client.callTool({ name: explainTool, arguments: { topic: "discharge" } });
    await notify(page, { structuredContent: { ...packet.structuredContent as Record<string, unknown>, version: "wrong" } });
    await notify(page, { structuredContent: { ...packet.structuredContent as Record<string, unknown>, reference: { part: "chip" } } });
    await expect(view.locator("#loading")).toBeVisible();
    const t0 = Date.now();
    await expect.poll(() => Date.now() - t0).toBeGreaterThan(1050);
    await expect(view.locator("#start-here")).toBeHidden();
    await notify(page, packet);
    await expect(view.locator("#reply-heading")).toHaveText("位线放电");
    await expect(view.locator("#reply-note")).toContainText("示例");
    await expect(view.locator("#inset-note")).toContainText("整串导通");
    await expect(view.locator("#example-low")).toHaveAttribute("aria-pressed", "true");
    await expect(view.locator("#start-here")).toBeHidden();
    await expect(view.locator(".steps")).toBeHidden();
    await expect(view.locator("#diagram")).toBeHidden();
    expect(await inspectDiagram(page)).toEqual({ inFrame: true, overflow: false, signs: 3 });
    await view.locator("#example-high").focus();
    await page.keyboard.press("Enter");
    await expect(view.locator("#example-high")).toHaveAttribute("aria-pressed", "true");
    await expect(view.locator("#inset-note")).toContainText("保持较高");
    expect((await page.evaluate(() => window.hostTest)).steps).toEqual([]);
  } finally { await client.close(); }
});

test("a text-capable host receives one bounded assistant context per changed selection", async ({ page, baseURL }) => {
  const { client, html, initial } = await prepare(baseURL!);
  try {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await mount(page, html, initial, "yes", undefined, { context: inline, textOnly: true });
    const view = page.frameLocator("#view");
    await view.locator("#next").tap();
    await view.locator("button[data-part=sense]").tap();
    const text = await page.evaluate(() => window.hostTest.contextText);
    expect(JSON.parse(text!).cursor).toMatchObject({ step: 2, part: "sense" });
    expect(Buffer.byteLength(text!)).toBeLessThan(2048);
    const host = await page.evaluate(() => window.hostTest);
    expect(host.methods.filter(m => m === "ui/update-model-context")).toHaveLength(3);
    expect(host.methods).not.toContain("ui/message");
    await expect(view.locator("#mode")).toHaveText("互动课");
  } finally { await client.close(); }
});

test("a restored illustration reply leads with the latest chosen detail, never its stale opening result", async ({ page, baseURL }) => {
  const { client, html } = await prepare(baseURL!);
  try {
    const cursor: Cursor = { step: 2, part: "sense", sample: "low", frame: 901, revision: 6, topic: "analogy" };
    const reply = await client.callTool({ name: explainTool, arguments: { cursor, topic: "discharge" } });
    await mount(page, html, reply, "yes", undefined, { context: replyContext });
    const view = page.frameLocator("#view");
    await view.locator("[data-focus-id=decision]").tap();
    await expect.poll(async () => (await contextOf(page)).cursor.inset).toBe("decision");
    const saved = await page.evaluate(() => window.hostTest.saved);
    const active = (await contextOf(page)).cursor;
    await mount(page, html, reply, "yes", saved, { context: replyContext });
    await uiSettled(page);
    expect((await contextOf(page)).cursor).toEqual(active);
    await expect(view.getByRole("heading", { name: "第 2 步 · 读出电路 · 判高低" })).toBeVisible();
    expect((await inspectDiagram(page)).inFrame).toBe(true);
    await view.locator("#reply-close").focus();
    await page.keyboard.press("Enter");
    await expect(view.locator("#inset-toggle")).toBeFocused();
    await expect(view.locator("#inset-toggle")).toBeInViewport();
    await expect.poll(async () => (await contextOf(page)).cursor.inset).toBeUndefined();
    const closed = await page.evaluate(() => window.hostTest.saved);
    await mount(page, html, reply, "yes", closed, { context: replyContext });
    await uiSettled(page);
    await expect(view.locator("#reply")).toBeHidden();
    await expect(view.locator("#inset-panel")).toBeHidden();
    expect((await contextOf(page)).cursor.frame).toBe(901);
  } finally { await client.close(); }
});

test("teardown and cancellation stop an independent example from changing or starting a course", async ({ page, baseURL }) => {
  const { client, html } = await prepare(baseURL!);
  try {
    const example = await client.callTool({ name: explainTool, arguments: { topic: "discharge", reference: { sample: "high" } } });
    const view = page.frameLocator("#view");
    await mount(page, html, example, "yes", undefined, { context: replyContext, defer: true });
    await notify(page, { isError: true, content: [{ type: "text", text: "untrusted payload" }] });
    await expect(view.locator("#loading")).toContainText("这次补图未完成");
    await expect(view.locator("#loading")).not.toContainText("untrusted");
    await hostEvent(page, "ui/notifications/tool-cancelled", { reason: "user" });
    await notify(page, example);
    await uiSettled(page);
    await expect(view.locator("#reply")).toBeHidden();
    await expect(view.locator("#loading")).toContainText("已取消");
    await expect(view.locator("#start-here")).toBeHidden();
    await mount(page, html, example, "yes", undefined, { context: replyContext });
    await expect(view.locator("#example-high")).toHaveAttribute("aria-pressed", "true");
    await hostEvent(page, "ui/resource-teardown", {});
    await expect.poll(() => page.evaluate(() => window.hostTest.tornDown)).toBe(true);
    await view.locator("#example-low").tap();
    await expect(view.locator("#example-high")).toHaveAttribute("aria-pressed", "true");
    await expect(view.locator("#inset-note")).toContainText("保持较高");
    expect((await page.evaluate(() => window.hostTest)).steps).toEqual([]);
  } finally { await client.close(); }
});
