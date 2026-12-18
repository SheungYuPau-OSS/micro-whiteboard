import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, lstatSync, readFileSync, readdirSync } from "node:fs";

// Conservative source checks. This supplements review and never prints the matched secret.
const patterns = new Map([
  ["key material", /-----BEGIN (?:OPENSSH |RSA |EC |DSA |ENCRYPTED )?PRIVATE KEY-----/],
  ["provider credential", /(?:gh[pousr]_[A-Za-z0-9]{25,}|github_pat_[\w]{30,}|sk-[\w-]{24,}|AKIA[0-9A-Z]{16}|xox[baprs]-[\w-]{22,})/],
  ["authorization", /(?:Bearer|Basic)\s+[\w.+\/-]{22,}|https?:\/\/[^/\s:@"']+:[^\s/]+@/i],
  ["assigned secret", /(?:pass(?:word|wd)|access_token|client_secret|api[_-]?key)\s*[:=]\s*["'][^"'\s]{8,}["']/i],
  ["host identifier", /\b(?:appgprj_|ccarenv_|chatcmpl-|asdk_app_sites_|libfile_|Sentinel_|splugrel_)[A-Za-z0-9_-]{12,}/],
  ["hosted instance", /\b(?:[\w-]+\.)+chatgpt\.site\b/i],
  ["internal file or conversation link", /(?:\b(?:sandbox|library):\/|\bfile:\/{1,3}[a-z0-9._%~-]|https?:\/\/(?:www\.)?chatgpt\.com\/(?:c|backend-api|library)\/|\/workspace\/[^\s/]+)/i],
  ["signed URL", /[?&](?:X-Amz-(?:Credential|Signature)|access_token|signed_token|X-Goog-Signature|sig)=[\w%.+-]{6,}/i],
  ["personal address", /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i],
  ["phone number", /(?:^|\D)1[3-9]\d{9}(?:\D|$)/],
  ["local profile path", /(?:\/Users\/|\/home\/|[A-Za-z]:\\Users\\)[\w.-]+/],
]);
const riskyCode = /(?:\beval\s*\(|new\s+Function\s*\(|\.sendBeacon\b|\.getUserMedia\b|\.clipboard\.read|document\.cookie|\blocalStorage\b|\bXMLHttpRequest\b|new\s+WebSocket\b|\bimport\s*\(|\bchild_process\b)/;
export function issues(file, data) {
  const hits = [];
  if (/(?:^|\/)(?:\.env(?:\..*)?|\.npmrc|\.openai|\.ssh|\.aws|id_(?:rsa|ed25519)|credentials(?:\.json)?|[^/]+\.(?:pem|key|p12|har|pcap|log))(?:\/|$)/i.test(file)) hits.push("sensitive path");
  for (const [label, regex] of patterns) if (regex.test(data)) hits.push(label);
  if (file.startsWith("src/") && riskyCode.test(data)) hits.push("unsafe execution or data collection");
  if (file.startsWith("src/app/") && /\bfetch\s*\(|\.sendMessage\s*\(/.test(data)) hits.push("unexpected outbound action");
  return hits;
}

// A ZIP may be unpacked inside someone else's checkout. Never query that parent
// repository. Skip only our generated output directories and reject symlinks.
const generated = new Set(["node_modules", "dist", "artifacts", "test-results", "playwright-report", ".cache"]);
function sourceFiles(dir = ".") {
  return readdirSync(dir, { withFileTypes: true }).flatMap(item => {
    const name = dir === "." ? item.name : dir + "/" + item.name;
    if (!item.isDirectory()) return [name];
    return generated.has(name) ? [] : sourceFiles(name);
  });
}
export function scan() {
  const list = existsSync(".git")
    ? execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], { encoding: "utf8" }).split("\0").filter(Boolean)
    : sourceFiles();
  assert.ok(list.includes("src/content/lesson.ts") && list.includes("package-lock.json"));
  for (const file of list) {
    assert.ok(lstatSync(file).isFile(), "Unexpected link or directory: " + file);
    const data = readFileSync(file, "utf8");
    assert.ok(!data.includes("\0"), "Unexpected binary file: " + file);
    const hits = issues(file, data);
    assert.deepEqual(hits, [], "Review " + file + " (" + hits.join(", ") + ")");
  }
  console.log("Source privacy scan passed for", list.length, "files.");
}
if (import.meta.main) scan();
