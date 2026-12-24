import { choices, insetFor, labels, type Inset, type Sign } from "../content/insets.ts";
import type { Scene } from "../shared/board.ts";
import type { Sample } from "../content/lesson.ts";

// Only built-in course illustrations enter SVG. No host or model strings.
function glyph(sign: Sign, low: boolean) {
  const gold = "#ffd073", white = "#e1f1fc";
  const path = (d: string, color = "currentColor", more = "") =>
    `<path d="${d}" stroke="${color}" ${more}/>`;
  const box = (x: number, y: number, w: number, h: number, color = "currentColor") =>
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="2" fill="${color}"/>`;
  const dots = (n: number, y: number, gap: number, color = gold) =>
    Array.from({ length: n }, (_, i) => `<circle cx="${30 + (i - (n - 1) / 2) * gap}" cy="${y}" r="2.6" fill="${color}"/>`).join("");
  const dash = 'stroke-dasharray="3 3"';
  const cell = (open: boolean) => path("M4 20H16M44 20H56M19 17a3 3 0 1 0 .1 0M41 17a3 3 0 1 0 .1 0", white) +
    path(open ? "M22 20H38" : "M22 19L37 7", open ? "currentColor" : gold);
  switch (sign) {
    case "address": return path("M8 8H40L52 20 40 32H8ZM15 16H32M15 23H25", white) + dots(1, 23, 0);
    case "table": return path("M10 5H50V35H10ZM10 15H50M10 25H50M29 5V35", white) + box(13, 17, 13, 6) + box(32, 17, 15, 6, gold);
    case "row": return path("M8 5H52V35H8ZM19 5V35M30 5V35M41 5V35M8 15H52M8 25H52", white) + box(7, 16, 46, 8);
    case "channels": return [12, 24, 36, 48].map(x => path(`M${x} 5v18m-3-4 3 4 3-4`) + box(x - 4, 27, 8, 8, white)).join("");
    case "one": return dots(5, 20, 10, white) + path("M30 10a10 10 0 1 1-.1 0", gold);
    case "trap": return path("M8 8H52V30H8ZM9 35H51", white) + dots(low ? 2 : 5, 19, 8);
    case "field": return path("M10 5H50M10 35H50", white) + dots(low ? 2 : 5, 13, 8) +
      [18, 30, 42].map(x => path(`M${x} 18v${low ? 13 : 6}m-3-3 3 3 3-3`)).join("");
    case "barrier": return box(23, low ? 24 : 8, 14, low ? 10 : 26, gold) + path("M7 35H53M8 30H16V10m-4 5 4-5 4 5", white);
    case "probe": return path("M6 33H15V18H46V33H54") + path("M6 18H54", white, dash);
    case "levels": return box(22, low ? 25 : 7, 16, low ? 10 : 28, gold) + path("M6 18H54", "currentColor", dash) + path("M7 35H53", white);
    case "others": return path("M3 20H57") + [7, 40].map(x => box(x, 12, 13, 16)).join("") + path("M26 12H34V28H26Z", white, dash);
    case "switch": return cell(low);
    case "chain": return cell(low) + box(4, 14, 9, 12) + box(47, 14, 9, 12);
    case "full":
    case "level": return path("M16 5H44V35H16Z", white) + (sign === "level" && low ? box(19, 26, 22, 6) : box(19, 9, 22, 23));
    case "path": return low
      ? path("M12 4H48M30 4V29m-6-6 6 6 6-6M20 35H40")
      : path("M12 4H48M30 4V14M30 27V35M20 35H40", white) + path("M24 22H36", gold);
    case "sample": return path("M6 4V36H55", white) + path(low ? "M7 9H18Q25 9 33 22T54 30" : "M7 9H18L54 12") +
      path("M42 3V36", white, dash);
    case "reference": return path("M6 20H54", gold, dash) + box(16, low ? 26 : 7, 28, 6);
    case "bit": return path(low ? "M22 13L31 6V34M21 34H41" : "M30 5C15 5 15 35 30 35S45 5 30 5Z", "currentColor", 'stroke-width="4"');
    case "lock": return path("M20 17V13a10 10 0 0 1 20 0V17M15 17H45V35H15Z", white) + path("M30 24V29", gold);
    case "held": return path("M7 5V35H55", white) + path(low ? "M9 30H20V10H54" : "M9 10H20V30H54") + path("M20 5V35", gold, dash);
    case "buffer": return [6, 16, 26, 36, 46].map((x, i) => box(x, 10, 8, 20, i === 2 ? gold : "currentColor")).join("");
    case "check": return path("M30 4L47 10V19Q46 30 30 37Q14 30 13 19V10Z", white) + path("M22 19L28 25 39 13");
    case "host": return path("M9 5H51V28H9ZM30 28V35M20 35H40", white) + path("M17 13H41M17 19H33");
  }
}

const get = (id: string) => document.getElementById(id)!;
export class InsetView {
  private key = "";
  private readonly toggle = get("inset-toggle");
  private readonly panel = get("inset-panel");
  private readonly undo = get("inset-undo");
  private readonly jump = get("inset-choices");
  constructor(choose: (id: Inset | "undo" | "close") => void) {
    this.toggle.onclick = () => {
      const open = this.panel.hidden;
      const first = this.available[0];
      if (!first) return;
      choose(open ? first : "close");
      if (open && !this.panel.hidden) {
        // Keep the button in reach. Never scroll a parent conversation or steal focus.
        const top = this.toggle.getBoundingClientRect().top;
        const room = innerHeight - (parseFloat(getComputedStyle(document.body).paddingBottom) || 0);
        const overflow = this.panel.getBoundingClientRect().bottom - room;
        if (overflow > 0 && top > 0) window.scrollBy(0, Math.min(top, overflow + 4));
      }
    };
    this.undo.onclick = () => {
      choose("undo");
      const active = this.jump.querySelector<HTMLButtonElement>('[aria-pressed="true"]');
      (active ?? this.toggle).focus({ preventScroll: true });
    };
    this.jump.onclick = event => {
      if (event.target instanceof HTMLButtonElement) {
        const { focusId } = event.target.dataset;
        const target = this.available.find(id => id === focusId);
        if (target) choose(target);
      }
    };
  }
  private available: readonly Inset[] = [];
  render({ part, sample, inset, prior }: Scene) {
    const key = [part, sample, inset, prior].join("/");
    if (key === this.key) return;
    this.key = key;
    const options = choices[part];
    const changed = this.available !== options;
    this.available = options;
    this.toggle.textContent = inset ? "收起" : "拆开看";
    this.toggle.setAttribute("aria-expanded", String(!!inset));
    this.panel.hidden = !inset;
    const cue = get("inset-cue");
    cue.hidden = !inset;
    cue.textContent = inset ? "补图 · " + labels[inset] : "";
    if (!inset) {
      this.jump.replaceChildren();
      return;
    }
    if (changed || !this.jump.childElementCount) {
      this.jump.replaceChildren(...options.map(id => {
        const button = document.createElement("button");
        button.type = "button";
        button.dataset.focusId = id;
        button.textContent = labels[id];
        return button;
      }));
    }
    this.jump.querySelectorAll("button").forEach(el => el.setAttribute("aria-pressed", String(el.dataset.focusId === inset)));
    this.undo.hidden = !prior;
    if (prior) this.undo.setAttribute("aria-label", "撤回到「" + labels[prior] + "」");
    drawInset(inset, sample);
  }
}

export function drawInset(inset: Inset, sample: Sample) {
  const card = insetFor(inset, sample);
  get("inset-title").textContent = card.title;
  get("inset-chain").replaceChildren(...card.nodes.map(([sign, label]) => {
    const li = document.createElement("li");
    li.innerHTML = `<svg viewBox="0 0 60 40" aria-hidden="true" fill="none" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">${glyph(sign, sample === "low")}</svg>`;
    li.append(label);
    return li;
  }));
  get("inset-note").textContent = card.note;
}
