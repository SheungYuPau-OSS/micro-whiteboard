import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import worker from "../dist/server/index.js";
import { parsePacket, receive } from "../src/shared/board.ts";
import { parseSupplement } from "../src/shared/supplement.ts";

const pkg = JSON.parse(await readFile("package.json", "utf8"));
const widget = await readFile("dist/widget.html", "utf8");
const demo = await readFile("dist/index.html", "utf8");
const cursor = { step: 3, part: "cell", sample: "high", frame: 2701, revision: 8 };
async function verify(transport, modern) {
  const client = new Client({ name: "board-test", version: pkg.version },
    modern ? { versionNegotiation: { mode: "auto" } } : {});
  try {
    await client.connect(transport);
    assert.equal(client.getServerVersion()?.version, pkg.version);
    if (modern) assert.ok(client.getDiscoverResult().supportedVersions.includes("2026-07-28"));
    const { tools } = await client.listTools();
    assert.deepEqual(tools.map(t => t.name), ["show_ssd_board", "explain_ssd_part", "control_ssd_board"]);
    const uri = tools[0]._meta.ui.resourceUri;
    assert.equal(uri, "ui://ssd-whiteboard/v" + pkg.version + "/lesson.html");
    for (const tool of tools) {
      assert.equal(tool._meta.ui.resourceUri, uri);
      assert.equal(tool.annotations.readOnlyHint, true);
      assert.equal(tool.annotations.openWorldHint, false);
      assert.equal(tool.annotations.destructiveHint, false);
      assert.equal(tool.inputSchema.additionalProperties, false);
      assert.ok(tool.outputSchema);
    }
    const resources = await client.listResources();
    assert.equal(resources.resources.length, 1);
    const resource = (await client.readResource({ uri })).contents[0];
    assert.equal(resource.mimeType, "text/html;profile=mcp-app");
    assert.deepEqual(resource._meta.ui.csp.connectDomains, []);
    assert.deepEqual(resource._meta.ui.csp.resourceDomains, []);
    for (const entry of [resources.resources[0], resource]) {
      assert.equal(entry._meta.ui.preferredDisplayMode, "inline");
      assert.deepEqual(entry._meta.ui.availableDisplayModes, ["inline", "fullscreen"]);
      assert.deepEqual(entry._meta["openai/ui"], { availableDisplayModes: ["inline", "fullscreen"], preferredDisplayMode: "inline" });
      assert.equal(entry._meta.ui.permissions, undefined);
    }
    assert.equal(resource.text, widget);
    const call = (name, args) => client.callTool({ name, arguments: args });
    const open = await call("show_ssd_board", {});
    assert.equal(open.structuredContent.version, pkg.version);
    assert.match(tools[1].description, /直接回答，不调用工具/);
    const explain = tools[1];
    assert.match(explain.description, /本轮.*缺少 cursor 也能画/);
    assert.deepEqual(explain.inputSchema.required, ["topic"]);
    assert.ok(explain.inputSchema.properties.topic.enum.includes("discharge"));
    assert.ok(tools[2].inputSchema.required.includes("cursor"));
    for (const args of [{ topic: "discharge" }, { topic: "discharge", reference: { step: 2, part: "sense" } }]) {
      const result = await call("explain_ssd_part", args);
      assert.equal(result.isError, undefined);
      const packet = parseSupplement(result.structuredContent, pkg.version);
      assert.deepEqual(packet, { ...args, action: "illustrate", lesson: "ssd-read-v1", version: pkg.version });
      assert.equal(parsePacket(packet), null);
      assert.equal("origin" in packet, false);
      assert.match(result.content[0].text, /独立补图.*小电容.*电压下降/);
    }
    const guided = { ...cursor, topic: "analogy", inset: "charge", history: [
      { step: 2, part: "sense", sample: "low", frame: 510, revision: 6, inset: "decision", topic: "why" },
    ] };
    const threshold = await call("explain_ssd_part", { cursor: guided, topic: "threshold" });
    assert.match(threshold.content[0].text, /读电压低于/);
    assert.deepEqual(threshold.structuredContent.origin, guided);
    const guidedState = receive(null, parsePacket(threshold.structuredContent));
    assert.equal(guidedState.scene.inset, "threshold");
    assert.equal(guidedState.scene.topic, "analogy");
    assert.equal(guidedState.scene.prior, "charge");
    const earlier = await call("control_ssd_board", { cursor: guided, action: "back" });
    assert.equal(receive(null, parsePacket(earlier.structuredContent)).scene.inset, "decision");
    assert.match(earlier.content[0].text, /第 2 步/);
    assert.equal(open.structuredContent.action, "open");
    assert.equal(receive(null, parsePacket(open.structuredContent)).scene.step, 1);
    const response = await call("explain_ssd_part", { cursor, topic: "why" });
    assert.match(response.content[0].text, /阈值高于读电压/);
    assert.deepEqual(response.structuredContent.origin, cursor);
    const updated = receive(null, parsePacket(response.structuredContent));
    assert.deepEqual(updated.scene, { ...cursor, topic: "why", revision: 9 });
    for (const [action, step] of [["pause", 3], ["back", 2], ["next", 4]]) {
      const packet = (await call("control_ssd_board", { cursor, action })).structuredContent;
      assert.equal(receive(null, parsePacket(packet)).scene.step, step);
    }
    for (const [name, args] of [
      ["explain_ssd_part", { cursor: { ...cursor, part: "output" }, topic: "why" }],
      ["explain_ssd_part", { cursor: { ...cursor, step: 23 }, topic: "why" }],
      ["explain_ssd_part", { cursor: { ...cursor, frame: -2 }, topic: "why" }],
      ["explain_ssd_part", { cursor: { ...cursor, sample: "<invalid>" }, topic: "why" }],
      ["explain_ssd_part", { cursor, topic: "why", text: "unexpected" }],
      ["explain_ssd_part", { topic: "why" }],
      ["explain_ssd_part", { topic: "undo" }],
      ["explain_ssd_part", { topic: "close", reference: { step: 2 } }],
      ["explain_ssd_part", { topic: "charge", cursor, reference: { part: "cell" } }],
      ["explain_ssd_part", { topic: "charge", cursor: { step: 2, part: "cell" } }],
      ["explain_ssd_part", { topic: "discharge", reference: { step: 2, part: "bitline" } }],
      ["explain_ssd_part", { topic: "discharge", reference: { step: 1 } }],
      ["explain_ssd_part", { topic: "discharge", reference: { part: "cell" } }],
      ["explain_ssd_part", { topic: "discharge", reference: { part: "sense", text: "not accepted" } }],
      ["control_ssd_board", { action: "next" }],
      ["explain_ssd_part", { cursor, topic: "decision" }],
      ["explain_ssd_part", { cursor, topic: "undo" }],
      ["explain_ssd_part", { cursor, topic: "<svg>" }],
      ["explain_ssd_part", { cursor: { ...cursor, history: [cursor] }, topic: "charge" }],
      ["explain_ssd_part", { cursor: { ...cursor, inset: "map" }, topic: "charge" }],
      ["explain_ssd_part", { cursor: { ...cursor, history: [{ ...guided.history[0], extra: 1 }] }, topic: "charge" }],
      ["explain_ssd_part", { cursor: { ...cursor, history: Array(4).fill(guided.history[0]) }, topic: "charge" }],
      ["control_ssd_board", { cursor, action: "reset" }],
      ["show_ssd_board", { unexpected: true }],
    ]) {
      let rejected = false;
      try { rejected = (await call(name, args)).isError === true; }
      catch (error) { rejected = error.code === -32602; }
      assert.ok(rejected, "Expected rejection for " + JSON.stringify(args));
    }
  } finally { await client.close(); }
}

