import { BoardView } from "./view.ts";
import { snapshot } from "../shared/board.ts";
import { lessonId } from "../content/lesson.ts";

// Per-tab lesson cursor only. file:// and sandboxed browsers may disallow storage.
let saved: unknown;
try { saved = JSON.parse(sessionStorage.getItem(lessonId) ?? "null"); } catch { /* In-memory only. */ }
const page = new BoardView(board => {
  try { sessionStorage.setItem(lessonId, JSON.stringify(snapshot(board))); } catch { /* In-memory only. */ }
});
page.setConnection("local");
page.start(saved);
