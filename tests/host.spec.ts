import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { expect, test, type Page } from "@playwright/test";
import type { Cursor } from "../src/shared/board.ts";

type FakeHost = {
  methods: string[];
  context?: { cursor: Cursor };
  saved?: Record<string, unknown>;
};
declare global { interface Window { hostTest: FakeHost } }

// A deliberately small parent window. The iframe receives the real resources/read bytes.
// The test, not a model, maps the submitted example intent to a real MCP tool call.
async function mount(page: Page, html: string, initial: unknown, mode: "yes" | "no" | "reject", saved?: Record<string, unknown>) {
  await page.setContent('<!doctype html><html lang="zh"><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body style="margin:0"><iframe sandbox="allow-scripts" style="width:100%;height:685px;border:0" id="view"></iframe><div id="composer" style="height:56px">模拟宿主的输入区</div></body></html>');
  await page.evaluate(({ html, initial, mode, saved }) => {
    const iframe = document.querySelector<HTMLIFrameElement>("#view")!;
    const host = window.hostTest = { methods: [] } as FakeHost;
    const send = (data: object) => iframe.contentWindow!.postMessage({ jsonrpc: "2.0", ...data }, "*");
    window.onmessage = event => {
      if (event.source !== iframe.contentWindow) return;
      const { method, id, params } = event.data;
      host.methods.push(method);
      if (method === "ui/initialize") {
        send({ id, result: {
          protocolVersion: params.protocolVersion, hostInfo: { name: "test-host", version: "1.0.0" },
          hostCapabilities: { viewState: { maxBytes: 8192 }, ...(mode !== "no" ? { updateModelContext: { structuredContent: {} } } : {}) },
          hostContext: { theme: "light", platform: "mobile", displayMode: "fullscreen",
            safeAreaInsets: { top: 4, bottom: 18, left: 0, right: 0 }, viewState: saved ?? null },
        } });
      } else if (method === "ui/notifications/initialized") {
        send({ method: "ui/notifications/tool-result", params: initial });
      } else if (method === "ui/update-model-context") {
        if (mode === "reject") send({ id, error: { code: -32601, message: "unavailable" } });
        else { host.context = params.structuredContent; send({ id, result: {} }); }
      } else if (method === "ui/set-view-state") {
        host.saved = params.state;
        send({ id, result: {} });
      }
    };
    iframe.srcdoc = html;
  }, { html, initial, mode, saved });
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
    expect(Object.keys(host.context!).sort()).toEqual(["cursor","instruction","lesson","partName","playback","title"]);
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
