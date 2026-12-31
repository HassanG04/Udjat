// Copyright (c) 2026 Udjat contributors. All rights reserved.
import { transform } from "esbuild";
import { copyFileSync, lstatSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";

process.chdir(fileURLToPath(new URL(".", import.meta.url)));
const out = "dist/site/";
const scripts = ["theme.js", "band.js", "config.js", "photos.js", "hero.js", "tickets.js", "sound.js", "app.js"];
const media = ["egypt_hero_mobile.mp4", "egypt_hero.mp4", "egypt_poster.jpg"];
const assets = [...scripts, "styles.css"];
const allowed = new Set([...assets, ...media, "index.html"]);
const forbidden = [
  /(?:sourceMappingURL|sourceURL)\s*=|\badmin\b|powerbi|face.check|UDJAT_PROMPTS_FILE|UDJAT_TICKETS/i,
  /\b(?:api[_-]?key|client[_-]?secret|access[_-]?key|accountkey|private[_-]?key|subscription[_-]?key|hf_token|databricks_token)["']?\s*[:=]/i,
  /(?:[?&](?:key|sig|token|access_token)=|-----BEGIN [\w ]*PRIVATE KEY-----|AIza[\w-]{35}|sk-[\w-]{24,}|hf_[a-zA-Z0-9]{20,}|dapi[a-f0-9]{32})/,
];
function check(file, text) {
  if (forbidden.some(pattern => pattern.test(text))) throw Error("Restricted content in " + file);
}

mkdirSync(out, { recursive: true });
if (lstatSync("dist").isSymbolicLink() || lstatSync(out.slice(0,-1)).isSymbolicLink()) throw Error("Unsafe output path");
for (const file of readdirSync(out)) {
  if (!allowed.has(file) || !lstatSync(out + file).isFile()) throw Error("Unexpected output. Build in a clean dist/site directory.");
}
for (const file of allowed) {
  if (!lstatSync("frontend/" + file).isFile()) throw Error("Expected a regular file: " + file);
}
let html = readFileSync("frontend/index.html", "utf8").replace(/<!--[\s\S]*?-->/g, "");
const built = new Map();
for (const file of assets) {
  const source = readFileSync("frontend/" + file, "utf8");
  check(file, source);
  const loader = file.endsWith(".js") ? "js" : "css";
  const { code, warnings } = await transform(source, {
    loader, minify: true, legalComments: "none", sourcemap: false,
    target: "es2020", charset: "utf8", drop: ["console", "debugger"],
  });
  if (warnings.length) throw Error(file + ": " + warnings.map(w => w.text).join(", "));
  check(file, code);
  if (/\b(?:console\s*\.|debugger\b)/.test(code)) throw Error("Debug output in " + file);
  const version = createHash("sha256").update(code).digest("hex").slice(0, 12);
  const previous = html;
  html = html.replace(new RegExp('"' + file.replace(".", "\\.") + '(?:\\?v=[\\w-]+)?"'), '"' + file + '?v=' + version + '"');
  if (previous === html) throw Error("Unreferenced release asset: " + file);
  built.set(file, code);
}
check("index.html", html);
if (/<script(?![^>]*\bsrc=)|\.map["'?]/i.test(html)) throw Error("Unexpected inline script or map");
built.set("index.html", html);
for (const [file, code] of built) writeFileSync(out + file, code);
for (const file of media) copyFileSync("frontend/" + file, out + file);
process.stdout.write("Built " + allowed.size + " visitor files in " + out + "\n");
