import test from "node:test";
import assert from "node:assert/strict";
import { choices, insetIds } from "../src/content/insets.ts";
import { lessonId, stepNumbers, steps, partIds } from "../src/content/lesson.ts";
import { initialBoard, modelContext, parsePacket, receive, restore, transition } from "../src/shared/board.ts";
import { isInset, parseSupplement, validReference } from "../src/shared/supplement.ts";

const version = "1.0.0";
const minimal = { lesson: lessonId, topic: "discharge", version, action: "illustrate" };
const selected = transition(transition(initialBoard(true), { type: "next" }), { type: "pick", part: "sense" });

test("every authored mechanism can be requested without inventing a board cursor", () => {
  for (const topic of insetIds) {
    assert.ok(isInset(topic));
    const reply = { ...minimal, topic };
    assert.deepEqual(parseSupplement(reply, version), reply);
    assert.equal(restore(reply), null);
    assert.equal(parsePacket(reply), null);
    for (const part of partIds) {
      assert.equal(validReference({ part }, topic), choices[part].includes(topic));
      for (const step of stepNumbers) {
        const valid = steps[step].visible.includes(part) && choices[part].includes(topic);
        const scoped = { ...reply, reference: { step, part } };
        assert.deepEqual(parseSupplement(scoped, version), valid ? scoped : null);
      }
    }
  }
});

test("reference is optional, finite, descriptive only and never a substitute for a cursor", () => {
  for (const reference of [{ step: 2 }, { part: "sense" }, { sample: "high" }, { part: "sense", step: 4, sample: "low" }]) {
    const reply = { ...minimal, reference };
    assert.deepEqual(parseSupplement(reply, version), reply);
    assert.equal(parsePacket({ ...reply, action: "next", topic: null }), null);
  }
  for (const reference of [null, {}, [], { step: 1 }, { part: "cell" }, { step: "2" }, { step: 2.4 },
    { step: 0 }, { step: 2, part: "bitline" }, { part: "chip", sample: "high" }, { sample: "medium" },
    { step: 2, question: "no free text" }, { frame: 88 }, { step: 2, revision: 1 }, { history: [] }]) {
    assert.equal(parseSupplement({ ...minimal, reference }, version), null);
  }
  for (const fields of [{ lesson: "other" }, { version: "earlier" }, { action: "explain" }, { topic: "undo" },
    { topic: "analogy" }, { topic: "<svg>" }, { origin: modelContext(selected).cursor }, { markup: "unexpected" }]) {
    assert.equal(parseSupplement({ ...minimal, ...fields }, version), null);
  }
});

test("context sent on selection supports two follow-ups and rejects out-of-order board updates", () => {
  const first = modelContext(selected);
  assert.equal(first.cursor.part, "sense");
  assert.match(first.instruction, /不调用工具.*后续轮.*缺 cursor/);
  const later = { ...minimal, action: "explain", origin: first.cursor };
  const fresh = receive(null, parsePacket(later));
  assert.deepEqual(fresh, receive(selected, parsePacket(later)));
  assert.equal(fresh.scene.inset, "discharge");
  const changed = transition(fresh, { type: "pick", part: "cell" });
  assert.equal(receive(changed, parsePacket(later)), changed);
  assert.deepEqual(modelContext(selected), first);
});
