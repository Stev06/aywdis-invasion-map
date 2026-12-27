// Browser smoke tests: open the real site in headless Chrome and use it the way a reader does.
// The other tests check the logic and the data; these catch what only shows up in a browser
// (errors while drawing, panels that break, controls that stop working).
//
// Needs Google Chrome and playwright-core (npm install). Run: npm run test:browser
// It drives the installed Chrome (channel "chrome"); set CHROME_PATH to use another Chromium.
// Not matched by tests/*.test.mjs on purpose, so the plain tests still need nothing installed.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const timeline = JSON.parse(await (await import("node:fs/promises")).readFile(new URL("../site/data/timeline.json", import.meta.url), "utf8"));
const LAST = timeline.steps.at(-1).chapter;

let server, browser, origin;

before(async () => {
  server = spawn(process.execPath, ["tools/serve.mjs", "0"], { cwd: ROOT, stdio: ["ignore", "pipe", "inherit"] });
  origin = await new Promise((resolve, reject) => {
    let out = "";
    server.stdout.on("data", (d) => { out += d; const m = out.match(/http:\/\/localhost:(\d+)/); if (m) resolve(`http://localhost:${m[1]}`); });
    server.on("exit", (code) => reject(new Error(`serve.mjs exited (${code})`)));
  });
  browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: "chrome" });
});
after(async () => {
  await browser?.close();
  server?.kill();
});

// A page with the reader's choices already made (read everything, help seen), unless `fresh`.
// Every page error or console error fails the test that made the page.
async function open(t, hash = "", { fresh = false, phone = false, reducedMotion = "no-preference" } = {}) {
  const ctx = await browser.newContext({
    reducedMotion,
    ...(phone ? { viewport: { width: 375, height: 812 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { viewport: { width: 1440, height: 900 } }),
  });
  t.after(() => ctx.close());
  if (!fresh) await ctx.addInitScript(() => { localStorage.setItem("aywdis.readTo", "all"); localStorage.setItem("aywdis.helpSeen", "1"); });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  t.after(() => assert.deepEqual(errors, [], "errors in the page"));
  await page.goto(`${origin}/${hash}`);
  await page.waitForFunction(() => window.mapReady === true);
  return page;
}
const text = (page, sel) => page.locator(sel).first().innerText();
const hash = (page) => page.evaluate(() => location.hash);
// How many different colours a grid of points on the map canvas shows: a blank or black map has 1 or 2.
const mapColours = (page) => page.evaluate(() => {
  const c = document.getElementById("map"), g = c.getContext("2d");
  const { data } = g.getImageData(0, 0, c.width, c.height), seen = new Set();
  for (let y = 0; y < c.height; y += 23) for (let x = 0; x < c.width; x += 23) { const k = (y * c.width + x) * 4; seen.add(`${data[k]},${data[k + 1]},${data[k + 2]}`); }
  return seen.size;
});

test("the map loads and draws", async (t) => {
  const page = await open(t, "#40");
  assert.equal(await page.locator("#loading").count(), 0, "loading screen is gone");
  assert.equal(await text(page, "#nowStep"), "CH 40");
  assert.match(await text(page, "#nowWave"), /WAVE 8/);
  assert.ok(await mapColours(page) > 20, "the map canvas shows territory, not a blank");
});

test("data files are fetched from their stamped addresses", async (t) => {
  const page = await open(t);
  const urls = await page.evaluate(() => performance.getEntriesByType("resource").map((e) => e.name).filter((u) => u.includes("/data/")));
  assert.equal(urls.length, 5, urls.join("\n"));
  for (const u of urls) assert.match(u, /\.json\?v=[0-9a-f]{8}$/);
});

test("a first visit asks how far you've read, then shows the help", async (t) => {
  const page = await open(t, "", { fresh: true });
  await page.locator("#spoiler[open]").waitFor();
  await page.click("#spoilerAll");
  await page.locator("#help[open]").waitFor();
  // It opens on the manual. The screen is its last topic, and the parts lit there are where the
  // panels really are.
  assert.equal(await text(page, "#helpCount"), "1 of 9");
  await page.click('#helpNav [data-page="tour"]');
  await page.waitForTimeout(300);
  const [lit, top] = await page.evaluate(() => [document.getElementById("tourHoles").getAttribute("d"), document.getElementById("oob").getBoundingClientRect().top]);
  assert.ok(lit.includes(` ${top - 4}H`), `the order of battle starts at ${top}, the lit parts are ${lit}`);
  await page.click("#tourClose");
  assert.ok(await page.locator("#help").isHidden());
});

const helpPictures = (page) => page.evaluate(() => performance.getEntriesByType("resource").filter((e) => e.name.includes("/help/")).map((e) => e.name.split("/").at(-1)));
// Boxes of the labels on screen, to check that none hides another or runs off the edge.
const labelBoxes = (page) => page.locator("#tourTags button:visible").evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, r: r.right, b: r.bottom }; }));
test("Help opens on the manual, whose last topic labels the real screen", async (t) => {
  const page = await open(t, "#40");
  for (const [width, height] of [[1280, 800], [1440, 900], [1920, 1080]]) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(200);
    await page.click("#helpBtn");
    await page.click('#helpNav [data-page="tour"]');
    const boxes = await labelBoxes(page);
    assert.equal(boxes.length, 8, `all the labels at once at ${width}×${height}`);
    boxes.forEach((p, n) => {
      assert.ok(p.x >= 0 && p.y >= 0 && p.r <= width && p.b <= height, `label ${n + 1} is on the screen`);
      boxes.slice(n + 1).forEach((q) => assert.ok(p.r <= q.x || q.r <= p.x || p.b <= q.y || q.b <= p.y, `label ${n + 1} clear of the others at ${width}×${height}`));
    });
    await page.keyboard.press("Escape");
  }
  assert.match((await helpPictures(page)).join(), /^play-pc\.webp\?v=[0-9a-f]{8}$/, "only the page that was open has loaded its picture");
  await page.click("#helpBtn");
  await page.click('#helpNav [data-page="tour"]');
  await page.click('#tourTags [data-page="people"]');
  assert.match(await page.locator("#help-people h3").innerText(), /Characters/);
  await page.waitForFunction(() => document.querySelector("#help-people img").naturalWidth > 0);
  assert.match((await helpPictures(page)).join(), /^play-pc[^,]*,people-pc\.webp\?v=[0-9a-f]{8}$/);
  // Every topic in turn, the screen last. Nothing in a page is wider than it.
  await page.click('#helpNav [data-page="play"]');
  for (let n = 1; n <= 8; n++) {
    assert.equal(await text(page, "#helpCount"), `${n} of 9`);
    assert.equal(await page.locator(".hp:visible").count(), 1);
    assert.ok(await page.evaluate(() => { const e = document.getElementById("helpBody"); return e.scrollWidth <= e.clientWidth; }));
    await page.click("#helpNext");
  }
  assert.equal((await labelBoxes(page)).length, 8);
  // The arrow keys turn pages, into the screen and out of it, and leave the map's chapter alone.
  await page.keyboard.press("ArrowLeft");
  assert.equal(await text(page, "#helpCount"), "8 of 9");
  await page.keyboard.press("ArrowRight");
  assert.equal((await labelBoxes(page)).length, 8);
  await page.click("#tourClose");
  assert.ok(await page.locator("#help").isHidden());
  await page.click("#helpBtn");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  assert.equal(await text(page, "#helpCount"), "3 of 9");
  assert.equal(await text(page, "#nowStep"), "CH 40");
});

