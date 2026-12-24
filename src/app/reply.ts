import { labels, type Inset } from "../content/insets.ts";
import { parts, sampleNames, type Sample } from "../content/lesson.ts";
import type { Scene } from "../shared/board.ts";
import type { Supplement } from "../shared/supplement.ts";
import { drawInset } from "./inset.ts";

const get = (id: string) => document.getElementById(id)!;
const app = get("app");
const slot = get("reply-slot");
const panel = get("inset-panel");
const toolbar = panel.querySelector<HTMLElement>(".inset-tools")!;
const close = get("reply-close");

/** Only the newly mounted tool reply leads with the diagram. Move the same
 * panel, including its controls, so there is no second copy or second state. */
export function leadWithDiagram(scene: Scene) {
  if (!scene.inset) return;
  app.dataset.reply = "board";
  get("reply").hidden = false;
  close.hidden = false;
  close.onclick = event => {
    get("inset-toggle").click();
    // Keyboard users need the focused control in view after the panel collapses.
    get("inset-toggle").focus({ preventScroll: event.detail > 0 });
  };
  slot.append(panel);
  panel.append(toolbar);
  get("inset-title").setAttribute("aria-level", "3");
  syncReply(scene);
}

export function syncReply(scene: Scene) {
  if (app.dataset.reply !== "board") return;
  if (scene.inset) {
    get("reply-heading").textContent = "第 " + scene.step + " 步 · " + parts[scene.part].name + " · " + labels[scene.inset];
    return;
  }
  delete app.dataset.reply;
  get("reply").hidden = true;
  panel.prepend(toolbar);
  get("answer").before(panel);
  get("inset-title").removeAttribute("aria-level");
}

/** No current cursor. Compare examples without constructing a Board, saving a
 * snapshot, or telling the model that a learner selected an example. */
export function showExample({ topic, reference }: Supplement) {
  const { step, part, sample } = reference ?? {};
  app.dataset.reply = "example";
  app.setAttribute("aria-busy", "false");
  get("mode").textContent = "本轮补图";
  get("reply-heading").textContent = [
    step && "第 " + step + " 步", part && parts[part].name, labels[topic],
  ].filter(Boolean).join(" · ");
  get("reply").hidden = get("reply-note").hidden = get("example-guide").hidden = false;
  get("inset-title").setAttribute("aria-level", "3");
  slot.append(panel);
  panel.hidden = false;
  toolbar.hidden = true;
  const compare = !constantExamples.includes(topic);
  get("examples").hidden = !compare;
  function show(value: Sample) {
    const selected = get("example-" + value);
    if (selected.getAttribute("aria-pressed") === "true") return;
    for (const key of ["low", "high"] as const) {
      get("example-" + key).setAttribute("aria-pressed", String(key === value));
    }
    drawInset(topic, value);
    if (compare) get("reply-note").textContent = sampleNames[value] + "示例 · 仅作对照，原白板进度不变。";
  }
  get("example-low").onclick = () => show("low");
  get("example-high").onclick = () => show("high");
  show(sample ?? "low");
}

export function stopReply() {
  close.onclick = get("example-low").onclick = get("example-high").onclick = null;
}

const constantExamples: readonly Inset[] = ["map", "page", "ecc"];
