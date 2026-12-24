import { McpServer, type CallToolResult } from "@modelcontextprotocol/server";
import { registerAppResource, registerAppTool, RESOURCE_MIME_TYPE } from "@modelcontextprotocol/ext-apps/server";
import { z } from "zod";
import { detail, lessonId, lessonTitle, parts, partIds, samples, steps, topics } from "../content/lesson.ts";
import { insetFor, insetIds, labels } from "../content/insets.ts";
import { isInset, validReference, type Supplement } from "../shared/supplement.ts";
import { allowed, animationMs, commands, cursorOf, explanations, initialBoard, receive, validCursor, type Packet } from "../shared/board.ts";

z.config({ jitless: true });
const uri = "ui://ssd-whiteboard/v" + __VERSION__ + "/lesson.html";
const frameSchema = z.strictObject({
  step: z.int().min(1).max(4), part: z.enum(partIds), sample: z.enum(samples),
  frame: z.int().min(0).max(animationMs), revision: z.int().min(1).max(999999),
  topic: z.enum(topics).nullable().optional(), inset: z.enum(insetIds).optional(), prior: z.enum(insetIds).optional(),
});
const cursorSchema = frameSchema.extend({ history: z.array(frameSchema).max(3).optional() }).describe("完整的当前白板 cursor，原样传入。没有最新状态时别编造。补图可省略 cursor，控制主课不可省略。");
const outputSchema = z.strictObject({
  lesson: z.literal(lessonId), action: z.enum(commands), origin: cursorSchema,
  topic: z.enum(explanations).nullable(), version: z.literal(__VERSION__),
});
const referenceSchema = z.strictObject({
  step: z.int().min(1).max(4).optional(), part: z.enum(partIds).optional(), sample: z.enum(samples).optional(),
}).describe("仅在缺 cursor 时可用。只标注本段对话中明确的步骤、部件或样本。未知字段省略，均未知就只传 topic。");
// The standalone shape intentionally cannot supply a cursor for later navigation.
const explanationOutput = outputSchema.extend({
  action: z.enum(["explain", "illustrate"]), topic: z.enum(explanations),
  origin: cursorSchema.optional(), reference: referenceSchema.optional(),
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
  return { isError: true, content: [{ type: "text", text: "步骤、部件或补图不匹配。原画面保持不变。不要猜测进度。已明确的机制可仅按主题独立补图。" }] };
}
function illustrate(topic: Supplement["topic"], reference: unknown): CallToolResult {
  const packet: Supplement = { lesson: lessonId, action: "illustrate", version: __VERSION__, topic };
  if (reference !== undefined) {
    if (!validReference(reference, topic)) return refused();
    packet.reference = reference;
  }
  const { step, part, sample } = packet.reference ?? {};
  const caption = [step && "第 " + step + " 步", part && parts[part].name, labels[topic]].filter(Boolean).join(" · ");
  const example = insetFor(topic, sample ?? "low");
  return {
    structuredContent: packet,
    content: [{ type: "text", text: "本轮独立补图 · " + caption + "。示例说明：" + example.note +
      " 原白板进度未改动。请结合提问用文字解释，不把示例当成当前样本，不要求重选。" }],
  };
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
      instructions: "中文互动白板。只在明确打开课程时用 show_ssd_board。普通文字或听写追问直接在聊天里解释，不调用工具。尊重本轮只用文字的要求。结合可见步骤、选中部件和 visible 作答，不根据次数推断理解程度。卡点含糊先澄清。" +
        "当用户要求补画，或现图缺少明确需要的中间机制，在本轮调用 explain_ssd_part 一次并在聊天里补充文字。即使上一轮只用文字、这一轮没有 cursor，也要按已知机制调用。不要用 Mermaid、重开课程或要求再点一次来代替补图。不为普通追问重复画图。" +
        "仅在有最新 cursor 且用户明确进退或暂停时调用 control_ssd_board 一次。不得编造状态、传原始对话、音频或个人信息。" },
  );
  registerAppResource(server, lessonTitle, uri, { mimeType: RESOURCE_MIME_TYPE, _meta: metadata },
    async () => ({ contents: [{ uri, mimeType: RESOURCE_MIME_TYPE, text: __WIDGET_HTML__, _meta: metadata }] }));
  registerAppTool(server, "show_ssd_board", {
    ...common, title: "打开 SSD 白板",
    description: "首次打开「SSD 怎样读出一个比特」互动课。用户追问、暂停、继续或返回时禁止调用。",
    inputSchema: z.strictObject({}),
  }, async () => response({ lesson: lessonId, action: "open", origin: cursorOf(initialBoard().scene), topic: null }));
  registerAppTool(server, "explain_ssd_part", {
    ...common, outputSchema: explanationOutput, title: "在本轮补画中间过程",
    description: "原图能讲清时直接回答，不调用工具。本轮要求补图或缺关键机制时调用，即使缺少 cursor 也能画。map 地址映射，page 并行读取，charge 电荷作用，threshold 读电压与阈值，string 串联，discharge 导通后位线电压下降，decision 判高低，latch 锁存，ecc 纠错。" +
      "有最新 cursor 且匹配 choices 时原样传入并保留主课。若最新状态缺失，只传 topic 就能在当前回复展示独立补图，另可带已知的 reference，例如第 2 步读出电路用 step=2、part=sense。无需重选。两种状态参数不能混用。" +
      "仅在用户明确要求且有完整 cursor 时才可用 undo 撤回、close 收起、why 原理、analogy 比喻、compare 辨析。",
    inputSchema: z.strictObject({
      topic: z.enum(explanations), cursor: cursorSchema.optional(), reference: referenceSchema.optional(),
    }),
  }, async ({ cursor, topic, reference }) => {
    if (cursor === undefined) return isInset(topic) ? illustrate(topic, reference) : refused();
    return reference === undefined && validCursor(cursor) && allowed(cursor, topic)
      ? response({ lesson: lessonId, action: "explain", origin: cursorOf(cursor, cursor.history), topic }) : refused();
  });
  registerAppTool(server, "control_ssd_board", {
    ...common, title: "按指令控制白板",
    description: "只有用户明确说“继续 / 下一步”才传 next，明确要求“上一步”传 back，明确说“暂停”传 pause。每次仅一次，不在追问时调用。",
    inputSchema: z.strictObject({ cursor: cursorSchema, action: z.enum(["next", "back", "pause"]) }),
  }, async ({ cursor, action }) => validCursor(cursor)
    ? response({ lesson: lessonId, action, origin: cursorOf(cursor, cursor.history), topic: null }) : refused());
  return server;
}
