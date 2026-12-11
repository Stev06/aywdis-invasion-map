// Checks that the site's files fit together: app.js, model.js, index.html, the data checker.
// Run: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import * as model from "../site/model.js";
import { dataStamp, PRELOAD, LAZY, PICTURES } from "../tools/stamp-data.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const site = (f) => path.join(ROOT, "site", f);
const app = fs.readFileSync(site("app.js"), "utf8");
const html = fs.readFileSync(site("index.html"), "utf8");

test("app.js parses as a module", () => {
  // --check on a copy named .mjs, so Node reads it as a module whatever its version.
  const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "aywdis-")), "app.mjs");
  fs.copyFileSync(site("app.js"), tmp);
  execFileSync(process.execPath, ["--check", tmp], { stdio: "pipe" });
});

test("everything app.js imports from model.js exists", () => {
  const m = app.match(/import\s*\{([^}]*)\}\s*from\s*"\.\/model\.js(\?v=\d+)?"/);
  assert.ok(m, "app.js imports model.js");
  const names = m[1].split(",").map((s) => s.trim().split(/\s+as\s+/)[0]).filter(Boolean);
  assert.ok(names.length > 10);
  for (const n of names) assert.ok(n in model, `model.js exports ${n}`);
});

test("cache-busting versions agree", () => {
  const imp = app.match(/from "\.\/model\.js\?v=(\d+)"/)?.[1];
  const pre = html.match(/<link rel="modulepreload" href="model\.js\?v=(\d+)">/)?.[1];
  const main = html.match(/<script type="module" src="app\.js\?v=(\d+)"><\/script>/)?.[1];
  assert.ok(imp && pre && main, "versioned model.js import, preload and app.js script");
  assert.equal(imp, pre, "app.js imports the model.js that index.html preloads");
  assert.ok(+main >= +imp, "app.js's version moves with model.js's");
});

test("every element app.js looks up by id is in index.html (or made by app.js)", () => {
  const ids = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
  for (const m of app.matchAll(/\bid="([\w-]+)"/g)) ids.add(m[1]); // built in templates
  const wanted = new Set([...app.matchAll(/(?:\$|getElementById)\("([\w-]+)"\)/g)].map((m) => m[1]));
  assert.ok(wanted.size > 20);
  assert.deepEqual([...wanted].filter((id) => !ids.has(id)), []);
});

test("every canvas app.js draws on can be kept off the GPU", () => {
  // Firefox for Android's GPU canvas drops fills at random (black patches, empty rings), so in
  // Firefox every 2D context is made with willReadFrequently (CANVAS_OPTS) or asks for it itself.
  const calls = [...app.matchAll(/getContext\(([^)]*)\)/g)].map((m) => m[1]);
  assert.ok(calls.length >= 5);
  const ok = new Set(['"2d", CANVAS_OPTS', '"2d", { willReadFrequently: true }']);
  for (const args of calls) assert.ok(ok.has(args), `getContext(${args})`);
  assert.ok(app.includes('const CANVAS_OPTS = navigator.userAgent.includes("Firefox/") ? { willReadFrequently: true } : {};'));
});

test("index.html preloads exactly the data files app.js loads", () => {
  const files = JSON.parse(app.match(/const DATA_FILES = (\[[^\]]*\]);/)[1]);
  const preloaded = [...html.matchAll(PRELOAD)].map((m) => m[1]);
  assert.deepEqual([...preloaded].sort(), [...files].sort());
  for (const f of files) assert.ok(fs.existsSync(site(f)), f);
});

test("each data file's and Help picture's link is stamped with its current contents", () => {
  // Without a stamp that changes with the file, a browser can mix a new page with old data
  // for up to 10 minutes after a deploy (GitHub Pages lets it keep files that long).
  const stale = [...html.matchAll(PRELOAD), ...html.matchAll(LAZY), ...html.matchAll(PICTURES)].filter(([, f, v]) => v !== dataStamp(f)).map(([, f, v]) => `${f}?v=${v ?? ""} (now ${dataStamp(f)})`);
  assert.deepEqual(stale, [], "run: node tools/stamp-data.mjs");
});

test("the stars for the Route planner are fetched from their stamped address, and only there", () => {
  assert.deepEqual([...html.matchAll(LAZY)].map((m) => m[1]), ["data/stars.json"]);
  assert.ok(app.includes('querySelector(\'meta[name="lazy-data"]\')'), "app.js reads the address from index.html");
  assert.ok(!app.includes("data/stars.json\""), "no unstamped address in app.js");
});

test("every Help topic has its page, its pictures and a label that leads to it", () => {
  const help = html.slice(html.indexOf('<dialog id="help"')), dialog = help.slice(0, help.indexOf("</dialog>"));
  const nav = dialog.slice(dialog.indexOf("<nav"), dialog.indexOf("</nav>"));
  const topics = [...nav.matchAll(/data-page="(\w+)"/g)].map((m) => m[1]);
  assert.equal(topics.pop(), "tour", "the labelled screen comes after the pages");
  assert.deepEqual([...dialog.matchAll(/id="help-(\w+)"/g)].map((m) => m[1]), topics, "the pages, in the list's order");
  const pictures = [...dialog.matchAll(PICTURES)].map((m) => m[1]).sort();
  assert.deepEqual(pictures, topics.flatMap((t) => [`help/${t}-pc.webp`, `help/${t}-phone.webp`]).sort(), "one for PCs and one for phones each");
  assert.deepEqual(fs.readdirSync(site("help")).map((f) => `help/${f}`).sort(), pictures, "no pictures left over in site/help");
  const tags = dialog.slice(dialog.indexOf("tourTags"), dialog.indexOf("</ol>"));
  for (const [, page] of tags.matchAll(/data-page="(\w+)"/g)) assert.ok(topics.includes(page), page);
  // A picture's size is in the page, so the words under it don't jump when it loads. WebP keeps it
  // at bytes 26-29 (these are plain lossy files, taken at twice the size or sharper).
  for (const [, f, , w, h] of dialog.matchAll(/(?:src|srcset)="(help\/[^"?]+)(\?[^"]*)?" width="(\d+)" height="(\d+)"/g)) {
    const b = fs.readFileSync(site(f)), at = b.indexOf(Buffer.from([0x9d, 0x01, 0x2a])) + 3;
    const real = (b.readUInt16LE(at) & 0x3fff) / (b.readUInt16LE(at + 2) & 0x3fff);
    assert.ok(Math.abs(real - w / h) < .02 * real, `${f} is ${real.toFixed(3)} wide to high, the page says ${w}×${h}`);
  }
});

test("local files index.html links to exist", () => {
  const refs = [...html.matchAll(/(?:src|href)="([^"#:]+?)(?:\?[^"]*)?"/g)].map((m) => m[1]).filter((u) => !u.startsWith("//"));
  assert.ok(refs.length > 5);
  for (const r of refs) assert.ok(fs.existsSync(site(r)), r);
});

test("tools/check-data.mjs finds no errors", () => {
  try {
    execFileSync(process.execPath, [path.join(ROOT, "tools/check-data.mjs")], { stdio: "pipe" });
  } catch (e) {
    assert.fail(`check-data failed:\n${e.stdout}${e.stderr}`);
  }
});