test("Help shows one label at a time where they don't all fit", async (t) => {
  const page = await open(t, "#40");
  await page.setViewportSize({ width: 1024, height: 700 });
  await page.waitForTimeout(200);
  await page.click("#helpBtn");
  await page.click('#helpNav [data-page="tour"]');
  assert.equal((await labelBoxes(page)).length, 1);
  assert.equal(await text(page, "#tourCount"), "1 of 8");
  for (const size of [null, { width: 812, height: 375 }]) {
    const phone = await open(t, "#40", { phone: true });
    if (size) await phone.setViewportSize(size);
    await phone.waitForTimeout(200);
    await phone.click("#oobToggle");
    await phone.click("#helpBtn2");
    // It opens on the list of topics; a topic has phone pictures and says "tap".
    await phone.click('#helpNav [data-page="world"]');
    assert.ok(await phone.locator("#helpNav").isHidden());
    await phone.waitForFunction(() => /world-phone/.test(document.querySelector("#help-world img").currentSrc));
    assert.match(await phone.locator("#help-world").innerText(), /^(?!.*[Cc]lick)[\s\S]*Tap any world/);
    assert.ok(await phone.evaluate(() => { const e = document.getElementById("helpBody"); return e.scrollWidth <= e.clientWidth; }));
    await phone.click("#helpAll");
    await phone.click('#helpNav [data-page="tour"]');
    for (let n = 1; n <= 5; n++) {
      assert.equal(await text(phone, "#tourCount"), `${n} of 5`);
      const card = await phone.locator("#tourCard").boundingBox(), win = phone.viewportSize();
      assert.ok(card.x >= 0 && card.y >= 0 && card.x + card.width <= win.width && card.y + card.height <= win.height, `card ${n} is on the screen`);
      await phone.click("#tourNext");
    }
    assert.ok(await phone.locator("#help").isHidden(), "Got it on the last label closes it");
  }
});

