import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { build, transform } from "esbuild";

const read = name => readFile(name, "utf8");
const sha = (data, encoding = "hex") => createHash("sha256").update(data).digest(encoding);
const manifest = JSON.parse(await read("package.json"));
const version = manifest.version;
const license = await read("LICENSE");
assert.equal(manifest.license, "SEE LICENSE IN LICENSE");
assert.ok(!license.includes("--") && !license.includes("*/"), "License must be safe inside comments");
const firstParty = "Micro Whiteboard · Original code, lesson text and diagrams only.\n" + license;
const plugin = JSON.parse(await read("plugin/plugin.json"));
assert.equal(plugin.version, version);
const files = new Map();
const runtimeDependencies = new Set();
const definitions = { __VERSION__: JSON.stringify(version) };

async function compile(entry, platform, format, options = {}) {
  const result = await build({
    entryPoints: [entry], platform, format, target: platform === "node" ? "node24" : "es2022",
    write: false, metafile: true, legalComments: "inline", charset: "utf8", bundle: true,
    minify: true, define: definitions, ...options,
  });
  const used = new Set();
  for (const file of Object.keys(result.metafile.inputs)) {
    const name = file.match(/^node_modules\/((?:@[^/]+\/)?[^/]+)\//)?.[1];
    if (name) { runtimeDependencies.add(name); used.add(name); }
  }
  return { js: result.outputFiles[0].text, used };
}
async function notices(items) {
  const sections = ["Third-party notices · Included dependency code may be bundled and minified.\n"];
  for (const name of [...items].sort()) {
    const dir = "node_modules/" + name;
    const pkg = JSON.parse(await read(dir + "/package.json"));
    const licenseFiles = (await readdir(dir)).filter(file => /^(licen[sc]e|notice|copyright)(\..*)?$/i.test(file)).sort();
    assert.ok(licenseFiles.length, "Missing license for " + name);
    sections.push(name + " " + pkg.version + " · package metadata: " + pkg.license);
    for (const file of licenseFiles) sections.push((await read(dir + "/" + file)).trim());
  }
  return sections.join("\n\n") + "\n";
}

const template = await read("src/app/shell.html");
const styles = (await transform(await read("src/app/board.css"), { loader: "css", minify: true })).code;
async function page(source) {
  const { js, used } = await compile("src/app/" + source + ".ts", "browser", "iife");
  if (source === "offline") assert.equal(used.size, 0, "The demo must have no third-party JS.");
  const script = js.replaceAll(/<\/script/gi, "<\\/script").replaceAll("\r\n","\n");
  const credits = used.size ? "<template id=\"notices\">" + (await notices(used)).replaceAll("&", "&amp;").replaceAll("<", "&lt;") + "</template>" : "";
  return template.replace("<head>", () => "<head>\n<!--\n" + firstParty + "-->")
    .replace("__HASH__", sha(script, "base64")).replace("__STYLE__", () => styles)
    .replace("__SCRIPT__", () => script).replace("</body>", () => credits + "</body>");
}
const demo = await page("offline");
const widget = await page("widget");
files.set("index.html", demo);
files.set("widget.html", widget);
definitions.__WIDGET_HTML__ = JSON.stringify(widget);
definitions.__DEMO_HTML__ = JSON.stringify(demo);
const nodeBanner = { js: 'import { createRequire as __create } from "node:module"; const require = __create(import.meta.url);' };
const http = await compile("src/mcp/http.ts", "node", "esm", { banner: nodeBanner });
const stdio = await compile("src/mcp/stdio.ts", "node", "cjs");
const worker = await compile("src/mcp/site.ts", "browser", "esm", { conditions: ["workerd", "worker"] });
const allLicenses = await notices(runtimeDependencies);
const originalNotice = "\n/*!\n" + firstParty + "*/\n";
const withLicense = code => code + originalNotice + "/*!\n" + allLicenses.replaceAll("*/", "* /") + "*/\n";
files.set("http.mjs", withLicense(http.js));
files.set("server/index.js", withLicense(worker.js));
files.set("ssd-whiteboard/server.cjs", stdio.js + originalNotice);
for (const name of ["mcp.json", "plugin.json"]) files.set("ssd-whiteboard/" + name, await read("plugin/" + name));
files.set("ssd-whiteboard/THIRD_PARTY_NOTICES.txt", allLicenses);
const hashes = [];
for (const [name, body] of [...files].sort(([a], [b]) => a < b ? -1 : 1)) {
  const file = "dist/" + name;
  await mkdir(file.slice(0, file.lastIndexOf("/")), { recursive: true });
  await writeFile(file, body, "utf8");
  hashes.push(sha(body) + "  " + name);
  console.log(name, Buffer.byteLength(body), "bytes");
}
await writeFile("dist/SHA256SUMS", hashes.join("\n") + "\n");