test("local plugin starts from the packaged stdio command, then lists and calls MCP tools", { timeout: 15000 }, async () => {
  const dir = resolve("dist/ssd-whiteboard");
  const plugin = JSON.parse(await readFile(dir + "/plugin.json"));
  const cfg = JSON.parse(await readFile(dir + "/mcp.json"));
  assert.equal(plugin.version, pkg.version);
  assert.equal(plugin.name, "ssd-whiteboard");
  assert.ok([...plugin.extensions["com.openai"].interface.shortDescription].length <= 30);
  const spec = cfg.mcpServers[plugin.name];
  assert.equal(spec.type, "stdio");
  assert.equal(spec.command, "node");
  assert.deepEqual(spec.args, ["${PLUGIN_ROOT}/server.cjs"]);
  assert.equal(spec.cwd, "${PLUGIN_ROOT}");
  await verify(new StdioClientTransport({ command: spec.command, args: [dir + "/server.cjs"], cwd: dir }), true);
});

test("built Worker serves the same lesson and supports 2026-07-28 over the Fetch API", { timeout: 15000 }, async () => {
  const url = new URL("https://lesson.invalid/mcp");
  assert.equal(await (await worker.fetch(new Request("https://lesson.invalid/"))).text(), demo);
  await verify(new StreamableHTTPClientTransport(url, {
    fetch: async (input, init) => worker.fetch(new Request(input, init)),
  }), true);
});