test("every chapter can be shown, one after another", async (t) => {
  const page = await open(t);
  await page.keyboard.press("Home");
  assert.equal(await text(page, "#nowStep"), "START");
  for (let n = 0; n < timeline.steps.length; n++) await page.keyboard.press("ArrowRight");
  assert.equal(await text(page, "#nowStep"), `CH ${LAST}`);
  assert.equal(await hash(page), `#${LAST}`);
  assert.ok(await mapColours(page) > 20);
});

test("Play steps up to 2x and 3x, then pauses", async (t) => {
  const page = await open(t, "#20");
  const play = page.locator("#playBtn");
  await play.click();
  assert.equal(await play.innerText(), "1×");
  await play.click();
  assert.equal(await play.innerText(), "2×");
  await play.click();
  assert.equal(await play.innerText(), "3×");
  const from = Number((await hash(page)).slice(1));
  await page.waitForTimeout(1300); // a chapter every 0.57 s at 3x
  const to = Number((await hash(page)).slice(1));
  assert.ok(to - from >= 2, `moved from chapter ${from} to ${to}`);
  await play.click();
  assert.equal(await play.innerText(), "PLAY");
  const paused = await hash(page);
  await page.waitForTimeout(800);
  assert.equal(await hash(page), paused, "stays put once paused");
});

test("tracking rows show each character's world and keep keyboard focus", async (t) => {
  const page = await open(t, "#40");
  const where = await page.locator("#nowWhere .track-row .where").allInnerTexts();
  assert.ok(where.length >= 3 && where.every((w) => w.trim()), where.join(", "));
  const box = page.locator("#nowWhere input[data-t]").first();
  const id = await box.getAttribute("data-t");
  await box.focus();
  await page.keyboard.press("Space");
  assert.equal(await page.evaluate(() => document.activeElement?.dataset?.t), id, "focus stays on the box");
  await page.keyboard.press("Space"); // and back on
});

test("finding a world opens its card; closing it returns focus", async (t) => {
  const page = await open(t, `#${LAST}`);
  await page.fill("#searchIn", "Terra");
  await page.keyboard.press("Enter");
  await page.locator("#worldCard").waitFor();
  assert.equal(await text(page, "#wcName"), "TERRA");
  assert.ok(await page.locator("#wcBody li.story").count() > 0, "Terra's card lists story events");
  await page.click("#wcClose");
  assert.ok(await page.locator("#worldCard").isHidden());

  const opener = page.locator("#plotList button.plot-go").first();
  await opener.focus();
  await page.keyboard.press("Enter");
  await page.locator("#worldCard").waitFor();
  await page.locator("#wcClose").focus();
  await page.keyboard.press("Enter");
  assert.ok(await page.locator("#worldCard").isHidden());
  assert.ok(await opener.evaluate((el) => el === document.activeElement), "focus is back on what opened the card");
});

test("Find also finds characters and flies to where they are", async (t) => {
  const page = await open(t, "#40");
  await page.fill("#searchIn", "Kerensky");
  const rows = page.locator("#searchList li.who");
  assert.deepEqual(await rows.locator(".nm").allInnerTexts(), ["Natasha", "Ulric"]);
  // Hide Ulric, then pick him: he's shown again and the map flies to his world.
  await page.fill("#searchIn", "");
  const box = page.locator('#nowWhere input[data-t="ulric"]');
  if (await box.count() === 0) await page.click("#nowWhere .track-more");
  if (await page.locator('#nowWhere input[data-t="ulric"]').isChecked()) await page.locator('#nowWhere input[data-t="ulric"]').uncheck();
  await page.fill("#searchIn", "ulric");
  const where = await page.locator("#searchList li.who .ow").first().innerText();
  const view0 = await page.evaluate(() => location.hash);
  await page.keyboard.press("Enter");
  assert.ok(await page.locator("#searchList").isHidden());
  assert.ok(await page.locator('#nowWhere input[data-t="ulric"]').isChecked(), "Ulric is shown again");
  assert.equal(await page.evaluate(() => location.hash), view0, "the chapter doesn't change");
  assert.ok(where.length > 1 && where !== "Not yet", where);
});

