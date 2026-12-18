import {
  lessonId, steps, stepNumbers, topics, partIds, samples, parts, question, sampleNames,
  type Step, type Topic, type Sample, type Part,
} from "../content/lesson.ts";

export const animationMs = 6500;
export const commands = ["open", "explain", "pause", "next", "back"] as const;
export type Command = (typeof commands)[number];
/** Only this finite, anonymous state can enter the next user turn. */
export type Cursor = {
  step: Step; part: Part; sample: Sample; frame: number; revision: number;
};
export type Scene = Cursor & { topic: Topic | null };
export type Board = { scene: Scene; playing: boolean; trail: Scene[] };
export type Change =
  | { type: "pause" | "play" | "next" | "back" }
  | { type: "tick"; elapsed: number }
  | { type: "pick"; part: Part }
  | { type: "sample"; sample: Sample }
  | { type: "explain"; topic: Topic | null };

export type Packet = {
  lesson: typeof lessonId; action: Command; origin: Cursor; topic: Topic | null;
};
export type Snapshot = { lesson: typeof lessonId; scene: Scene; trail: Scene[] };

export function cursorOf({ step, part, sample, frame, revision }: Cursor): Cursor {
  return { step, part, sample, frame, revision };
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
    case "pick":
      if (!steps[scene.step].visible.includes(action.part)) return board;
      return { ...board, playing: false, scene: { ...scene, part: action.part, topic: "why", revision } };
    case "explain":
      return { ...board, playing: false, scene: { ...scene, topic: action.topic, revision } };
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
export function validCursor(value: unknown): value is Cursor {
  return record(value) && member(stepNumbers, value.step) &&
    member(partIds, value.part) && steps[value.step].visible.includes(value.part) &&
    member(samples, value.sample) && integer(value.frame, 0, animationMs) && integer(value.revision, 1, 999999);
}
function validScene(value: unknown): value is Scene {
  return record(value) && (value.topic === null || member(topics, value.topic)) && validCursor(value);
}
function cleanScene(s: Scene): Scene {
  return { ...cursorOf(s), topic: s.topic };
}
export function snapshot({ scene, trail }: Board): Snapshot {
  return { lesson: lessonId, scene: cleanScene(scene), trail: trail.map(cleanScene) };
}
export function restore(value: unknown): Board | null {
  if (!record(value) || value.lesson !== lessonId || !validScene(value.scene) ||
    !Array.isArray(value.trail) || value.trail.length >= value.scene.step) return null;
  const first = value.scene.step - value.trail.length;
  if (!value.trail.every((s, i) => validScene(s) && s.step === first + i)) return null;
  return { scene: cleanScene(value.scene), playing: false, trail: value.trail.map(cleanScene) };
}
export function parsePacket(value: unknown): Packet | null {
  if (!record(value) || value.lesson !== lessonId || !member(commands, value.action) ||
    !validCursor(value.origin) || !(value.topic === null || member(topics, value.topic)) ||
    ((value.action === "explain") !== (value.topic !== null))) return null;
  return { lesson: lessonId, action: value.action, origin: cursorOf(value.origin), topic: value.topic };
}
/** A fresh host view can be opened for a follow-up. Rebuild it from the cursor,
 * never by opening step 1. An older reply cannot move a live view. */
export function receive(current: Board | null, data: Packet, reduceMotion = false): Board {
  if (data.action === "open") return current ?? initialBoard(reduceMotion);
  const origin = data.origin;
  const state = current ?? { scene: { ...origin, topic: null }, playing: false, trail: [] };
  const { step, sample, part, revision } = state.scene;
  if (step !== origin.step || part !== origin.part || sample !== origin.sample || revision !== origin.revision) return state;
  if (data.action === "explain") return transition(state, { type: "explain", topic: data.topic });
  return transition(state, { type: data.action }, reduceMotion);
}
export function copyPrompt(scene: Scene) {
  const { step, part, sample } = scene;
  const sampleName = step === 1 ? "" : "，" + sampleNames[sample] + "样本";
  return "在「SSD 怎样读出一个比特」第 " + step + " 步，我选了“" + parts[part].name +
    "”" + sampleName + "。" + question(step, part) + "请只解释这一步，保留选中部件。";
}
export function modelContext(board: Board) {
  const { scene } = board;
  return {
    lesson: lessonId, cursor: cursorOf(scene), partName: parts[scene.part].name,
    title: steps[scene.step].title, playback: board.playing ? "playing" : "paused",
    instruction: "追问只调用 explain_ssd_part，照抄 cursor。仅在用户明确说继续、下一步或上一步时移动一步。",
  };
}
