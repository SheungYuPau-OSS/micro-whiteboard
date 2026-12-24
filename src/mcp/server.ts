import { McpServer, type CallToolResult } from "@modelcontextprotocol/server";
import { registerAppResource, registerAppTool, RESOURCE_MIME_TYPE } from "@modelcontextprotocol/ext-apps/server";
import { z } from "zod";
import { detail, lessonId, lessonTitle, parts, partIds, samples, steps, topics } from "../content/lesson.ts";
import { insetFor, insetIds } from "../content/insets.ts";
import { allowed, animationMs, commands, cursorOf, explanations, initialBoard, receive, validCursor, type Packet } from "../shared/board.ts";

z.config({ jitless: true });
const uri = "ui://ssd-whiteboard/v" + __VERSION__ + "/lesson.html";
const frameSchema = z.strictObject({
  step: z.int().min(1).max(4), part: z.enum(partIds), sample: z.enum(samples),
  frame: z.int().min(0).max(animationMs), revision: z.int().min(1).max(999999),
  topic: z.enum(topics).nullable().optional(), inset: z.enum(insetIds).optional(), prior: z.enum(insetIds).optional(),
});
const cursorSchema = frameSchema.extend({ history: z.array(frameSchema).max(3).optional() }).describe("原样使用最新白板上下文的 cursor。缺少时只用文字回答，切勿猜测或重新开始。");
const outputSchema = z.strictObject({
  lesson: z.literal(lessonId), action: z.enum(commands), origin: cursorSchema,
  topic: z.enum(explanations).nullable(), version: z.literal(__VERSION__),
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
  "openai/widgetDescription": "一节可点选芯片、单元和读出电路的中文白板。逐步停住，追问先沿用原图，需要时补看一段因果。",
};

function refused(): CallToolResult {
  return { isError: true, content: [{ type: "text", text: "步骤、部件或补图不匹配。保留原画面，直接用文字回答或请用户点选部件。" }] };
}
function response(packet: Packet): CallToolResult {
  const board = receive(null, packet);
  const { step, part, sample, topic, inset } = board.scene;
  const text = topic
    ? parts[part].name + " · " + detail(step, part, sample, topic)
    : steps[step].title + "。" + steps[step].explain(sample);
  const status = packet.action === "pause" ? "本步已暂停。" : "";
  const focus = inset && (inset === packet.topic || packet.topic === "undo") ? insetFor(inset, sample) : null;
  const summary = focus ? parts[part].name + " · " + focus.title + focus.note : text;
  return {
    content: [{ type: "text", text: "第 " + step + " 步，" + status + summary + " 保持本步。普通追问在对话中解释即可。" }],
    structuredContent: { ...packet, version: __VERSION__ },
  };
}

export function createServer() {
  const server = new McpServer(
    { name: "ssd-whiteboard", version: __VERSION__ },
    { capabilities: { resources: {}, tools: {} }, logger: {},
      instructions: "中文互动白板。只在用户明确想打开课程时调用 show_ssd_board。普通文字或听写追问默认根据当前图和 visible 直接在聊天中解释，不调用工具。尊重只用文字的要求。不要根据次数猜测理解程度。卡点不明确先问。仅在明确要求图示或当前图缺少理解所需的中间机制时，选一个匹配的补图。已呈现的内容不重复调用。主课仅按明确的进退或暂停请求调用 control_ssd_board 一次。严禁传入原始对话、音频或个人信息。没有最新 cursor 时根据已知问题用文字回答，或请用户点图复制追问，勿重开白板。" },
  );
  registerAppResource(server, lessonTitle, uri, { mimeType: RESOURCE_MIME_TYPE, _meta: metadata },
    async () => ({ contents: [{ uri, mimeType: RESOURCE_MIME_TYPE, text: __WIDGET_HTML__, _meta: metadata }] }));
  registerAppTool(server, "show_ssd_board", {
    ...common, title: "打开 SSD 白板",
    description: "首次打开「SSD 怎样读出一个比特」互动课。用户追问、暂停、继续或返回时禁止调用。",
    inputSchema: z.strictObject({}),
  }, async () => response({ lesson: lessonId, action: "open", origin: cursorOf(initialBoard().scene), topic: null }));
  registerAppTool(server, "explain_ssd_part", {
    ...common, title: "按需补看选中部件",
    description: "原图能讲清时直接回答，不调用工具。只在要求补图或明确卡点需要中间机制时，从最新 choices 选一项。map 地址映射，page 并行读取，charge 电荷作用，threshold 比较读电压与阈值，string 串联通路，discharge 位线放电，decision 判决基准，latch 锁存，ecc 纠错。保持选中、主步骤和原讲解。仅在明确要求时用 undo 撤回补图、close 收起，或用 why / analogy / compare 切换图上原理、比喻、辨析。已显示的内容不要重复。只传原样 cursor 和 topic。",
    inputSchema: z.strictObject({ cursor: cursorSchema, topic: z.enum(explanations) }),
  }, async ({ cursor, topic }) => validCursor(cursor) && allowed(cursor, topic)
    ? response({ lesson: lessonId, action: "explain", origin: cursorOf(cursor, cursor.history), topic }) : refused());
  registerAppTool(server, "control_ssd_board", {
    ...common, title: "按指令控制白板",
    description: "只有用户明确说“继续 / 下一步”才传 next，明确要求“上一步”传 back，明确说“暂停”传 pause。每次仅一次，不在追问时调用。",
    inputSchema: z.strictObject({ cursor: cursorSchema, action: z.enum(["next", "back", "pause"]) }),
  }, async ({ cursor, action }) => validCursor(cursor)
    ? response({ lesson: lessonId, action, origin: cursorOf(cursor, cursor.history), topic: null }) : refused());
  return server;
}