test("the contact log heading counts what it lists", async (t) => {
  const page = await open(t, "#40");
  assert.match(await page.locator("#feedTitle").textContent(), /^Contact log · (\d+|none) this chapter$/);
});

test("the timelapse dialog makes a GIF", async (t) => {
  const page = await open(t, "#12");
  await page.click("#savePng");
  await page.click("#gifBtn");
  await page.locator("#gif[open]").waitFor();
  assert.deepEqual(await page.locator("#gifSpeed option").allInnerTexts(), ["1× · 1.7 s a chapter", "2× · 0.85 s a chapter", "3× · 0.57 s a chapter"]);
  await page.selectOption("#gifFrom", "10");
  await page.selectOption("#gifTo", "11");
  await page.selectOption("#gifSize", "s");
  await page.selectOption("#gifSpeed", "3");
  const [download] = await Promise.all([page.waitForEvent("download"), page.click("#gifGo")]);
  assert.match(download.suggestedFilename(), /^invasion-ch\d+-ch\d+.*\.gif$/);
  const bytes = await (await import("node:fs/promises")).readFile(await download.path());
  assert.equal(bytes.subarray(0, 6).toString(), "GIF89a");
  const delays = [];
  for (let i = 0; i < bytes.length - 5; i++) if (bytes[i] === 0x21 && bytes[i + 1] === 0xf9 && bytes[i + 2] === 4) delays.push((bytes[i + 4] | (bytes[i + 5] << 8)) * 10);
  assert.equal(delays[0], 570, `frame delays ${delays}`);
});

test("a timelapse stores only what changed, and its last frame still shows the whole map", async (t) => {
  const page = await open(t, "#12");
  const r = await page.evaluate(async () => {
    const decode = async (blob) => {
      const d = new ImageDecoder({ data: await blob.arrayBuffer(), type: "image/gif" });
      await d.tracks.ready;
      const { image } = await d.decode({ frameIndex: d.tracks.selectedTrack.frameCount - 1 });
      const c = new OffscreenCanvas(image.displayWidth, image.displayHeight);
      c.getContext("2d").drawImage(image, 0, 0);
      return c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
    };
    const opts = { camera: "follow", who: "katanya", size: "s", delay: 570 };
    const run = await window.makeTimelapse({ ...opts, from: 5, to: 15 });
    const one = await window.makeTimelapse({ ...opts, from: 15, to: 15 });
    const [a, b] = [await decode(run), await decode(one)];
    let off = 0;
    for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 60) off++;
    return { off: off / (a.length / 4), perFrame: run.size / 11, single: one.size };
  });
  assert.ok(r.off < 0.01, `last frame differs from a one-chapter GIF in ${(r.off * 100).toFixed(2)}% of pixels`);
  assert.ok(r.perFrame < r.single * 0.75, `frames average ${Math.round(r.perFrame)} bytes; one whole frame is ${r.single}`);
});

test("on a phone the sitrep starts folded and nothing spills sideways", async (t) => {
  const page = await open(t, "#40", { phone: true });
  assert.ok(await page.locator("#sitrep").evaluate((el) => el.classList.contains("collapsed")));
  assert.ok(await page.locator("#sitrepNub").isVisible());
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "no sideways scrolling");
  assert.ok(await mapColours(page) > 20);
  await page.click("#oobToggle");
  assert.ok(await page.locator("#oob").evaluate((el) => el.classList.contains("open")), "the menu opens");
  assert.equal(await page.locator("#oobToggle").innerText(), "CLOSE");
});

test("the scale bar follows the zoom", async (t) => {
  const page = await open(t, "#40");
  const read = () => page.evaluate(() => ({ text: document.getElementById("scaleText").textContent, px: document.getElementById("scaleLine").getBoundingClientRect().width }));
  const before = await read();
  assert.match(before.text, /^\d+ ly( · \d+ jumps?)?$/);
  assert.ok(before.px > 30 && before.px <= 121, `${before.px} px`);
  for (let n = 0; n < 4; n++) await page.click("#zoomIn");
  await page.waitForTimeout(900); // the zoom glides
  const after = await read();
  assert.notEqual(after.text, before.text, "zooming in shows a shorter distance");
  assert.ok(parseInt(after.text) < parseInt(before.text));
});

