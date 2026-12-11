// Takes the pictures in the Help manual (site/help/*.webp) from the real site, with their numbers on.
// Run it again when a control in one of them changes, then look at the pictures:
//   node tools/help-shots.mjs [name ...]      (all of them, or just the ones named, e.g. "route")
//   node tools/stamp-data.mjs                 (new addresses in index.html, so browsers fetch them)
// Needs Google Chrome and playwright-core (npm install), like the browser tests.
//
// Every picture is of chapter 10, the first on the map, with later chapters locked: the manual
// opens on a reader's first visit and can't show anything past what they've read. So don't use
// a later chapter here, or a search that lists people who turn up later.
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const ROOT = fileURLToPath(new URL("..", import.meta.url)), OUT = path.join(ROOT, "site/help");
const only = process.argv.slice(2);

const world = async (p, name) => { await p.fill("#searchIn", name); await p.keyboard.press("Enter"); await p.waitForTimeout(1200); };
const stop = async (p, name) => { await p.fill("#routeIn", name); await p.keyboard.press("Enter"); };
const menu = async (p) => { await p.click("#oobToggle"); await p.waitForTimeout(350); };
const fold = (p, ...ids) => p.evaluate((ids) => ids.forEach((id) => document.getElementById(id).click()), ids);
// Only the first lines of the chapter, so the rest of the sitrep fits.
const shortPlot = (p) => p.evaluate(() => [...document.querySelectorAll("#plotList li")].slice(3).forEach((li) => li.remove()));
const drag = async (p, dx, dy, x = 700, y = 560) => { await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x + dx, y + dy, { steps: 8 }); await p.mouse.up(); await p.mouse.move(0, 0); await p.waitForTimeout(300); };
// KaTanya's row with nothing above it, so there's room for the numbers.
const oneRow = async (p) => { await p.evaluate(() => { document.querySelector("#plotBody").hidden = true; document.querySelector(".plot-head").hidden = true; document.querySelector("#nowWhere .track-head").style.visibility = "hidden"; document.querySelector("#sitrep").style.background = "#0b0e13"; document.querySelector("#sitrep .panel-body").scrollTop = 0; }); await p.waitForTimeout(100); };
const ROW_PINS = [[".track-row input", .5, -.1], [".track-row .track-btn", .5, -.1], [".track-row [data-follow]", .5, -.1], [".track-row [data-trail]", .5, -.1], [".track-row .hist-btn", .5, -.1]];

