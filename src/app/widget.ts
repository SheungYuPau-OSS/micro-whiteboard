import { App, PostMessageTransport, type McpUiHostContext } from "@modelcontextprotocol/ext-apps";
import { BoardView } from "./view.ts";
import { leadWithDiagram, showExample, stopReply, syncReply } from "./reply.ts";
import { isInset, parseSupplement, type Supplement } from "../shared/supplement.ts";
import { modelContext, parsePacket, snapshot, type Board, type Packet } from "../shared/board.ts";

type Bridge = {
  toolOutput?: unknown;
  widgetState?: { privateContent?: unknown } | null;
  setWidgetState?: (state: Record<string, unknown>) => void;
  displayMode?: string;
  requestDisplayMode?: (params: { mode: "inline" }) => Promise<{ mode?: string } | void>;
};
declare global { interface Window { openai?: Bridge } }

const app = new App({ name: "ssd-whiteboard", version: __VERSION__ },
  { availableDisplayModes: ["inline", "fullscreen"] },
  { autoResize: true, strict: true, allowUnsafeEval: false });
const root = document.documentElement;
const requestInline = document.querySelector<HTMLButtonElement>("#request-inline")!;
const displayStatus = document.getElementById("display-status")!;
const loading = document.getElementById("loading")!;
const startHere = document.querySelector<HTMLButtonElement>("#start-here")!;
let ready = false;
let initialized = false;
let closed = false;
let updateNumber = 0;
let displayRequest = 0;
let mode: McpUiHostContext["displayMode"];
let modes: McpUiHostContext["availableDisplayModes"];
let early: Packet | Supplement | null = null;
let standalone = false;
let cancelled = false;
const page = new BoardView(publish);
page.setConnection("waiting");
loading.hidden = false;
// A missing or delayed result isn't an instruction to replace the previous cursor.
let fallback: number | undefined;
startHere.onclick = () => {
  if (closed || page.state || standalone) return;
  cancelled = true; // A belated result must not override a deliberate fresh start.
  page.start();
};

let modeTimer: number | undefined;
function endRequest() {
  displayRequest++;
  window.clearTimeout(modeTimer);
  requestInline.disabled = false;
}

function updateMode() {
  const fullscreen = (mode ?? window.openai?.displayMode) === "fullscreen";
  root.dataset.fullscreen = String(fullscreen);
  // Respect the MCP host's list, including an explicitly empty one. Use the
  // ChatGPT bridge only for legacy views without an MCP connection.
  const supported = ready ? modes?.includes("inline") : typeof window.openai?.requestDisplayMode === "function";
  requestInline.hidden = !fullscreen || !supported;
  if (requestInline.hidden) {
    endRequest();
    displayStatus.hidden = true;
  }
}

function style(info?: Partial<McpUiHostContext>) {
  if (closed) return;
  if (info?.theme === "dark" || info?.theme === "light") root.dataset.theme = info.theme;
  if (info?.displayMode) mode = info.displayMode;
  if (info?.availableDisplayModes) modes = info.availableDisplayModes;
  updateMode();
  for (const side of ["top", "right", "bottom", "left"] as const) {
    const px = info?.safeAreaInsets?.[side];
    if (typeof px === "number" && Number.isFinite(px)) {
      root.style.setProperty("--safe-" + side, Math.min(320, Math.max(0, px)) + "px");
    }
  }
}

// Only on a tap. A host can keep fullscreen, decline, or change modes independently.
requestInline.onclick = async () => {
  if (closed || requestInline.hidden || requestInline.disabled) return;
  const id = ++displayRequest;
  requestInline.disabled = true;
  displayStatus.hidden = true;
  function finish(inline: boolean) {
    if (closed || id !== displayRequest) return;
    endRequest();
    if (inline) {
      mode = "inline";
      updateMode();
    } else {
      displayStatus.textContent = "宿主未确认内嵌。可在手机浏览器打开 ChatGPT 查看完整对话。";
      displayStatus.hidden = false;
    }
  }
  try {
    if (ready) {
      const result = await app.requestDisplayMode({ mode: "inline" }, { timeout: 2200 });
      finish(result.mode === "inline");
    } else {
      modeTimer = window.setTimeout(() => finish(false), 2300);
      const result = await window.openai?.requestDisplayMode?.({ mode: "inline" });
      finish(result?.mode === "inline" || window.openai?.displayMode === "inline");
    }
  } catch { finish(false); }
};

function syncLegacy(event: Event) {
  if (closed || ready || !initialized) return;
  const actual = window.openai?.displayMode;
  if (actual === "fullscreen" || actual === "inline") mode = actual;
  updateMode();
  const globals = (event as CustomEvent<{ globals?: Bridge }>).detail?.globals;
  if (!page.state || globals?.toolOutput) accept(window.openai?.toolOutput);
}

function saveLegacy(board: Board) {
  // Optional ChatGPT extension. Never include free text from the conversation.
  try {
    window.openai?.setWidgetState?.({ modelContent: modelContext(board), privateContent: snapshot(board), imageIds: [] });
  } catch { /* Local controls remain usable in a read-only or older host. */ }
}

