import {
  lessonId, steps, stepNumbers, topics, partIds, samples, parts, question, sampleNames, detail,
  type Step, type Topic, type Sample, type Part,
} from "../content/lesson.ts";
import { choices, insetFor, insetIds, labels, type Inset } from "../content/insets.ts";

export const animationMs = 6500;
export const commands = ["open", "explain", "pause", "next", "back"] as const;
export const explanations = [...topics, ...insetIds, "undo", "close"] as const;
type Explanation = (typeof explanations)[number];
export type Command = (typeof commands)[number];

/** Only finite lesson state, no text or identifiers. Older cursors lack the optional fields. */
type Frame = {
  step: Step; part: Part; sample: Sample; frame: number; revision: number;
  topic?: Topic | null; inset?: Inset; prior?: Inset;
};
export type Cursor = Frame & { history?: Frame[] };
export type Scene = Frame & { topic: Topic | null };
export type Board = { scene: Scene; playing: boolean; trail: Scene[] };
export type Change =
  | { type: "pause" | "play" | "next" | "back" | "restart" }
  | { type: "tick"; elapsed: number }
  | { type: "pick"; part: Part }
  | { type: "sample"; sample: Sample }
  | { type: "explain"; topic: Explanation | null };

export type Packet = {
  lesson: typeof lessonId; action: Command; origin: Cursor; topic: Explanation | null;
};
export type Snapshot = { version: 2; lesson: typeof lessonId; scene: Scene; trail: Scene[] };

function compact({ step, part, sample, frame, revision, topic, inset, prior }: Frame): Frame {
  return { step, part, sample, frame, revision, ...(topic && { topic }), ...(inset && { inset }), ...(prior && { prior }) };
}
export function cursorOf(frame: Frame, history?: Frame[]): Cursor {
  return { ...compact(frame), ...(history?.length && { history: history.map(compact) }) };
}
function cleanScene(frame: Frame): Scene {
  return { ...compact(frame), topic: frame.topic ?? null };
}
export function initialBoard(reduceMotion = false): Board {
  return {
    scene: { step: 1, part: "chip", sample: "low", frame: reduceMotion ? animationMs : 0, revision: 1, topic: null },
    playing: !reduceMotion, trail: [],
  };
}
function visit(step: Step, sample: Sample, revision: number, reduce: boolean): Scene {
  return { step, part: steps[step].focus, sample, frame: reduce ? animationMs : 0, revision, topic: null };
}
function bump(scene: Scene) {
  return scene.revision >= 999999 ? 1 : scene.revision + 1;
}
export function transition(board: Board, action: Change, reduceMotion = false): Board {
  const { scene, playing, trail } = board;
  const revision = bump(scene);
  switch (action.type) {
    case "tick": {
      if (!playing || !Number.isFinite(action.elapsed) || action.elapsed <= 0) return board;
      const frame = Math.min(animationMs, scene.frame + Math.trunc(action.elapsed));
      // A timer can only finish this animation. It cannot navigate the lesson.
      return { ...board, scene: { ...scene, frame }, playing: frame < animationMs };
    }
    case "pause":
      return playing ? { ...board, playing: false, scene: { ...scene, revision } } : board;
    case "play":
      return { ...board, playing: true, scene: { ...scene, revision, frame: scene.frame === animationMs ? 0 : scene.frame } };
    case "restart":
      return scene.step === 4 ? { scene: visit(1, "low", revision, reduceMotion), playing: !reduceMotion, trail: [] } : board;
    case "next": {
      if (scene.step === 4) return board;
      const next = visit((scene.step + 1) as Step, scene.sample, revision, reduceMotion);
      return { scene: next, playing: !reduceMotion, trail: [...trail, scene] };
    }
    case "back": {
      if (scene.step === 1) return board;
      const previous = trail.at(-1) ?? visit((scene.step - 1) as Step, scene.sample, revision, true);
      return { scene: { ...previous, revision }, playing: false, trail: trail.slice(0, -1) };
    }
    case "pick": {
      if (!steps[scene.step].visible.includes(action.part)) return board;
      if (action.part === scene.part && scene.topic !== null) return transition(board, { type: "pause" });
      const next = { ...scene, part: action.part, revision };
      if (scene.part !== action.part) {
        delete next.inset;
        delete next.prior;
      }
      return { ...board, playing: false, scene: { ...next, topic: "why" } };
    }
    case "explain": {
      const { topic } = action;
      if (topic === null || member(topics, topic)) {
        if (scene.topic === topic && !playing) return board;
        return { ...board, playing: false, scene: { ...scene, topic, revision } };
      }
      if (!allowed(scene, topic)) return board;
      const next = { ...scene, revision };
      if (topic === "close" || topic === "undo") {
        delete next.inset;
        delete next.prior;
        if (topic === "undo" && scene.prior) next.inset = scene.prior;
      } else {
        if (topic === scene.inset) return board;
        if (scene.inset) next.prior = scene.inset;
        next.inset = topic;
      }
      return { ...board, playing: false, scene: next };
    }
    case "sample":
      if (scene.step === 1 || scene.sample === action.sample) return board;
      return { ...board, playing: false, scene: { ...scene, sample: action.sample, revision, frame: animationMs } };
  }
}

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
function member<T extends string | number>(items: readonly T[], x: unknown): x is T {
  return items.some(item => item === x);
}
function integer(x: unknown, min: number, max: number): x is number {
  return typeof x === "number" && Number.isInteger(x) && x >= min && x <= max;
}
function validFrame(value: unknown): value is Frame {
  if (!record(value) || !member(stepNumbers, value.step) || !member(partIds, value.part) ||
    !steps[value.step].visible.includes(value.part) || !member(samples, value.sample) ||
    !integer(value.frame, 0, animationMs) || !integer(value.revision, 1, 999999)) return false;
  const options = choices[value.part];
  return (value.topic === undefined || value.topic === null || member(topics, value.topic)) &&
    (value.inset === undefined || member(options, value.inset)) &&
    (value.prior === undefined || (value.inset !== undefined && value.prior !== value.inset && member(options, value.prior)));
}
function validHistory(history: unknown, step: Step): history is Frame[] {
  if (!Array.isArray(history) || history.length >= step) return false;
  const first = step - history.length;
  for (let i = 0; i < history.length; i++) {
    const entry: unknown = history[i];
    if (!validFrame(entry) || "history" in entry || entry.step !== first + i) return false;
  }
  return true;
}
export function validCursor(value: unknown): value is Cursor {
  return validFrame(value) && (!("history" in value) || validHistory(value.history, value.step));
}
export function allowed(frame: Frame, topic: Explanation): boolean {
  if (topic === "undo" || topic === "close") return !!frame.inset;
  return member(topics, topic) || choices[frame.part].includes(topic);
}
export function snapshot({ scene, trail }: Board): Snapshot {
  return { version: 2, lesson: lessonId, scene: cleanScene(scene), trail: trail.map(cleanScene) };
}
export function restore(value: unknown): Board | null {
  if (!record(value) || value.lesson !== lessonId || (value.version !== undefined && value.version !== 2) ||
    !validFrame(value.scene) || "history" in value.scene || value.scene.topic === undefined ||
    !validHistory(value.trail, value.scene.step)) return null;
  return { scene: cleanScene(value.scene), playing: false, trail: value.trail.map(cleanScene) };
}
export function parsePacket(value: unknown): Packet | null {
  if (!record(value) || value.lesson !== lessonId || !member(commands, value.action) ||
    !validCursor(value.origin) || !(value.topic === null || (member(explanations, value.topic) && allowed(value.origin, value.topic))) ||
    ((value.action === "explain") !== (value.topic !== null))) return null;
  return { lesson: lessonId, action: value.action, origin: cursorOf(value.origin, value.origin.history), topic: value.topic };
}
/** A different tool call can get its own view. Its finite cursor is the only
 * transferable state. A live view always keeps its own time and history. */