test("the scale bar sits just above the map buttons, clear of the panels", async (t) => {
  const page = await open(t, "#40");
  const boxes = await page.evaluate(() => Object.fromEntries(["#scaleBar", "#sitrep", ".mapctl", "#oob"].map((s) => {
    const r = document.querySelector(s).getBoundingClientRect();
    return [s, { l: r.left, t: r.top, r: r.right, b: r.bottom }];
  })));
  const bar = boxes["#scaleBar"], ctl = boxes[".mapctl"], hit = (a, b) => !(a.r <= b.l || a.l >= b.r || a.b <= b.t || a.t >= b.b);
  assert.ok(bar.b <= ctl.t && ctl.t - bar.b < 20 && Math.abs(bar.l - ctl.l) < 2, JSON.stringify({ bar, ctl }));
  for (const s of ["#sitrep", "#oob"]) assert.ok(!hit(bar, boxes[s]), `overlaps ${s}`);
});

// Average brightness of the map canvas (0-255), sampled on a grid.
const mapBrightness = (page) => page.evaluate(() => {
  const c = document.getElementById("map"), { data } = c.getContext("2d").getImageData(0, 0, c.width, c.height);
  let sum = 0, n = 0;
  for (let y = 0; y < c.height; y += 17) for (let x = 0; x < c.width; x += 17) { const k = (y * c.width + x) * 4; sum += data[k] + data[k + 1] + data[k + 2]; n += 3; }
  return sum / n;
});

test("clicking a power in the order of battle highlights it on the map", async (t) => {
  const page = await open(t, "#40");
  const wolf = page.locator('#oobBody button.force', { hasText: "Clan Wolf" });
  const before = await mapBrightness(page);
  await wolf.click();
  await page.waitForTimeout(1000); // the map may glide to bring Wolf's worlds into view
  assert.equal(await wolf.getAttribute("aria-pressed"), "true");
  assert.ok(await page.locator("#focusChip").isVisible());
  assert.match(await text(page, "#focusChip"), /CLAN WOLF/);
  const dimmed = await mapBrightness(page);
  assert.ok(dimmed < before * 0.8, `map brightness ${before.toFixed(1)} → ${dimmed.toFixed(1)}`);
  await page.keyboard.press("Escape");
  assert.ok(await page.locator("#focusChip").isHidden());
  assert.equal(await wolf.getAttribute("aria-pressed"), "false");

  // Phones: picking a power from the Menu closes it so the map shows.
  const phone = await open(t, "#40", { phone: true });
  await phone.click("#oobToggle");
  await phone.locator('#oobBody button.force', { hasText: "Periphery states" }).click();
  assert.ok(!(await phone.locator("#oob").evaluate((el) => el.classList.contains("open"))), "the menu closes");
  assert.ok(await phone.locator("#focusChip").isVisible());
  await phone.click("#focusChip");
  assert.ok(await phone.locator("#focusChip").isHidden());
});

test("a character's list of places gives dates, distances and totals", async (t) => {
  const page = await open(t, "#40");
  const btn = page.locator('#nowWhere [data-hist="katanya"]');
  const stops = Number((await btn.innerText()).match(/\d+/)[0]);
  await btn.click();
  const list = page.locator("#hist-katanya");
  await list.waitFor();
  assert.equal(await list.locator("li").count(), stops, "one line per stop");
  // The jumps are counted star to star, once the star chart has loaded.
  await page.waitForFunction(() => /jump/.test(document.querySelector("#hist-katanya .hist-total").textContent) && !/counting/.test(document.querySelector("#hist-katanya .hist-total").textContent));
  assert.match(await list.locator(".hist-total").innerText(), new RegExp(`^${stops} stops? · \\d+ worlds? · [\\d,]+ ly travelled, at least \\d+ jumps?$`, "i"));
  assert.equal(await page.evaluate(() => document.activeElement?.dataset?.hist), "katanya", "focus stays on the button when the count arrives");
  // Newest first: the top line is a move (date and distance), the bottom one where they started (date only).
  assert.match(await list.locator("li").first().locator(".hist-meta").innerText(), /^\d+ \w+ \d{4} · ([\d,]+ ly, \d+ jumps?|same world)$/);
  assert.match(await list.locator("li").last().locator(".hist-meta").innerText(), /^\d+ \w+ \d{4}$/);
  await page.locator('#nowWhere [data-hist="katanya"]').click();
  assert.equal(await page.locator("#hist-katanya").count(), 0, "the number closes it again");
});

