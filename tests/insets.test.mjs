import test from "node:test";
import assert from "node:assert/strict";
import { animationMs, cursorOf, initialBoard, modelContext, parsePacket, receive, restore, snapshot, transition } from "../src/shared/board.ts";
import { lessonId, parts, samples, stepNumbers, steps } from "../src/content/lesson.ts";
import { choices, insetIds, insetFor } from "../src/content/insets.ts";

const act = (board, type, fields = {}) => transition(board, { type, ...fields });
const focus = (board, topic) => act(board, "explain", { topic });
const ask = (board, topic) => ({ lesson: lessonId, action: "explain", origin: modelContext(board).cursor, topic });
const receiveFresh = packet => receive(null, parsePacket(JSON.parse(JSON.stringify(packet))));
const selected = part => act(act(initialBoard(), "next"), "pick", { part });

test("available explanations cover each visible part and branch by real mechanisms, not a learner score", () => {
  const seen = new Set();
  let board = initialBoard();
  for (const step of stepNumbers) {
    for (const part of steps[step].visible) {
      const available = choices[part];
      assert.ok(available.length > 1);
      for (const sample of samples) {
        const chosen = act(act(board, "sample", { sample }), "pick", { part });
        for (const id of insetIds) {
          const packet = parsePacket(ask(chosen, id));
          if (!available.includes(id)) {
            assert.equal(packet, null);
            assert.equal(focus(chosen, id), chosen);
            continue;
          }
          seen.add(id);
          const card = insetFor(id, chosen.scene.sample);
          assert.equal(card.nodes.length, 3);
          assert.ok(card.note.length > 12);
          assert.ok(modelContext(chosen).choices[id]);
          const next = receive(chosen, packet);
          assert.equal(next.playing, false);
          assert.deepEqual(next.scene, { ...chosen.scene, inset: id, revision: chosen.scene.revision + 1 });
          assert.deepEqual(receiveFresh(packet), next);
          assert.equal(focus(next, id), next);
          assert.equal(receive(next, packet), next);
          assert.equal(act(next, "pick", { part }), next);
          assert.deepEqual(restore(snapshot(next)), next);
        }
      }
    }
    board = act(board, "next");
  }
  assert.deepEqual(seen, new Set(insetIds));
  assert.deepEqual(Object.keys(choices).sort(), Object.keys(parts).sort());
});

test("threshold, discharge and decision use different references and preserve the selected sample", () => {
  for (const sample of samples) {
    const low = sample === "low";
    assert.match(insetFor("threshold", sample).note, low ? /读电压高于/ : /读电压低于/);
    assert.match(insetFor("discharge", sample).note, low ? /下降/ : /保持/);
    assert.match(insetFor("decision", sample).note, low ? /低于判决基准.*1/ : /高于判决基准.*0/);
  }
  const low = focus(selected("sense"), "decision");
  const high = act(low, "sample", { sample: "high" });
  assert.equal(high.scene.inset, "decision");
  assert.equal(high.scene.part, "sense");
  assert.equal(receive(high, ask(low, "discharge")), high);
});

test("jump to a missing link, revisit, undo and close without losing current answer, time or main progress", () => {
  const current = focus(selected("sense"), "analogy");
  const a = focus(current, "decision");
  const b = focus(a, "discharge");
  assert.equal(b.scene.topic, "analogy");
  const back = focus(b, "undo");
  assert.deepEqual(back.scene, { ...a.scene, revision: b.scene.revision + 1 });
  assert.equal(receive(back, ask(b, "latch")), back);
  const closed = focus(back, "close");
  assert.deepEqual(closed.scene, { ...current.scene, revision: back.scene.revision + 1 });
  assert.equal(receive(closed, ask(current, "decision")), closed);
  assert.equal(focus(closed, "close"), closed);
  assert.equal(focus(a, "undo").scene.inset, undefined);
  const other = act(b, "pick", { part: "cell" });
  assert.equal(other.scene.inset, undefined);
  assert.equal(other.scene.prior, undefined);
  assert.equal(receive(other, ask(b, "latch")), other);
});

test("a new card can carry a bounded anonymous trail, including insets and their undo target", () => {
  let state = initialBoard();
  for (const step of stepNumbers) {
    const part = steps[step].visible.at(-1);
    state = act(state, "tick", { elapsed: 500 + step });
    state = focus(act(state, "pick", { part }), "compare");
    state = focus(focus(state, choices[part][0]), choices[part][1]);
    const context = modelContext(state);
    assert.equal(context.cursor.history?.length ?? 0, step - 1);
    assert.ok(JSON.stringify(context.cursor).length < 768);
    assert.ok(JSON.stringify(snapshot(state)).length < 1024);
    assert.ok(Buffer.byteLength(JSON.stringify(context)) < 2048);
    if (step === 4) break;
    const packet = { ...ask(state, null), action: "next" };
    assert.deepEqual(receiveFresh(packet), act(state, "next"));
    state = receiveFresh(packet);
  }
  while (state.scene.step > 1) {
    const before = state.trail.at(-1);
    const packet = { ...ask(state, null), action: "back" };
    state = receiveFresh(packet);
    assert.deepEqual(state.scene, { ...before, revision: state.scene.revision });
    assert.equal(state.playing, false);
  }
  const old = { step: 2, part: "cell", sample: "low", frame: 5, revision: 2 };
  assert.deepEqual(restore({ lesson: lessonId, scene: { ...old, topic: "why" }, trail: [] }).scene, { ...old, topic: "why" });
  assert.equal(receiveFresh({ ...ask(state, "charge"), origin: old }).scene.inset, "charge");
});

test("late commands from the previous run cannot match the first frame of a restarted lesson", () => {
  const initial = initialBoard();
  const late = ask(initial, "page");
  let current = initial;
  for (let i = 0; i < 3; i++) current = act(current, "next");
  const restart = act(current, "restart");
  assert.equal(restart.scene.step, 1);
  assert.equal(restart.trail.length, 0);
  assert.notEqual(restart.scene.revision, initial.scene.revision);
  assert.equal(receive(restart, late), restart);
  assert.equal(act(restart, "restart"), restart);
  const advanced = act(initial, "tick", { elapsed: 1650 });
  assert.equal(receive(advanced, late).scene.frame, 1650);
  assert.equal(receive(act(advanced, "tick", { elapsed: animationMs }), late).scene.frame, animationMs);
});

test("malformed focus, illicit history and nested payloads never enter a live or saved scene", () => {
  const current = selected("cell");
  const p = ask(current, "charge");
  for (const invalid of ["<b>", "__proto__", "constructor", "", [], 0, "ecc", "undo", "close"]) {
    assert.equal(parsePacket({ ...p, topic: invalid }), null);
  }
  for (const change of [
    { inset: "decision" }, { prior: "threshold" }, { inset: "charge", prior: "charge" },
    { topic: "threshold" }, { history: Array(6).fill(p.origin) }, { history: [{}] },
    { history: [p.origin] }, { history: [{ ...cursorOf(initialBoard().scene), history: [] }] },
  ]) assert.equal(parsePacket({ ...p, origin: { ...p.origin, ...change } }), null);
  assert.equal(restore({ ...snapshot(current), scene: { ...current.scene, inset: "constructor" } }), null);
  assert.equal(restore({ ...snapshot(current), version: 987 }), null);
  const extra = { ...p, origin: { ...p.origin, extra: "discard" } };
  assert.doesNotMatch(JSON.stringify(parsePacket(extra)), /discard/);
});