// name: { pc, phone }, each { size of the window, do: what to press first, clip: [x, y, w, h] or a
// selector with margins at the sides and the top, zoom: how much bigger the manual shows it, pins: where 1, 2, 3... go, as [selector, x, y] with x and y from 0 to 1
// across it (or [px, py] on the page) }.
const SHOTS = {
  play: {
    pc: { size: [1000, 700], clip: [0, 596, 560, 104], pins: [["#playBtn", .5, -.12], ["#nextBtn", .5, -.12], ["#nextWaveBtn", .5, -.12], [".cell.on", 4, .5]] },
    phone: { clip: [0, 645, 375, 115], pins: [["#playBtn", 0, 0], ["#nextBtn", 0, 0], ["#nextWaveBtn", 0, 0], [".cell.on", 5, .5]] },
  },
  world: {
    pc: { size: [1100, 760], do: async (p) => { await fold(p, "sitrepCollapse"); await world(p, "Tharkad"); await drag(p, 40, 110, 500, 560); await p.evaluate(() => { document.querySelector(".mapctl").style.display = "none"; document.getElementById("scaleBar").style.display = "none"; }); }, clip: [384, 290, 700, 340], pins: [[590, 494], [692, 560], [966, 496], ["#wcRoute", 1, 0]] },
    phone: { do: async (p) => { await p.click("#searchToggle"); await world(p, "Tharkad"); }, clip: [0, 88, 375, 557], pins: [[187, 260], [274, 318], [236, 493], ["#wcRoute", 1, 0]] },
  },
  sitrep: {
    pc: { do: async (p) => { await p.click("#nowWhere .track-fold"); await shortPlot(p); }, clip: ["#sitrep", 0], pins: [["#plotList li:nth-child(2)", .62, .5], ["#sitrepCollapse", -.5, .5], ["#readLinks", 1.15, .5], ["#copyLink", -.12, .5], ["#feedTitle", 1.1, .5]] },
    phone: { do: async (p) => { await p.click("#sitrepNub"); await p.click("#nowWhere .track-fold"); await p.waitForTimeout(350); await shortPlot(p); }, clip: ["#sitrep", 0], pins: [["#plotList li:nth-child(2)", .62, .5], ["#sitrepCollapse", -.5, .5], ["#readLinks", 1.15, .5], ["#copyLink", -.12, .5], ["#feedTitle", 1.1, .5]] },
  },
  people: {
    pc: { zoom: 1.9, do: oneRow, clip: ["#nowWhere .track-row", 0, 14], pins: ROW_PINS },
    phone: { do: async (p) => { await p.click("#sitrepNub"); await p.waitForTimeout(350); await oneRow(p); }, clip: ["#nowWhere .track-row", 0, 26], pins: ROW_PINS.map(([q, x]) => [q, x, -.28]) },
  },
  powers: {
    pc: { do: async (p) => { await fold(p, "sitrepCollapse"); await p.click('[data-focus="FRR"]'); await drag(p, -270, 0, 1000, 500); }, clip: [10, 96, 700, 318], pins: [['[data-focus="FRR"]', -.03, .5], ['[data-focus="FRR"]', 1.02, .5], [600, 320]] },
    phone: { do: menu, clip: [8, 96, 359, 320], pins: [['[data-focus="FRR"]', .64, .4], ['[data-focus="FRR"]', .745, .4]] },
  },
  route: {
    pc: { size: [860, 700], do: async (p) => { await fold(p, "sitrepCollapse"); await p.click("#routeBtn"); await stop(p, "Tharkad"); await stop(p, "Terra"); await p.waitForTimeout(1300); await drag(p, -190, -20, 700, 590); }, clip: [58, 90, 700, 336], pins: [["#routeIn", .9, .5], ["#routeSum", .6, .25], [".r-stop:last-child [data-up]", -.4, .5], [535, 366]] },
    phone: { do: async (p) => { await menu(p); await p.click("#routeBtn2"); await stop(p, "Tharkad"); await stop(p, "Terra"); await p.waitForTimeout(1300); }, clip: [0, 88, 375, 500], pins: [["#routeIn", .9, .5], ["#routeSum", .6, .25], [".r-stop:last-child [data-up]", -.4, .5], [270, 498]] },
  },
  save: {
    pc: { do: async (p) => { await fold(p, "sitrepCollapse"); await p.click("#savePng"); }, clip: [320, 486, 560, 206], pins: [['[data-png="whole"]', 1, .5], ['[data-png="view"]', 1, .5], ["#gifBtn", 1, .5]] },
    phone: { do: menu, clip: ["#oob .drawer-actions", 0], pins: [["#saveMap2", 0, 0], ["#saveView2", 0, 0], ["#gifBtn2", 0, 0]] },
  },
  spoilers: {
    pc: { do: async (p) => { await p.click("#readBtn"); }, clip: ["#spoiler", 0], pins: [["#spoilerSel", .4, .5], ["#spoilerSet", 0, 0], ["#spoilerAll", 0, 0]] },
    phone: { do: async (p) => { await menu(p); await p.click("#readBtn2"); }, clip: ["#spoiler", 0], pins: [["#spoilerSel", .6, .5], ["#spoilerSet", 0, 0], ["#spoilerAll", 0, 0]] },
  },
};