test("the Clans' rows give conquests, with all their worlds in brackets", async (t) => {
  const page = await open(t, "#31");
  const row = (name) => page.locator("#oobBody button.force", { hasText: name });
  assert.match(await row("Clan Wolf").innerText(), /47\s*\(66\)/);
  assert.equal(await row("Clan Burrock").count(), 0, "not listed before its first conquest");
  assert.match(await row("Draconis Combine").innerText(), /277\s*−56/, "the Inner Sphere's rows keep their change");
  await page.keyboard.press("Home");
  assert.equal(await page.locator("#oobBody button.force", { hasText: "Clan " }).count(), 0);
});

test("Compare shows which worlds changed hands since an earlier chapter", async (t) => {
  const page = await open(t, "#40");
  const before = await mapBrightness(page);
  await page.click("#compareBtn");
  assert.ok(await page.locator("#compareBar").isVisible());
  assert.match(await page.locator("#compareFrom option:checked").innerText(), /before Wave 8$/, "starts just before this wave");
  const wave = await text(page, "#compareSum");
  assert.match(wave, /^\d+ worlds? changed hands by Ch 40$/);
  assert.ok(await page.locator("#compareList .gain").count() > 0, "lists who took them");
  await page.waitForTimeout(1000); // the map may glide to the changed worlds
  assert.ok(await mapBrightness(page) < before * 0.8, "everything else is dimmed");
  // From the start, far more worlds have changed hands.
  await page.selectOption("#compareFrom", "-1");
  assert.ok(parseInt(await text(page, "#compareSum")) > parseInt(wave));
  // Stepping back before the chosen point says so.
  await page.selectOption("#compareFrom", "20");
  await page.keyboard.press("Home");
  assert.match(await text(page, "#compareSum"), /^Move past Ch \d+/);
  await page.keyboard.press("Escape");
  assert.ok(await page.locator("#compareBar").isHidden());
  assert.equal(await page.locator("#compareBtn").getAttribute("aria-pressed"), "false");
  // Comparing and highlighting a power take turns.
  await page.keyboard.press("End");
  await page.click("#compareBtn");
  await page.locator("#oobBody button.force", { hasText: "Clan Wolf" }).click();
  assert.ok(await page.locator("#compareBar").isHidden());
  assert.ok(await page.locator("#focusChip").isVisible());
});

// The plain address, as from a bookmark (going there from "#40" wouldn't load the page again, so set it and reload).
async function reopen(page, hash = "") {
  await page.evaluate((h) => history.replaceState(null, "", `/${h}`), hash);
  await page.reload();
  await page.waitForFunction(() => window.mapReady === true);
}
const savedPlace = (page) => page.evaluate(() => JSON.parse(localStorage.getItem("aywdis.place")));
test("the plain address opens where the reader left off, with their settings", async (t) => {
  const page = await open(t);
  assert.equal(await text(page, "#nowStep"), `CH ${LAST}`, "with nothing saved, the last chapter read");
  await page.keyboard.press("Home");
  for (let n = 0; n < 20; n++) await page.keyboard.press("ArrowRight");
  const chapter = await text(page, "#nowStep");
  const trails = () => page.locator("#nowWhere [data-trail]").evaluateAll((els) => els.slice(0, 3).map((e) => e.textContent + e.title));
  const trail = page.locator("#nowWhere [data-trail]").nth(1);
  const wasTrail = await trails();
  await trail.click();
  const trailsSet = await trails();
  assert.notDeepEqual(trailsSet, wasTrail);
  await page.click('[data-scope="all"]');
  await page.click('[data-sort="clan"]');
  await page.uncheck("#keysToggle");
  await page.click("#routeBtn");
  await page.fill("#routeIn", "Tharkad"); await page.keyboard.press("Enter");
  await page.click("#routeClose");
  await page.click("#oobCollapse");
  await page.click("#zoomIn");
  await page.waitForTimeout(500);
  const scale = await text(page, "#scaleText");

  await reopen(page);
  assert.equal(await text(page, "#nowStep"), chapter);
  assert.equal(await text(page, "#scaleText"), scale, "same zoom");
  assert.deepEqual(await trails(), trailsSet);
  assert.equal(await page.locator("#feedTitle").isVisible(), true);
  for (const b of ['[data-scope="all"]', '[data-sort="clan"]']) assert.match(await page.locator(b).getAttribute("class"), /\bon\b/);
  assert.equal(await page.locator(".seg button.on[data-scope]").count(), 1);
  assert.ok(await page.locator("#oobNub").isVisible(), "the order of battle is still folded");
  assert.ok(await page.locator("#sitrepNub").isHidden());
  await page.click("#oobNub");
  assert.equal(await page.isChecked("#keysToggle"), false);
  await page.click("#routeBtn");
  assert.match(await text(page, "#routeStops"), /Tharkad/i);
  await page.click("#routeClose");

  // Following someone comes back too, and so does the start of the map.
  await page.locator("#nowWhere [data-follow]").first().click();
  await page.keyboard.press("Home");
  await reopen(page);
  assert.equal(await text(page, "#nowStep"), "START");
  assert.match(await text(page, "#followText"), /^Following /i);
});

