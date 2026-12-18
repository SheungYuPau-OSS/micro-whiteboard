import { App, PostMessageTransport, type McpUiHostContext } from "@modelcontextprotocol/ext-apps";
import { BoardView } from "./view.ts";
import { modelContext, snapshot, type Board } from "../shared/board.ts";

type Bridge = {
  toolOutput?: unknown;
  widgetState?: { privateContent?: unknown } | null;
  setWidgetState?: (state: Record<string, unknown>) => void;
};
declare global { interface Window { openai?: Bridge } }

const app = new App({ name: "ssd-whiteboard", version: __VERSION__ },
  { availableDisplayModes: ["inline", "fullscreen"] },
  { autoResize: true, strict: true, allowUnsafeEval: false });
let ready = false;
let closed = false;
let updateNumber = 0;
const page = new BoardView(publish);
page.setConnection("waiting");

function style(info?: Partial<McpUiHostContext>) {
  if (!info) return;
  const root = document.documentElement;
  if (info.theme === "dark" || info.theme === "light") root.dataset.theme = info.theme;
  for (const side of ["top", "right", "bottom", "left"] as const) {
    const px = info.safeAreaInsets?.[side];
    if (typeof px === "number" && Number.isFinite(px)) {
      root.style.setProperty("--safe-" + side, Math.min(320, Math.max(0, px)) + "px");
    }
  }
}

function saveLegacy(board: Board) {
  // Optional ChatGPT extension. Never include free text from the conversation.
  try {
    window.openai?.setWidgetState?.({ modelContent: modelContext(board), privateContent: snapshot(board), imageIds: [] });
  } catch { /* Local controls remain usable in a read-only or older host. */ }
}

function publish(board: Board) {
  if (closed) return;
  const id = ++updateNumber;
  const caps = ready ? app.getHostCapabilities() : undefined;
  if (caps?.viewState && !caps.viewState.readOnly) {
    void app.setViewState(snapshot(board), { timeout: 2000 }).catch(() => {
      if (!closed && updateNumber === id) saveLegacy(board);
    });
  } else if (!caps?.viewState) saveLegacy(board);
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

app.ontoolresult = result => {
  if (!closed && !result.isError) page.accept(result.structuredContent);
};
app.onhostcontextchanged = style;
app.onteardown = async () => {
  page.stop();
  closed = true;
  return {};
};

async function start() {
  if (window.parent !== window) {
    try {
      await app.connect(new PostMessageTransport(window.parent, window.parent), { timeout: 2600 });
      ready = true;
      const context = app.getHostContext();
      style(context);
      page.restoreSaved(context?.viewState);
    } catch { page.setConnection("manual"); }
  }
  if (closed) return;
  // An existing saved view takes precedence over an initial "open" replay.
  page.restoreSaved(window.openai?.widgetState?.privateContent);
  if (window.openai?.toolOutput) page.accept(window.openai.toolOutput);
  if (!ready) page.start();
  else window.setTimeout(() => { if (!closed) page.start(); }, 1600);
}
void start();
