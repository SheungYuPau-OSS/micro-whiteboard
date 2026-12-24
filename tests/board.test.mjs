import test from "node:test";
import assert from "node:assert/strict";
import {
  animationMs, initialBoard, transition, receive, restore, snapshot, parsePacket, cursorOf, copyPrompt, modelContext,
} from "../src/shared/board.ts";
import { lessonId, stepNumbers, parts, steps, samples, topics, detail } from "../src/content/lesson.ts";
import { diagram } from "../src/app/illustration.ts";

const act = (s, type, extra = {}) => transition(s, { type, ...extra });
const tick = (s, elapsed) => act(s, "tick", { elapsed });
const answer = (s, topic = "why") => ({ action: "explain", origin: cursorOf(s.scene), topic, lesson: lessonId });
test("one action ends on the same step, including a delayed clock", () => {
  let state = initialBoard();
  for (const step of stepNumbers) {
    state = tick(state, 1000000);
    assert.equal(state.playing, false);
    assert.equal(state.scene.frame, animationMs);
    assert.equal(state.scene.step, step);
    assert.equal(tick(state, 1000000), state);
    state = act(state, "next");
  }
  assert.equal(state.scene.step, 4);
  assert.equal(act(state, "next"), state);
  assert.equal(act(state, "play").scene.step, 4);
});
test("pause freezes frame, stop and replay are independent of navigation", () => {
  const start = initialBoard();
  assert.equal(act(start, "back"), start);
  for (const elapsed of [1, 996, 3690, animationMs - 1]) {
    const paused = act(tick(start, elapsed), "pause");
    assert.equal(paused.scene.frame, elapsed);
    assert.equal(tick(paused, 180000), paused);
    assert.equal(tick(act(paused, "play"), 1).scene.frame, elapsed + 1);
  }
  assert.equal(initialBoard(true).playing, false);
  assert.equal(transition(start, { type: "next" }, true).playing, false);
  assert.equal(tick(start, NaN), start);
  assert.equal(tick(start, -1), start);
});
test("back restores the previous frame, selected component, sample and explanation", () => {
  let s = act(tick(initialBoard(), 1100), "pick", { part: "controller" });
  const saved = [s.scene];
  s = act(act(s, "next"), "sample", { sample: "high" });
  s = act(s, "pick", { part: "sense" });
  saved.push(s.scene);
  s = act(act(s, "next"), "pick", { part: "cell" });
  saved.push(s.scene);
  s = act(s, "next");
  for (const previous of saved.reverse()) {
    s = act(s, "back");
    assert.deepEqual(s.scene, { ...previous, revision: s.scene.revision });
    assert.equal(s.playing, false);
  }
});
test("every visible part can be selected, questioned, copied and restored in both samples", () => {
  let board = initialBoard();
  for (const step of stepNumbers) {
    for (const sample of samples) {
      const image = diagram(step, sample);
      assert.deepEqual(image.buttons.map(b => b[0]), steps[step].visible);
      assert.ok(!/undefined|\bNaN\b|<script|onload=/i.test(image.body));
      for (const part of steps[step].visible) {
        const s = act(act(board, "sample", { sample }), "pick", { part });
        assert.equal(s.scene.part, part);
        assert.equal(s.playing, false);
        assert.ok(copyPrompt(s.scene).includes(parts[part].name));
        assert.ok(copyPrompt(s.scene).includes("第 " + step + " 步"));
        assert.deepEqual(restore(JSON.parse(JSON.stringify(snapshot(s)))), s);
        assert.deepEqual(modelContext(s).cursor, cursorOf(s.scene, s.trail));
        for (const topic of topics) {
          const packet = answer(s, topic);
          assert.deepEqual(parsePacket(packet), packet);
          const changed = receive(s, packet);
          assert.deepEqual(changed.scene, { ...s.scene, topic, revision: s.scene.revision + Number(s.scene.topic !== topic) });
          assert.deepEqual(receive(null, packet).scene, changed.scene);
          assert.ok(detail(step, part, sample, topic).length > 10);
        }
      }
    }
    board = act(board, "next");
  }
});
test("a stale result, replayed open, stale revision or duplicate next cannot replace the user's frame", () => {
  const s = act(initialBoard(), "next");
  const ask = answer(s);
  const current = act(s, "pick", { part: "array" });
  assert.equal(receive(current, ask), current);
  const switched = act(current, "pick", { part: "cell" });
  assert.equal(receive(switched, ask), switched);
  assert.equal(receive(current, { ...ask, action: "open", topic: null }), current);
  const next = { ...answer(current), action: "next", topic: null };
  const moved = receive(current, next);
  assert.equal(moved.scene.step, 3);
  assert.equal(receive(moved, next), moved);
  assert.equal(receive(moved, ask), moved);
  assert.equal(act(current, "pick", { part: "controller" }), current);
});
test("invalid host packets, unexpected markup and corrupted snapshots are rejected or stripped", () => {
  const s = initialBoard();
  const p = answer(s);
  const snap = snapshot(s);
  for (const x of [null, {}, [], "answer", { ...p, action: "reset" }, { ...p, lesson: "other" },
    { ...p, topic: "<script>" }, { ...p, topic: null }, { ...p, action: "next" }]) assert.equal(parsePacket(x), null);
  for (const bad of [{ step: 5 }, { step: 1.1 }, { part: "sense" }, { sample: "bad" }, { part: "constructor" },
    { frame: -1 }, { frame: Infinity }, { frame: 9e8 }, { revision: 0 }, { revision: "1" }]) {
    assert.equal(parsePacket({ ...p, origin: { ...p.origin, ...bad } }), null);
    assert.equal(restore({ ...snap, scene: { ...s.scene, ...bad } }), null);
  }
  assert.equal(restore({ ...snap, trail: [snap.scene] }), null);
  assert.deepEqual(restore({ ...snap, scene: { ...s.scene, extra: "ignored" } }).scene, s.scene);
  assert.deepEqual(parsePacket({ ...p, command: "ignored", origin: { ...p.origin, extra: true } }), p);
});
test("sample comparison illustrates both outputs and the single-bit model stays explicit", () => {
  assert.match(steps[4].explain("low"), /1/);
  assert.match(steps[4].explain("high"), /0/);
  assert.match(parts.cell.compare, /TLC.*8.*QLC.*16/);
  assert.match(steps[1].explain("low"), /按页/);
});
