import { App, PostMessageTransport, type McpUiHostContext } from "@modelcontextprotocol/ext-apps";
import { BoardView } from "./view.ts";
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
let early: Packet | null = null;
let cancelled = false;
const page = new BoardView(publish);
page.setConnection("waiting");
loading.hidden = false;
// A missing or delayed result isn't an instruction to replace the previous cursor.
let fallback: number | undefined;
startHere.onclick = () => {
  if (closed || page.state) return;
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
  if (!page.state || globals?.toolOutput) page.accept(window.openai?.toolOutput);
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
  window.clearTimeout(fallback);
  loading.hidden = true;
  if (closed || !initialized) return;
  const id = ++updateNumber;
  const caps = ready ? app.getHostCapabilities() : undefined;
  void saveState(board, id);
  if (!caps?.updateModelContext?.structuredContent) {
    page.setConnection("manual");
    return;
  }
  // Explicit user action is required to send anything in the native composer.
  // No ui/message call, no clipboard read, no microphone, no implicit follow-up.
  void app.updateModelContext({ structuredContent: modelContext(board) }, { timeout: 2200 })
    .then(() => { if (!closed && id === updateNumber) page.setConnection("context"); })
    .catch(() => { if (!closed && id === updateNumber) page.setConnection("manual"); });
}

app.addEventListener("toolinput", () => { cancelled = false; });
app.addEventListener("toolcancelled", () => {
  if (closed) return;
  cancelled = true;
  early = null;
  if (!page.state) {
    loading.querySelector("p")!.textContent = "本次调用已取消。可回到原白板继续。";
    startHere.hidden = false;
  }
});
app.ontoolresult = result => {
  if (closed || cancelled || result.isError) return;
  const packet = parsePacket(result.structuredContent);
  if (!packet) return;
  if (initialized) page.accept(packet);
  else if (!early || packet.action !== "open") early = packet;
};
app.onhostcontextchanged = style;
app.onteardown = async () => {
  closed = true;
  window.clearTimeout(fallback);
  endRequest();
  window.removeEventListener("openai:set_globals", syncLegacy);
  const playing = page.state?.playing;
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
  if (!cancelled) {
    page.accept(early ?? window.openai?.toolOutput);
    if (window.parent === window || context?.toolInfo?.tool.name === "show_ssd_board") page.start();
  }
  early = null;
  initialized = true;
  if (!ready) window.addEventListener("openai:set_globals", syncLegacy);
  if (page.state) publish(page.state);
  else fallback = window.setTimeout(() => { if (!closed && !page.state) startHere.hidden = false; }, ready ? 900 : 0);
}
void start();