test("a chapter link wins over the saved place, and only looking doesn't replace it", async (t) => {
  const page = await open(t);
  await page.keyboard.press("ArrowLeft");
  const mine = await savedPlace(page);
  assert.equal(await text(page, "#nowStep"), `CH ${mine.ch}`);
  await reopen(page, "#40");
  assert.equal(await text(page, "#nowStep"), "CH 40");
  await reopen(page);
  assert.equal(await text(page, "#nowStep"), `CH ${mine.ch}`);
  // Moving on from the link does.
  await reopen(page, "#40");
  await page.keyboard.press("ArrowRight");
  await reopen(page);
  assert.equal(await text(page, "#nowStep"), "CH 41");
});

test("Reset in Help forgets the place and settings but keeps the spoiler guard", async (t) => {
  const page = await open(t, "#40");
  await page.evaluate(() => localStorage.setItem("aywdis.readTo", "50"));
  await page.keyboard.press("ArrowRight");
  await page.locator("#nowWhere [data-trail]").nth(1).click();
  await page.click('[data-scope="all"]');
  await page.click("#helpBtn");
  await page.click('#helpNav [data-page="save"]');
  const reset = page.locator("#resetBtn");
  await reset.click();
  assert.match(await reset.innerText(), /again/i, "asks first");
  await page.focus("#helpNext");
  assert.match(await reset.innerText(), /reset the map/i, "and takes it back");
  assert.equal((await savedPlace(page)).ch, 41);
  await reset.click();
  await Promise.all([page.waitForEvent("load"), reset.click()]);
  await page.waitForFunction(() => window.mapReady === true);
  assert.equal(await text(page, "#nowStep"), `CH ${LAST}`);
  assert.ok(await page.locator("#help").isHidden());
  assert.deepEqual(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("aywdis.") && localStorage.getItem(k) !== "0").sort()), ["aywdis.helpSeen", "aywdis.readTo"], "only the grid, written as off");
});

test("on a phone the map comes back to the same place, with the sitrep folded", async (t) => {
  const page = await open(t, "", { phone: true });
  await page.click("#sitrepNub");
  await page.click("#prevBtn");
  const chapter = await text(page, "#nowStep");
  await reopen(page);
  assert.equal(await text(page, "#nowStep"), chapter);
  assert.ok(await page.locator("#sitrepNub").isVisible());
});

test("the saved place never opens past the spoiler guard", async (t) => {
  const page = await open(t, "#60");
  await page.keyboard.press("ArrowRight");
  await page.addInitScript(() => localStorage.setItem("aywdis.readTo", "42"));
  await reopen(page);
  assert.equal(await text(page, "#nowStep"), "CH 42");
});