async function saveState(board: Board, id: number, timeout = 2000) {
  const feature = ready ? app.getHostCapabilities()?.viewState : undefined;
  if (!feature) return saveLegacy(board);
  if (feature.readOnly) return;
  const state = snapshot(board);
  if (feature.maxBytes !== undefined && new TextEncoder().encode(JSON.stringify(state)).length > feature.maxBytes) return;
  try {
    await app.setViewState(state, { timeout });
  } catch {
    // A rejected old save must never replace a later selection on a legacy bridge.
    if (!closed && updateNumber === id) saveLegacy(board);
  }
}

function publish(board: Board) {
  syncReply(board.scene);
  window.clearTimeout(fallback);
  loading.hidden = true;
  if (closed || !initialized) return;
  const id = ++updateNumber;
  const caps = ready ? app.getHostCapabilities() : undefined;
  void saveState(board, id);
  const formats = caps?.updateModelContext;
  if (!formats?.structuredContent && !formats?.text) {
    page.setConnection("manual");
    return;
  }
  // Only publish on meaningful changes. Context may be consumed or removed by
  // the host. Never reattach it on a timer or send a message on the user's behalf.
  const info = modelContext(board);
  const data = formats.structuredContent ? { structuredContent: info } : {
    content: [{ type: "text" as const, text: JSON.stringify(info),
      annotations: { audience: ["assistant" as const] } }],
  };
  void app.updateModelContext(data, { timeout: 2200 })
    .then(() => { if (!closed && id === updateNumber) page.setConnection("context"); })
    .catch(() => { if (!closed && id === updateNumber) page.setConnection("manual"); });
}

function accept(input: unknown) {
  if (closed || cancelled || standalone) return;
  const example = parseSupplement(input, __VERSION__);
  if (example) {
    if (page.state) return; // No cursor to validate against a live or restored board.
    window.clearTimeout(fallback);
    loading.hidden = true;
    standalone = true;
    showExample(example);
    return;
  }
  const packet = parsePacket(input);
  if (!packet) return;
  const fresh = page.state === null;
  page.accept(packet);
  const scene = page.state?.scene;
  if (fresh && scene?.inset && packet.action === "explain" && isInset(packet.topic)) leadWithDiagram(scene);
}

app.addEventListener("toolinput", () => { cancelled = false; });
app.addEventListener("toolcancelled", () => {
  if (closed) return;
  cancelled = true;
  early = null;
  if (!page.state && !standalone) {
    loading.querySelector("p")!.textContent = "本次调用已取消。可回到原白板继续。";
    startHere.hidden = app.getHostContext()?.toolInfo?.tool.name === "explain_ssd_part";
  }
});
app.ontoolresult = result => {
  if (closed || cancelled) return;
  if (result.isError) {
    if (!page.state && !standalone && app.getHostContext()?.toolInfo?.tool.name === "explain_ssd_part") {
      loading.querySelector("p")!.textContent = "这次补图未完成，原白板进度不变。可在聊天里说明要画的过程。";
    }
    return;
  }
  const packet = parseSupplement(result.structuredContent, __VERSION__) ?? parsePacket(result.structuredContent);
  if (!packet) return;
  if (initialized) accept(packet);
  else if (!early || packet.action !== "open") early = packet;
};
app.onhostcontextchanged = style;
app.onteardown = async () => {
  closed = true;
  window.clearTimeout(fallback);
  endRequest();
  window.removeEventListener("openai:set_globals", syncLegacy);
  const playing = page.state?.playing;
  stopReply();
  page.stop();
  // A last bounded save if the host closes a moving view without pagehide.
  if (playing && page.state) await saveState(page.state, ++updateNumber, 500);
  return {};
};

async function start() {
  if (window.parent !== window) {
    try {
      await app.connect(new PostMessageTransport(window.parent, window.parent), { timeout: 2600 });
      ready = true;
    } catch { if (!closed) page.setConnection("manual"); }
  }
  if (closed) return;
  const context = ready ? app.getHostContext() : undefined;
  style(context);
  // Restore before replay and send just the final, validated scene to the host.
  page.restoreSaved(context?.viewState);
  page.restoreSaved(window.openai?.widgetState?.privateContent);
  // Restored view state belongs to this call. Respect any later local choice
  // (including closing the diagram) before a replay of the original result.
  if (context?.toolInfo?.tool.name === "explain_ssd_part" && page.state?.scene.inset) {
    leadWithDiagram(page.state.scene);
  }
  if (!cancelled) {
    accept(early ?? window.openai?.toolOutput);
    if (!standalone && (window.parent === window || context?.toolInfo?.tool.name === "show_ssd_board")) page.start();
  }
  early = null;
  initialized = true;
  if (!ready) window.addEventListener("openai:set_globals", syncLegacy);
  if (page.state) publish(page.state);
  else if (!standalone && context?.toolInfo?.tool.name !== "explain_ssd_part") {
    fallback = window.setTimeout(() => { if (!closed && !page.state && !standalone) startHere.hidden = false; }, ready ? 900 : 0);
  }
}
void start();
