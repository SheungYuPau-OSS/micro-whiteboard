import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const read = path => readFileSync(path, "utf8");
const reviewed = new Set(["MIT", "Apache-2.0", "MPL-2.0", "ISC"]);
// Recheck the notice inventory whenever the set of bundled dependencies changes.
const bundled = [
  "@hono/node-server", "@modelcontextprotocol/client", "@modelcontextprotocol/core",
  "@modelcontextprotocol/ext-apps", "@modelcontextprotocol/node", "@modelcontextprotocol/server",
  "@opentelemetry/api", "eventsource", "eventsource-parser", "hono", "jose", "pkce-challenge", "zod",
];
export function checkLicenses() {
  const pkg = JSON.parse(read("package.json"));
  const lock = JSON.parse(read("package-lock.json")).packages;
  assert.equal(lock[""].license, pkg.license);
  assert.equal(pkg.license, "SEE LICENSE IN LICENSE");
  const original = read("LICENSE");
  assert.ok(original.startsWith("MITNC-1.0 (No Claude) + SheungYuPau rider R1\nSPDX-License-Identifier: LicenseRef-SheungYuPau-MITNC-1.0-R1\n"));
  assert.ok(original.includes("\nCopyright (c) 2026 SheungYuPau\n"));
  assert.ok(original.includes(read("docs/ai-usage.json")), "Missing machine-readable notice");
  for (const file of ["index.html", "widget.html", "http.mjs", "server/index.js", "ssd-whiteboard/server.cjs"]) {
    assert.ok(read("dist/" + file).includes(original), "Missing original license in " + file);
  }
  const counts = new Map();
  for (const [key, record] of Object.entries(lock)) {
    if (!key) continue;
    assert.ok(reviewed.has(record.license), "Review license metadata for " + key);
    counts.set(record.license, 1 + (counts.get(record.license) ?? 0));
  }
  const notices = read("dist/ssd-whiteboard/THIRD_PARTY_NOTICES.txt");
  const found = [...notices.matchAll(/^(\S+) (\S+) · package metadata: (.+)$/gm)];
  assert.deepEqual(found.map(m => m[1]), bundled, "Review the bundled dependency list");
  for (const [, name, version, label] of found) {
    const dir = "node_modules/" + name;
    assert.equal(lock[dir].version, version);
    assert.equal(lock[dir].license, label);
    const files = readdirSync(dir).filter(f => /^(?:licen[sc]e|copyright|notice)(?:\..*)?$/i.test(f));
    assert.ok(files.length > 0, "No license file for " + name);
    for (const file of files) {
      const content = read(dir + "/" + file).trim();
      assert.ok(content.length && notices.includes(content), "Missing license text for " + name);
    }
  }
  for (const file of ["dist/server/index.js", "dist/http.mjs"]) {
    assert.ok(read(file).includes(notices.replaceAll("*/", "* /")), "Missing notices in " + file);
  }
  assert.ok(read("dist/widget.html").includes('id="notices"'));
  console.log("Reviewed license metadata", Object.fromEntries(counts), "and notices for", found.length, "bundled packages.");
}
if (import.meta.main) checkLicenses();