const server = spawn(process.execPath, ["tools/serve.mjs", "0"], { cwd: ROOT, stdio: ["ignore", "pipe", "inherit"] });
const origin = await new Promise((resolve) => { let s = ""; server.stdout.on("data", (d) => { s += d; const m = s.match(/http:\/\/localhost:\d+/); if (m) resolve(m[0]); }); });
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: "chrome" });
fs.mkdirSync(OUT, { recursive: true });

async function take(name, kind, shot) {
  const [width, height] = shot.size || (kind === "pc" ? [1280, 800] : [375, 760]);
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2 * (shot.zoom || 1), reducedMotion: "reduce", ...(kind === "phone" ? { isMobile: true, hasTouch: true } : {}) });
  await ctx.addInitScript(() => { localStorage.setItem("aywdis.readTo", "10"); localStorage.setItem("aywdis.helpSeen", "1"); });
  const page = await ctx.newPage();
  await page.goto(`${origin}/#10`);
  await page.waitForFunction(() => window.mapReady === true);
  await page.waitForTimeout(600);
  await shot.do?.(page);
  await page.waitForTimeout(400);
  const clip = await page.evaluate(({ clip, pins, zoom }) => {
    // The numbers sit in a dialog-proof top layer, styled like the ones in the manual's text.
    const top = document.createElement("div");
    top.popover = "manual";
    top.style.cssText = "position:fixed;inset:0;width:100vw;height:100vh;margin:0;padding:0;border:0;background:none;pointer-events:none;overflow:visible";
    (document.querySelector("dialog[open]") || document.body).append(top);
    top.showPopover();
    pins.forEach((p, n) => {
      const r = typeof p[0] === "string" ? document.querySelector(p[0]).getBoundingClientRect() : { left: p[0], top: p[1], width: 0, height: 0 };
      const i = document.createElement("i");
      i.textContent = n + 1;
      i.style.cssText = `position:absolute;left:${r.left + r.width * (p[1] || 0)}px;top:${r.top + r.height * (p[2] || 0)}px;translate:-50% -50%;scale:${1 / zoom};width:24px;height:24px;border-radius:50%;background:#f5c518;color:#0b0e13;box-shadow:0 0 0 2px #0b0e13;font:700 14px/24px "Chakra Petch";text-align:center`;
      top.append(i);
    });
    document.activeElement?.blur();
    if (typeof clip[0] !== "string") return clip;
    const r = document.querySelector(clip[0]).getBoundingClientRect(), m = clip[1];
    return [r.left - m, r.top - (clip[2] ?? m), r.width + m * 2, r.height + m + (clip[2] ?? m)];
  }, { clip: shot.clip, pins: shot.pins, zoom: shot.zoom || 1 });
  const png = await page.screenshot({ clip: { x: clip[0], y: clip[1], width: clip[2], height: clip[3] } });
  // Chrome's own encoder turns it into WebP.
  const webp = await page.evaluate(async (src) => {
    const img = new Image(); img.src = src; await img.decode();
    const c = Object.assign(document.createElement("canvas"), { width: img.width, height: img.height });
    c.getContext("2d").drawImage(img, 0, 0);
    return [c.toDataURL("image/webp", .82), img.width / 2, img.height / 2];
  }, `data:image/png;base64,${png.toString("base64")}`);
  const file = `${name}-${kind}.webp`, bytes = Buffer.from(webp[0].split(",")[1], "base64");
  fs.writeFileSync(path.join(OUT, file), bytes);
  console.log(`${file}  ${webp[1]}×${webp[2]}  ${(bytes.length / 1024).toFixed(0)} KB`);
  await ctx.close();
}

try {
  for (const [name, kinds] of Object.entries(SHOTS)) {
    if (only.length && !only.includes(name)) continue;
    for (const kind of ["pc", "phone"]) if (kinds[kind]) await take(name, kind, kinds[kind]);
  }
} finally {
  await browser.close();
  server.kill();
}