const addStop = async (page, name) => { await page.fill("#routeIn", name); await page.keyboard.press("Enter"); };
test("Route plans a trip jump by jump and draws it", async (t) => {
  const page = await open(t, "#81");
  const asked = () => page.evaluate(() => performance.getEntriesByType("resource").filter((e) => e.name.includes("data/stars.json")).map((e) => e.name));
  assert.deepEqual(await asked(), [], "the extra stars wait until they're needed");
  await page.click("#routeBtn");
  assert.ok(await page.locator("#routeBar").isVisible());
  await addStop(page, "Tharkad");
  assert.match(await text(page, "#routeSum"), /pick where to go/);
  await addStop(page, "Terra");
  await page.waitForFunction(() => /\d+ jumps/.test(document.getElementById("routeSum").textContent));
  assert.match((await asked())[0], /\?v=[0-9a-f]{8}$/);
  // Every jump named: one star fewer on the way than there are jumps.
  const jumps = parseInt(await text(page, "#routeSum"));
  const via = await page.locator(".r-leg p").first().innerText();
  assert.equal(via.split(",").length, jumps - 1, via);
  assert.ok(jumps > Math.ceil(262 / 30), `${jumps} jumps, more than the straight line divided by 30`);
  // The line is on the map.
  const cyan = () => page.evaluate(() => {
    const c = document.getElementById("map"), { data } = c.getContext("2d").getImageData(0, 0, c.width, c.height);
    let n = 0;
    for (let k = 0; k < data.length; k += 4) if (data[k] === 0 && data[k + 1] === 229 && data[k + 2] === 255) n++;
    return n;
  });
  await page.waitForTimeout(1000); // the map glides to the route
  assert.ok(await cyan() > 300, "the path is drawn");
  // A third stop, then reorder and remove.
  await addStop(page, "Luthien");
  assert.equal(await page.locator(".r-leg").count(), 2);
  assert.ok(parseInt(await text(page, "#routeSum")) > jumps);
  await page.click('[data-up="2"]');
  assert.deepEqual(await page.locator("#routeStops button.r-name").allInnerTexts(), ["THARKAD", "LUTHIEN", "TERRA"]);
  await page.click('[data-del="1"]');
  assert.equal(parseInt(await text(page, "#routeSum")), jumps);
  // Comparing takes over; Route comes back with its stops; Esc closes it.
  await page.click("#compareBtn");
  assert.ok(await page.locator("#routeBar").isHidden());
  await page.click("#routeBtn");
  assert.ok(await page.locator("#compareBar").isHidden());
  assert.equal(await page.locator(".r-stop").count(), 2);
  await page.keyboard.press("Escape");
  assert.ok(await page.locator("#routeBar").isHidden());
  assert.equal(await page.locator("#routeBtn").getAttribute("aria-pressed"), "false");
  await page.waitForTimeout(200);
  assert.equal(await cyan(), 0, "the path goes with it");
});

test("clicking worlds on the map adds them to the route, and a world's card can start one", async (t) => {
  const page = await open(t, "#81");
  await page.fill("#searchIn", "New Avalon");
  await page.keyboard.press("Enter");
  await page.locator("#worldCard").waitFor();
  assert.equal(await text(page, "#wcRoute"), "ROUTE FROM HERE");
  await page.click("#wcRoute");
  assert.ok(await page.locator("#worldCard").isHidden());
  assert.deepEqual(await page.locator("#routeStops button.r-name").allInnerTexts(), ["NEW AVALON"]);
  await page.waitForTimeout(1000);
  // Click around the middle of the map until a world is hit.
  for (let n = 0; n < 12 && await page.locator(".r-stop").count() < 2; n++) await page.mouse.click(700 + n * 23, 420 + (n % 3) * 31);
  assert.equal(await page.locator(".r-stop").count(), 2, "a click on a world adds it");
  assert.ok(await page.locator("#worldCard").isHidden(), "and doesn't open its card");
});

test("the map buttons stay clear of the sitrep on small laptops", async (t) => {
  const page = await open(t, "#40");
  for (const width of [1440, 1280, 1200, 1024, 900]) {
    await page.setViewportSize({ width, height: 720 });
    await page.reload();
    await page.waitForFunction(() => window.mapReady === true);
    const [ctl, sit] = await page.evaluate(() => [document.querySelector(".mapctl").getBoundingClientRect().right, document.getElementById("sitrep").getBoundingClientRect().left]);
    assert.ok(ctl <= sit, `at ${width} px the buttons end at ${ctl}, the sitrep starts at ${sit}`);
  }
});

// How many times the map canvas is redrawn in 2 seconds with nobody touching it.
async function idleRedraws(page) {
  await page.evaluate(() => {
    window.__draws = 0;
    const orig = CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage = function (...a) { if (this.canvas.id === "map") window.__draws++; return orig.apply(this, a); };
  });
  await page.waitForTimeout(800); // let the opening glide and redraws settle
  await page.evaluate(() => { window.__draws = 0; });
  await page.waitForTimeout(2000);
  return page.evaluate(() => window.__draws);
}

test("an idle map redraws about 15 times a second", async (t) => {
  const page = await open(t, "#40");
  const n = await idleRedraws(page);
  assert.ok(n >= 15 && n <= 40, `${n} redraws in 2 s`);
});

test("with reduced motion an idle map doesn't redraw at all", async (t) => {
  const page = await open(t, "#40", { reducedMotion: "reduce" });
  assert.equal(await idleRedraws(page), 0);
  // A highlight still shows: hovering a world draws its ring.
  await page.evaluate(() => { window.__draws = 0; });
  await page.mouse.move(720, 450);
  await page.mouse.move(724, 452);
  await page.waitForTimeout(300);
  assert.ok(await page.evaluate(() => window.__draws) <= 6, "a hover draws a frame or two, not a stream");
});
