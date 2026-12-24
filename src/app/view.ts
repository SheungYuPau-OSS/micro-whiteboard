import {
  animationMs, copyPrompt, initialBoard, parsePacket, receive, restore, snapshot, transition,
  type Board, type Change, type Snapshot,
} from "../shared/board.ts";
import {
  stepNumbers, steps, parts, topics, topicLabels, detail, question, modelNote, scopeNote,
} from "../content/lesson.ts";
import { InsetView } from "./inset.ts";
import { diagram } from "./illustration.ts";

const byId = (id: string) => document.getElementById(id)!;
const button = (id: string) => byId(id) as HTMLButtonElement;
const svgSymbol = {
  playing: '<svg viewBox="0 0 20 20"><path d="M6.6 3.2v13.6m6.8-13.6v13.6" style="stroke-width:3.3"/></svg>',
  paused: '<svg viewBox="0 0 20 20"><path d="M6 3.5v13l10-6.5Z" style="fill:currentColor"/></svg>',
  ended: '<svg viewBox="0 0 20 20"><path d="M3.3 9a7 7 0 1 1 1.9 6M3 4v5h5" style="stroke-width:2"/></svg>',
};
const motion = matchMedia("(prefers-reduced-motion: reduce)");

export type Connection = "local" | "waiting" | "context" | "manual";
const modes = { local: "离线演示", waiting: "连接中", context: "互动课", manual: "手动追问" };
const hints = {
  local: "离线可看预设解答。要自己提问，可复制到 ChatGPT 发送。",
  waiting: "正在连接。可以先点图看解答。",
  context: "请在 ChatGPT 原输入框打字或听写后发送。若没带上部件，可复制追问。",
  manual: "当前无法确认宿主上下文。请复制追问，粘贴到 ChatGPT 后发送。",
};