export function receive(current: Board | null, data: Packet, reduceMotion = false): Board {
  if (data.action === "open") return current ?? initialBoard(reduceMotion);
  const { origin } = data;
  const state = current ?? { scene: cleanScene(origin), playing: false, trail: origin.history?.map(cleanScene) ?? [] };
  const { step, sample, part, revision, inset } = state.scene;
  if (step !== origin.step || part !== origin.part || sample !== origin.sample ||
    revision !== origin.revision || inset !== origin.inset ||
    (origin.topic !== undefined && state.scene.topic !== origin.topic) ||
    (inset && state.scene.prior !== origin.prior)) return state;
  if (data.action === "explain") return transition(state, { type: "explain", topic: data.topic });
  return transition(state, { type: data.action }, reduceMotion);
}
export function copyPrompt(scene: Scene) {
  const { step, part, sample, inset } = scene;
  const sampleName = step === 1 ? "" : "，" + sampleNames[sample] + "样本";
  const focus = inset ? "补图「" + labels[inset] + "」里，" + insetFor(inset, sample).title : question(step, part);
  return "在「SSD 怎样读出一个比特」第 " + step + " 步，我选了“" + parts[part].name +
    "”" + sampleName + "。" + focus + "请只解释这一步，保留选中部件。";
}
export function modelContext(board: Board) {
  const { scene, trail } = board;
  const { step, part, topic, sample, inset } = scene;
  return {
    lesson: lessonId, cursor: cursorOf(scene, trail), partName: parts[part].name,
    title: steps[step].title, playback: board.playing ? "playing" : "paused",
    visible: [steps[step].explain(sample), topic && detail(step, part, sample, topic), inset && insetFor(inset, sample).note].filter(Boolean),
    choices: Object.fromEntries(choices[part].map(id => [id, labels[id]])),
    instruction: "普通追问就在聊天里沿用原图解释，不调用工具。结合已知步骤和部件自然作答，不推断水平。要求补图或明确缺一环时，在当轮调用 explain_ssd_part 及匹配的 topic，附简明解释。优先原样传最新 cursor。后续轮若缺 cursor，省略它，仍可单独补图，不要求重选。仅明确要求时移动一步。",
  };
}
