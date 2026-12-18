import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { scan } from "./privacy.mjs";
import { checkLicenses } from "./check-licenses.mjs";
const read = file => readFileSync(file, "utf8");
const pkg = JSON.parse(read("package.json"));
assert.equal(process.versions.node, pkg.engines.node);
assert.equal(read(".nvmrc").trim(), pkg.engines.node);
assert.equal(execFileSync("npm", ["--version"], { encoding: "utf8" }).trim(), pkg.engines.npm);
const lock = JSON.parse(read("package-lock.json"));
assert.equal(lock.version, pkg.version);
for (const [name, spec] of Object.entries({ ...pkg.dependencies, ...pkg.devDependencies })) {
  assert.equal(lock.packages["node_modules/" + name].version, spec, "Unpinned dependency: " + name);
}
for (const [name, record] of Object.entries(lock.packages)) {
  if (!name) continue;
  assert.ok(record.resolved.startsWith("https://registry.npmjs.org/") && record.integrity.startsWith("sha512-"), name);
}
scan();
const workflow = read(".github/workflows/ci.yml");
assert.match(workflow, /permissions:\n  contents: read\n/);
assert.ok(!/secrets\.|pull_request_target|: write\b|(?:deploy|publish|upload-artifact)@/i.test(workflow));
for (const line of workflow.split("\n").filter(x => x.trim().startsWith("uses:"))) assert.match(line, /@[a-f0-9]{40} /);
function inventory() {
  const files = readdirSync("dist", { recursive: true }).filter(file => statSync("dist/" + file).isFile()).sort();
  assert.deepEqual(files, [
    "SHA256SUMS", "http.mjs", "index.html", "server/index.js", "ssd-whiteboard/THIRD_PARTY_NOTICES.txt",
    "ssd-whiteboard/mcp.json", "ssd-whiteboard/plugin.json", "ssd-whiteboard/server.cjs", "widget.html",
  ]);
  const hashes = files.slice(1).map(file => createHash("sha256").update(readFileSync("dist/" + file)).digest("hex") + "  " + file);
  assert.equal(read("dist/SHA256SUMS"), hashes.join("\n") + "\n");
  return hashes;
}
const first = inventory();
execFileSync(process.execPath, ["scripts/build.mjs"], { stdio: "inherit" });
assert.deepEqual(inventory(), first, "A second build changed the bytes.");
checkLicenses();
console.log("The two builds match for all", first.length, "outputs.");