export class BoardView {
  private board: Board | null = null;
  private sceneKey = "";
  private animation = 0;
  private lastTime = 0;
  private pendingCopy = 0;
  private stopped = false;
  private readonly lifecycle = new AbortController();
  private connected: Connection = "local";
  private readonly inset: InsetView;
  private readonly stage = byId("diagram");
  private readonly guide = byId("guide-panel") as HTMLDialogElement;
  private readonly stepElements: HTMLLIElement[] = [];
  private readonly topics = new Map<string, HTMLButtonElement>();
  private readonly sampleButtons = document.querySelectorAll<HTMLButtonElement>("[data-sample]");
  private marker: SVGCircleElement | null = null;
  private voltage: SVGRectElement | null = null;
  private sweeps: NodeListOf<SVGPathElement> | undefined;
  constructor(private readonly changed: (state: Board) => void) {
    for (const step of stepNumbers) {
      const li = document.createElement("li");
      const n = document.createElement("span");
      n.textContent = String(step).padStart(2, "0");
      li.append(n, steps[step].label);
      document.querySelector(".steps")!.append(li);
      this.stepElements.push(li);
    }
    for (const topic of topics) {
      const el = document.createElement("button");
      el.type = "button";
      el.textContent = topicLabels[topic];
      el.addEventListener("click", () => this.act({ type: "explain", topic: this.board?.scene.topic === topic ? null : topic }));
      byId("inset-toggle").before(el);
      this.topics.set(topic, el);
    }
    this.inset = new InsetView(topic => this.act({ type: "explain", topic }));
    this.sampleButtons.forEach(el => el.addEventListener("click", () => {
      const sample = el.dataset.sample;
      if (sample === "low" || sample === "high") this.act({ type: "sample", sample });
    }));
    byId("version").textContent = "v" + __VERSION__;
    byId("model").textContent = modelNote;
    byId("scope").textContent = scopeNote;
    button("guide").onclick = () => { this.act({ type: "pause" }); this.guide.showModal(); };
    button("close-guide").onclick = () => this.guide.close();
    button("previous").onclick = () => this.act({ type: "back" });
    button("next").onclick = () => {
      if (this.board?.scene.step === 4) this.act({ type: "restart" });
      else this.act({ type: "next" });
    };
    button("play").onclick = () => this.act({ type: this.board?.playing ? "pause" : "play" });
    button("copy").onclick = () => void this.copy();
    button("select-prompt").onclick = () => this.selectPrompt();
    this.stage.onclick = event => {
      if (!(event.target instanceof Element) || !this.board) return;
      const id = event.target.closest("[data-part]")?.getAttribute("data-part");
      const part = steps[this.board.scene.step].visible.find(p => p === id);
      if (part) this.act({ type: "pick", part });
    };
    const { signal } = this.lifecycle;
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) this.act({ type: "pause" });
    }, { signal });
    window.addEventListener("pagehide", () => this.act({ type: "pause" }), { signal });
    motion.addEventListener("change", () => { if (motion.matches) this.act({ type: "pause" }); }, { signal });
  }

  start(saved?: unknown) {
    if (!this.board) this.update(restore(saved) ?? initialBoard(motion.matches));
  }
  restoreSaved(saved: unknown) {
    const value = restore(saved);
    if (!this.board && value) this.update(value);
  }
  get state(): Board | null { return this.board; }
  save(): Snapshot | undefined { return this.board ? snapshot(this.board) : undefined; }

  setConnection(mode: Connection) {
    if (this.connected === mode && byId("hint").textContent === hints[mode]) return;
    this.connected = mode;
    byId("host-guide").hidden = mode === "local";
    byId("mode").textContent = modes[mode];
    byId("hint").textContent = hints[mode];
  }
  accept(raw: unknown) {
    const packet = parsePacket(raw);
    if (!packet) return;
    const board = receive(this.board, packet, motion.matches);
    if (board !== this.board) this.update(board);
  }
  stop() {
    this.act({ type: "pause" });
    this.stopped = true;
    this.lifecycle.abort();
    this.pendingCopy++;
    cancelAnimationFrame(this.animation);
  }
  private act(action: Change) {
    if (!this.board || this.stopped) return;
    const board = transition(this.board, action, motion.matches);
    if (board !== this.board) this.update(board);
  }
  private update(board: Board) {
    if (this.stopped) return;
    if (document.hidden && board.playing) board = transition(board, { type: "pause" });
    const old = this.board;
    this.board = board;
    this.pendingCopy++;
    byId("prompt-panel").hidden = true;
    byId("hint").hidden = false;
    const before = old?.scene;
    const now = board.scene;
    // When only a detail changes, preserve the original SVG, frame, answer
    // and keyboard focus. The supplementary diagram is completely static.
    if (!before || before.step !== now.step || before.sample !== now.sample ||
        before.part !== now.part || before.frame !== now.frame || before.topic !== now.topic ||
        old.playing !== board.playing) this.render(board);
    this.inset.render(now);
    cancelAnimationFrame(this.animation);
    if (board.playing) {
      this.lastTime = performance.now();
      this.animation = requestAnimationFrame(this.tick);
    }
    this.changed(board);
  }
  private tick = (now: number) => {
    if (!this.board?.playing) return;
    const elapsed = Math.max(0, Math.floor(now - this.lastTime));
    this.lastTime += elapsed;
    const next = transition(this.board, { type: "tick", elapsed });
    if (!next.playing) return this.update(next);
    this.board = next;
    this.frame(next.scene.frame);
    this.animation = requestAnimationFrame(this.tick);
  };
  private frame(ms: number) {
    const progress = ms / animationMs;
    const along = Math.min(1, progress / .86);
    if (this.marker && this.sweeps?.[0]) {
      const track = this.sweeps[0];
      const point = track.getPointAtLength(track.getTotalLength() * along);
      this.marker.setAttribute("cx", String(point.x));
      this.marker.setAttribute("cy", String(point.y));
      this.marker.style.opacity = String(Math.min(1, (1 - progress) * 7));
    }
    this.voltage?.setAttribute("width", String(87 * Math.min(1, progress * 2.6)));
    this.voltage?.setAttribute("opacity", String(.6 * (1 - progress)));
    byId("elapsed").style.transform = "scaleX(" + progress + ")";
    this.sweeps?.forEach(path => {
      path.setAttribute("stroke-dashoffset", String(-Math.round((along) * 1000)));
      path.style.opacity = progress >= 1 ? "0" : "1";
    });
  }
  private draw({ scene }: Board) {
    const { step, sample } = scene;
    const picture = diagram(step, sample);
    // The renderer only receives built-in diagrams and option IDs, never model markup.
    this.stage.innerHTML = picture.body;
    byId("diagram-desc").textContent = picture.description;
    for (const [part, x, y] of picture.buttons) {
      const el = document.createElement("button");
      el.type = "button";
      el.className = "hotspot";
      el.dataset.part = part;
      el.textContent = parts[part].name;
      el.setAttribute("aria-label", parts[part].name + "，点选并追问");
      el.style.left = x / 360 * 100 + "%";
      el.style.top = y / 232 * 100 + "%";
      this.stage.append(el);
    }
    this.marker = this.stage.querySelector("[data-travel]");
    this.voltage = this.stage.querySelector("[data-voltage]");
    this.sweeps = this.stage.querySelectorAll("[data-sweep]");
  }
  private render(board: Board) {
    const { scene, playing } = board;
    const { step, part, sample, topic, frame } = scene;
    const info = steps[step];
    const key = step + sample;
    if (this.sceneKey !== key) {
      this.draw(board);
      this.sceneKey = key;
    }
    const app = byId("app");
    app.setAttribute("aria-busy", "false");
    app.dataset.step = String(step);
    app.dataset.selected = part;
    app.dataset.sample = sample;
    app.dataset.explaining = String(topic !== null);
    this.stepElements.forEach((el, index) => {
      if (index + 1 === step) el.setAttribute("aria-current", "step");
      else el.removeAttribute("aria-current");
      el.classList.toggle("done", index + 1 < step);
    });
    this.stage.querySelectorAll<HTMLButtonElement>(".hotspot").forEach(el => el.setAttribute("aria-pressed", String(el.dataset.part === part)));
    this.stage.querySelectorAll("[data-focus]").forEach(el => el.classList.toggle("highlight", el.getAttribute("data-focus") === part));
    byId("diagram-title").textContent = info.scene;
    byId("step-heading").textContent = info.title;
    byId("description").textContent = info.explain(sample);
    byId("count").textContent = step + " / 4";
    button("previous").disabled = step === 1;
    button("next").textContent = step === 4 ? "从头看" : "下一步";
    const ended = frame >= animationMs;
    byId("play-label").textContent = playing ? "暂停" : ended ? "重播" : "继续演示";
    byId("play-symbol").innerHTML = svgSymbol[playing ? "playing" : ended ? "ended" : "paused"];
    byId("play-status").textContent = playing ? "演示中" : ended ? "本步已停" : "已暂停";
    byId("samples").hidden = step === 1;
    this.sampleButtons.forEach(el => el.setAttribute("aria-pressed", String(el.dataset.sample === sample)));
    byId("part-name").textContent = parts[part].name;
    byId("question").textContent = question(step, part);
    this.topics.forEach((el, id) => el.setAttribute("aria-pressed", String(topic === id)));
    byId("answer").hidden = topic === null;
    byId("answer").textContent = topic ? detail(step, part, sample, topic) : "";
    byId("hint").textContent = hints[this.connected];
    this.frame(scene.frame);
  }
  private selectPrompt() {
    if (this.stopped || byId("prompt-panel").hidden) return;
    const range = document.createRange();
    range.selectNodeContents(byId("prompt"));
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  }
  private async copy() {
    if (!this.board || this.stopped) return;
    this.act({ type: "pause" });
    const request = ++this.pendingCopy;
    const phrase = copyPrompt(this.board.scene);
    byId("prompt").textContent = phrase;
    byId("prompt-panel").hidden = false;
    byId("hint").hidden = true;
    button("select-prompt").hidden = false;
    byId("copy-status").textContent = "如未复制，请长按下方文字复制。";
    // Scroll only this view, never the outer chat or its composer.
    const panel = byId("prompt-panel").getBoundingClientRect();
    const bottom = window.innerHeight - (parseFloat(getComputedStyle(document.body).paddingBottom) || 0);
    if (panel.bottom > bottom) window.scrollBy(0, Math.min(panel.top, panel.bottom - bottom + 4));
    try {
      await navigator.clipboard.writeText(phrase);
      if (request !== this.pendingCopy) return;
      button("select-prompt").hidden = true;
      byId("copy-status").textContent = "已复制。请粘贴到 ChatGPT 输入框，确认后发送。";
    } catch {
      if (request !== this.pendingCopy) return;
      byId("copy-status").textContent = "无法直接复制。请长按下方文字复制。";
      this.selectPrompt();
    }
  }
}