test("user HTTP entry point, both MCP revisions, request size and local origin", { timeout: 25000 }, async t => {
  const processUnderTest = spawn(process.execPath, ["dist/http.mjs"], { env: { PORT: "0" } });
  t.after(() => processUnderTest.kill());
  const [stdout] = await once(processUnderTest.stdout, "data", { signal: AbortSignal.timeout(7000) });
  const root = String(stdout).trim();
  assert.match(root, /^http:\/\/127\.0\.0\.1:\d+\/$/);
  assert.equal(await (await fetch(root)).text(), demo);
  const url = new URL("mcp", root);
  for (const modern of [true, false]) await verify(new StreamableHTTPClientTransport(url), modern);
  assert.equal((await fetch(url)).status, 405);
  const post = (body, headers = {}) => fetch(url, {
    method: "POST", body, headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", ...headers },
  });
  assert.equal((await post("{}", { Origin: "https://other.invalid" })).status, 403);
  assert.equal((await post("x".repeat(32769))).status, 413);
  assert.equal((await post("{}", { "Content-Type": "text/plain" })).status, 415);
  assert.equal((await fetch(root + ".git/config")).status, 404);
  assert.equal((await fetch(root + "mcp?token=forbidden")).status, 404);
});

test("private Site JSON-RPC can discover, list and read the widget with bounded inputs", async () => {
  const send = async (method, params, headers = {}) => worker.fetch(new Request("https://lesson.invalid/mcp", {
    method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json", ...headers },
    body: JSON.stringify({ id: 42, jsonrpc: "2.0", method, params }),
  }));
  const call = async (method, params) => {
    const res = await send(method, params);
    assert.equal(res.status, 200);
    return (await res.json()).result;
  };
  assert.ok((await call("server/discover")).supportedVersions.includes("2026-07-28"));
  const uri = (await call("tools/list", {})).tools[0]._meta.ui.resourceUri;
  const resource = (await call("resources/read", { uri })).contents[0];
  assert.equal(resource.text, widget);
  assert.equal(resource._meta.ui.preferredDisplayMode, "inline");
  assert.equal(resource._meta["openai/ui"].preferredDisplayMode, "inline");
  assert.equal(uri, "ui://ssd-whiteboard/v" + pkg.version + "/lesson.html");
  const output = await call("tools/call", { name: "explain_ssd_part", arguments: { cursor, topic: "why" } });
  assert.equal(output.structuredContent.origin.part, "cell");
  assert.equal((await send("tools/call", { name: "unexpected\nheader" })).status, 400);
  assert.equal((await send("tools/list", {}, { Origin: "https://unrelated.invalid" })).status, 403);
  assert.equal((await send("tools/list", { large: "x".repeat(32769) })).status, 413);
});
