import { McpServer, type CallToolResult } from "@modelcontextprotocol/server";
import { registerAppResource, registerAppTool, RESOURCE_MIME_TYPE } from "@modelcontextprotocol/ext-apps/server";
import { z } from "zod";
import { detail, lessonId, lessonTitle, parts, partIds, samples, steps, topics } from "../content/lesson.ts";
import { animationMs, commands, cursorOf, initialBoard, receive, validCursor, type Packet } from "../shared/board.ts";

z.config({ jitless: true });
const uri = "ui://ssd-whiteboard/v" + __VERSION__ + "/lesson.html";
const cursorSchema = z.strictObject({
  step: z.int().min(1).max(4), part: z.enum(partIds), sample: z.enum(samples),
  frame: z.int().min(0).max(animationMs), revision: z.int().min(1).max(999999),
}).describe("原样使用最新白板上下文的 cursor。缺少时只用文字回答，切勿猜测或重新开始。");
const outputSchema = z.strictObject({
  lesson: z.literal(lessonId), action: z.enum(commands), origin: cursorSchema,
  topic: z.enum(topics).nullable(),
});
const annotations = {
  readOnlyHint: true, destructiveHint: false, openWorldHint: false, idempotentHint: true,
};
const common = {
  annotations, outputSchema,
  _meta: { ui: { resourceUri: uri }, "openai/outputTemplate": uri },
};
const modes = { availableDisplayModes: ["inline", "fullscreen"] as ("inline" | "fullscreen")[], preferredDisplayMode: "inline" as const };
const metadata = {
  // ChatGPT defaults to fullscreen when both modes are declared without a preference.
  ui: { ...modes, csp: { connectDomains: [], resourceDomains: [], frameDomains: [] }, prefersBorder: false },
  "openai/ui": modes,
  "openai/widgetDescription": "一节可点选芯片、单元和读出电路的中文白板。逐步停住，追问时保留当前图。",
};

function refused(): CallToolResult {
  return { isError: true, content: [{ type: "text", text: "这一步与部件不匹配。请保留原画面，使用白板最新的选择或复制追问。" }] };
}
function response(packet: Packet): CallToolResult {
  const board = receive(null, packet);
  const { step, part, sample, topic } = board.scene;
  const text = topic
    ? parts[part].name + " · " + detail(step, part, sample, topic)
    : steps[step].title + "。" + steps[step].explain(sample);
  const status = packet.action === "pause" ? "本步已暂停。" : "";
  return {
    content: [{ type: "text", text: "第 " + step + " 步，" + status + text + " 保留这一步，等用户明确说继续。" }],
    structuredContent: packet,
  };
}

export function createServer() {
  const server = new McpServer(
    { name: "ssd-whiteboard", version: __VERSION__ },
    { capabilities: { resources: {}, tools: {} }, logger: {},
      instructions: "中文互动白板。只在用户明确想打开课程时调用 show_ssd_board。追问只调用 explain_ssd_part，按当前图回答。只在明确要求时调用 control_ssd_board 一次。严禁传入原始对话、音频或个人信息。没有最新 cursor 时根据已知问题用文字回答，或请用户点图复制追问，勿重开白板。" },
  );
  registerAppResource(server, lessonTitle, uri, { mimeType: RESOURCE_MIME_TYPE, _meta: metadata },
    async () => ({ contents: [{ uri, mimeType: RESOURCE_MIME_TYPE, text: __WIDGET_HTML__, _meta: metadata }] }));
  registerAppTool(server, "show_ssd_board", {
    ...common, title: "打开 SSD 白板",
    description: "首次打开「SSD 怎样读出一个比特」互动课。用户追问、暂停、继续或返回时禁止调用。",
    inputSchema: z.strictObject({}),
  }, async () => response({ lesson: lessonId, action: "open", origin: cursorOf(initialBoard().scene), topic: null }));
  registerAppTool(server, "explain_ssd_part", {
    ...common, title: "只解释选中部件",
    description: "对当前白板的文字或已发送的听写追问，保持步骤、样本、选中部件与画面。why 讲原理，analogy 打比方，compare 澄清易混点。只传当前 cursor 和分类，不传问题原文。若用户问题还需要补充，在对话中回答。",
    inputSchema: z.strictObject({ cursor: cursorSchema, topic: z.enum(topics) }),
  }, async ({ cursor, topic }) => validCursor(cursor)
    ? response({ lesson: lessonId, action: "explain", origin: cursorOf(cursor), topic }) : refused());
  registerAppTool(server, "control_ssd_board", {
    ...common, title: "按指令控制白板",
    description: "只有用户明确说“继续 / 下一步”才传 next，明确要求“上一步”传 back，明确说“暂停”传 pause。每次仅一次，不在追问时调用。",
    inputSchema: z.strictObject({ cursor: cursorSchema, action: z.enum(["next", "back", "pause"]) }),
  }, async ({ cursor, action }) => validCursor(cursor)
    ? response({ lesson: lessonId, action, origin: cursorOf(cursor), topic: null }) : refused());
  return server;
}
