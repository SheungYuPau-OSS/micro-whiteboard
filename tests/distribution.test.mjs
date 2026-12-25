import { test } from "node:test";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { issues } from "../scripts/privacy.mjs";
import assert from "node:assert/strict";

test("first-party MITNC-1.0 plus R1 notice travels with the standalone files and stays separate from upstream terms", async () => {
  const license = await readFile("LICENSE", "utf8");
  assert.equal(createHash("sha256").update(license).digest("hex"),
    "d68d09b581d9126119825b3e2ceb0a966f8fa750ebae19799b20b282ca9ea570");
  for (const name of ["index.html", "widget.html", "http.mjs", "server/index.js", "ssd-whiteboard/server.cjs"]) {
    const output = await readFile("dist/" + name, "utf8");
    assert.ok(output.includes("Original code, lesson text and diagrams only.\n" + license), name);
  }
  assert.ok(!(await readFile("dist/ssd-whiteboard/THIRD_PARTY_NOTICES.txt", "utf8")).includes(license));
});

test("no hidden remote assets, valid CSP script hashes and no dynamic evaluation in first-party UI", async () => {
  for (const name of ["index", "widget"]) {
    const html = await readFile("dist/" + name + ".html", "utf8");
    const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
    assert.equal(scripts.length, 1);
    const sha = createHash("sha256").update(scripts[0][1]).digest("base64");
    assert.ok(html.includes("script-src 'sha256-" + sha + "'"));
    assert.ok(html.includes("connect-src 'none'"));
    assert.doesNotMatch(html, /<(?:script|img|source|audio|video|frame|iframe)[^>]*\ssrc\s*=/i);
    assert.doesNotMatch(html, /unsafe-eval/i);
    if (name === "index") {
      assert.ok(Buffer.byteLength(html) < 80000, "Keep the portable lesson small.");
      assert.doesNotMatch(html, /window\.openai|navigator\.mediaDevices|\.postMessage\(|fetch\(/);
    }
  }
});
test("secret and active-code checks flag synthetic markers without exposing strings", () => {
  assert.ok(issues(".env", "").length);
  assert.ok(issues("test.ts", "gh" + "p_" + "x".repeat(33)).length);
  assert.ok(issues("test.ts", "sk" + "-" + "x".repeat(33)).length);
  assert.ok(issues("test.ts", ["sample", "example.invalid"].join("@")).length);
  assert.ok(issues("src/app/lesson.ts", "navigator.mediaDevices." + "getUserMedia()").length);
  assert.ok(issues("src/app/lesson.ts", "ev" + "al(input)").length);
  assert.deepEqual(issues("src/app/lesson.ts", "const lesson = 'x';"), []);
});

test("public source excludes hosted instances, conversation links and hosting config", () => {
  for (const marker of [
    "https://" + "sample." + "chatgpt" + ".site",
    "sand" + "box:" + "/demo.html",
    "file:" + "///example/lesson.html",
    "https://chatgpt.com" + "/c/" + "example",
    "/work" + "space/" + "example",
    "https://example.invalid/download?" + "sig=" + "a".repeat(16),
  ]) assert.ok(issues("README.md", marker).length > 0);
  assert.ok(issues(".openai/hosting.json", "{}").length > 0);
  assert.deepEqual(issues("README.md", "http://127.0.0.1:8787/"), []);
});
