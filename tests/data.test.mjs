// Checks on the real map data (site/data), run through the same code the site uses (site/model.js).
// Run: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  HIDDEN, nameIndex, computeTimeline, keystoneEntries, keysAt, chapterNum, limitIndex, stepForHash, buildGeometry,
  areaOwnerOf, chainLines, cellBounds, batchCells, fmtDate, disp, buildTrackers, worldStory, jumpNet, jumpPath,
} from "../site/model.js";

const read = (f) => JSON.parse(fs.readFileSync(new URL(`../site/data/${f}`, import.meta.url), "utf8"));
const systems = read("systems.json");
const factions = read("factions.json");
const timeline = read("timeline.json");
const keystones = read("keystones.json");
const steps = timeline.steps;
const byName = nameIndex(systems);
const isClan = (c) => (factions[c]?.tags || []).includes("CLAN");
const startOwner = systems.map((s) => s.o);
const warnings = [];
const { ownersByStep, contestedByStep, worldEvents } = computeTimeline(startOwner, structuredClone(steps), byName, (m) => warnings.push(m));
const geo = buildGeometry(systems, startOwner, ownersByStep, isClan);
const { SX, SY, active, cells, holding, holdingSegs, storyHost, clanSpace } = geo;
const N = systems.length;
const idx = (n) => { const i = byName.get(n); assert.notEqual(i, undefined, `${n} is on the map`); return i; };
const stepOf = (ch) => { const si = steps.findIndex((st, k) => chapterNum(steps, k) === ch); assert.ok(si >= 0, `chapter ${ch} exists`); return si; };
const ownerAfter = (ch, n) => ownersByStep[stepOf(ch) + 1][idx(n)];

test("every world the timeline names is on the map", () => {
  assert.deepEqual(warnings, []);
  assert.deepEqual(keystoneEntries(keystones.worlds, byName, (m) => warnings.push(m)).length, keystones.worlds.length);
});

test("world names and positions are unique", () => {
  assert.equal(new Set(systems.map((s) => s.n)).size, N);
  const spots = new Map();
  for (const s of systems) {
    const k = `${s.x},${s.y}`;
    assert.ok(!spots.has(k), `${s.n} and ${spots.get(k)} share a spot`);
    spots.set(k, s.n);
  }
});

test("the timeline never names a world by a short name two worlds share", () => {
  // MegaMek has e.g. "Alphard (FWL)" and "Alphard (MH)"; plain "Alphard" would silently mean the first.
  const count = new Map();
  for (const s of systems) count.set(disp(s.n), (count.get(disp(s.n)) || 0) + 1);
  const ambiguous = (w) => typeof w === "string" && !systems.some((s) => s.n === w) && count.get(w) > 1;
  const used = [];
  const visit = (v) => {
    if (Array.isArray(v)) v.forEach(visit);
    else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) (k === "world" ? used.push(x) : k === "worlds" && Array.isArray(x) ? used.push(...x) : visit(x));
  };
  visit(timeline);
  visit(keystones);
  assert.ok(used.length > 100);
  assert.deepEqual(used.filter(ambiguous), []);
});

test("every owner the map can show has a faction entry", () => {
  const codes = new Set(ownersByStep.flat());
  for (const st of steps) for (const ev of st.events || []) if (ev.by) codes.add(ev.by);
  for (const c of codes) if (!HIDDEN.has(c)) assert.ok(factions[c] || c === "IND", `faction ${c}`);
});

test("chapters are numbered in order, each once, and every #link finds its step", () => {
  let last = -Infinity;
  steps.forEach((st, si) => {
    const ch = chapterNum(steps, si);
    assert.ok(ch > last, `chapter ${ch} after ${last}`);
    last = ch;
    assert.equal(stepForHash(steps, `#${ch}`), si);
    assert.equal(limitIndex(steps, String(ch)), si);
    assert.notEqual(fmtDate(st.date), st.date, `step ${si} has a readable date`);
  });
});

test("dates never go backwards", () => {
  let last = timeline.start?.date || "";
  for (const st of steps) { assert.ok(st.date >= last, `${st.date} after ${last}`); last = st.date; }
});

test("contested worlds: the attacker isn't already the owner", () => {
  contestedByStep.forEach((fight, s) => {
    for (const [i, by] of fight) assert.notEqual(ownersByStep[s][i], by, `${systems[i].n} at step ${s - 1}`);
  });
});

test("every active world has a territory cell that holds it", () => {
  const inside = (c, x, y) => {
    let r = false;
    for (let k = 0, j = c.px.length - 1; k < c.px.length; j = k++) {
      if ((c.py[k] > y) !== (c.py[j] > y) && x < ((c.px[j] - c.px[k]) * (y - c.py[k])) / (c.py[j] - c.py[k]) + c.px[k]) r = !r;
    }
    return r;
  };
  for (let i = 0; i < N; i++) {
    if (!active[i]) continue;
    assert.ok(cells[i].px.length >= 3, `${systems[i].n} has an area`);
    assert.ok(inside(cells[i], SX[i], SY[i]), `${systems[i].n} sits inside its area`);
  }
});

test("shared edges are shared both ways, so no border line runs through one realm", () => {
  // drawBase draws a border on any edge whose neighbour tag is -1 or another owner. If world a
  // tags an edge with b but b's matching edge says -1, a line shows between two worlds of one realm.
  const bad = [];
  for (let i = 0; i < N; i++) for (const j of new Set(cells[i].pt)) if (j >= 0 && !cells[j].pt.includes(i)) bad.push(`${systems[i].n} -> ${systems[j].n}`);
  assert.deepEqual(bad, []);
});

test("neighbouring cells don't overlap", () => {
  // Each shared edge lies on the bisector, so the two cells meet on a line.
  for (let i = 0; i < N; i++) {
    const { px, py, pt } = cells[i];
    for (let k = 0; k < px.length; k++) {
      const j = pt[k];
      if (j < 0) continue;
      const k2 = (k + 1) % px.length;
      for (const [x, y] of [[px[k], py[k]], [px[k2], py[k2]]]) {
        const di = Math.hypot(x - SX[i], y - SY[i]), dj = Math.hypot(x - SX[j], y - SY[j]);
        assert.ok(Math.abs(di - dj) < 1e-6, `${systems[i].n}/${systems[j].n} edge on the bisector`);
      }
    }
  }
});

test("the old Clan border: chained into lines that use every edge once", () => {
  assert.ok(holdingSegs.length > 10);
  const lines = chainLines(holdingSegs);
  assert.equal(lines.reduce((n, l) => n + l.length - 1, 0), holdingSegs.length);
  // Short pieces mean the dashes restart often; the pockets' edges should join up into a few long lines.
  assert.ok(lines.length <= holdingSegs.length / 4, `${lines.length} lines for ${holdingSegs.length} edges`);
});

test("pockets: Clan worlds at the start, plus Zertarum", () => {
  for (let i = 0; i < N; i++) if (isClan(startOwner[i])) assert.equal(holding[i], 1, systems[i].n);
  assert.equal(holding[idx("Zertarum")], 1);
  assert.equal(holding[idx("Erewhon")], 1, "a Jade Falcon world when the map starts");
  assert.equal(holding[idx("New Avalon")], 0);
  // Clan space is far away and all Clan-held.
  for (let i = 0; i < N; i++) if (clanSpace[i]) assert.ok(isClan(startOwner[i]) && Math.hypot(SX[i], SY[i]) > 560);
});

test("Zertarum: hidden at first, drawn in Erewhon's colour, then the Diamond Sharks'", () => {
  const z = idx("Zertarum"), e = idx("Erewhon");
  assert.equal(startOwner[z], "UND");
  assert.equal(storyHost[z], e);
  assert.equal(areaOwnerOf(storyHost, ownersByStep[0], z), startOwner[e]);
  const last = ownersByStep[ownersByStep.length - 1];
  assert.equal(last[z], "CDS");
  // Only story worlds have a host.
  for (let i = 0; i < N; i++) if (storyHost[i] >= 0) assert.equal(startOwner[i], "UND", systems[i].n);
});

test("story fixes: Star's End starts with Clan Wolf; Circinus falls to the Ice Hellions in ch72", () => {
  assert.equal(startOwner[idx("Star's End")], "CW");
  assert.equal(ownerAfter(71, "Circinus"), "CIR");
  assert.equal(ownerAfter(72, "Circinus"), "CIH");
});

test("worldEvents lists each world's events in step order", () => {
  for (const [i, hist] of worldEvents) {
    for (let n = 1; n < hist.length; n++) assert.ok(hist[n].step >= hist[n - 1].step, systems[i].n);
  }
});

test("keystones: at most one entry per world per chapter", () => {
  const entries = keystoneEntries(keystones.worlds, byName);
  for (let si = 0; si < steps.length; si++) {
    const ch = chapterNum(steps, si);
    const seen = new Set();
    for (const [i, kw] of entries) {
      if ((kw.from ?? -Infinity) <= ch && ch <= (kw.until ?? Infinity)) { assert.ok(!seen.has(i), `${kw.world} twice in chapter ${ch}`); seen.add(i); }
    }
    assert.equal(keysAt(entries, ch).size, seen.size);
  }
});

test("territory batches cover every drawn world once, in small pieces", () => {
  const box = cellBounds(cells);
  for (const o of [ownersByStep[0], ownersByStep[ownersByStep.length - 1]]) {
    const byFaction = new Map();
    for (let i = 0; i < N; i++) {
      const c = areaOwnerOf(storyHost, o, i);
      if (HIDDEN.has(c)) continue;
      if (!byFaction.has(c)) byFaction.set(c, []);
      byFaction.get(c).push(i);
    }
    let total = 0;
    for (const idxs of byFaction.values()) {
      const batches = batchCells(idxs, SX, SY);
      for (const b of batches) { assert.ok(b.length <= 64); total += b.length; }
    }
    assert.equal(total, [...byFaction.values()].reduce((n, l) => n + l.length, 0));
    // Each drawn world has a real box.
    for (const idxs of byFaction.values()) for (const i of idxs) if (active[i]) assert.ok(!Number.isNaN(box[i * 4]), systems[i].n);
  }
});

test("tracked characters: known worlds, and never on a world the map doesn't show yet", () => {
  const warned = [];
  const { trackers, routes } = buildTrackers(timeline, byName, ["#ffffff"], (m) => warned.push(m));
  assert.deepEqual(warned, []);
  assert.ok(trackers.length > 0);
  assert.equal(trackers[0].label, "KaTanya");
  assert.equal(new Set(trackers.map((t) => t.id)).size, trackers.length, "ids are unique");
  for (const [id, route] of routes) {
    for (const m of route) {
      // A marker on a hidden world (Zertarum before the story finds it) would give it away.
      assert.ok(!HIDDEN.has(ownersByStep[m.step + 1][m.i]), `${id} at ${systems[m.i].n} in step ${m.step}`);
    }
  }
});

test("tracked characters have colours of their own", () => {
  const { trackers } = buildTrackers(timeline, byName, ["#ffffff"]);
  const colors = trackers.map((t) => t.color.toLowerCase());
  assert.deepEqual(colors.filter((c, n) => colors.indexOf(c) !== n), [], "two characters share a colour");
  for (const c of colors) assert.match(c, /^#[0-9a-f]{6}$/);
});

test("characters suggested in the thread: Bjorn, Redburn and Morgan Hasek-Davion", () => {
  const { routes } = buildTrackers(timeline, byName, ["#ffffff"]);
  const at = (id, ch) => { const r = routes.get(id).filter((m) => m.step <= stepOf(ch)); return systems[r[r.length - 1]?.i]?.n; };
  assert.equal(at("bjorn", 31), "Utrecht");
  assert.equal(at("bjorn", 95), "Terra");
  assert.equal(at("redburn", 60), "Rasalgethi", "Tomans, then back with Katherine in the same chapter");
  assert.equal(at("redburn", 103), "Tamar");
  assert.equal(at("morgan", 16), "Sudeten");
  assert.equal(at("morgan", 103), "Wotan");
  // Moves are in date order along each route.
  for (const [id, r] of routes) for (let n = 1; n < r.length; n++) assert.ok(r[n].date >= r[n - 1].date, `${id}: ${r[n - 1].date} then ${r[n].date}`);
});

test("story lines on world cards: ComStar's civil war on Terra, Morgan Kell at Colmar", () => {
  const story = worldStory(steps, byName);
  const terra = story.get(idx("Terra")).map((s) => [chapterNum(steps, s.step), s.text]);
  assert.ok(terra.some(([ch, text]) => ch === 39 && /civil war/.test(text)), "ch39: the civil war starts");
  assert.ok(terra.some(([ch, text]) => ch === 40 && /Focht is presumed dead/.test(text)), "ch40: Focht");
  const colmar = story.get(idx("Colmar")).map((s) => [chapterNum(steps, s.step), s.text]);
  assert.ok(colmar.some(([ch, text]) => ch === 47 && /Morgan Kell dies/.test(text)));
});

test("a drawn world always has an area (nothing shows as a dot on empty space)", () => {
  ownersByStep.forEach((o, s) => {
    for (let i = 0; i < N; i++) if (!HIDDEN.has(o[i])) assert.ok(active[i] && cells[i].px.length, `${systems[i].n} at step ${s - 1}`);
  });
});

// ---------- Route planner ----------
const stars = read("stars.json");
const net = jumpNet([...SX, ...stars.map((s) => s[1])], [...SY, ...stars.map((s) => s[2])]);

test("the extra stars are all placed and none repeats a world on the map", () => {
  const names = new Set(systems.map((s) => s.n));
  assert.ok(stars.length > 2000, `${stars.length} stars`);
  assert.deepEqual(stars.filter(([n, x, y]) => !n || !Number.isFinite(x) || !Number.isFinite(y) || names.has(n)), []);
});

test("every world on the map can be reached by jumps, the Clan homeworlds included", () => {
  const seen = new Set([idx("Terra")]);
  for (const a of seen) for (const b of net.from(a)) seen.add(b);
  assert.deepEqual(systems.filter((s, i) => !seen.has(i)).map((s) => s.n), []);
});

test("routes are real: every jump is 30 ly or less, and no route beats the straight line", () => {
  const at = (i) => (i < N ? [SX[i], SY[i]] : stars[i - N].slice(1));
  for (const [a, b] of [["Terra", "Tharkad"], ["Tharkad", "New Avalon"], ["Luthien", "Sian"], ["Icar", "Terra"], ["Terra", "Strana Mechty"], ["Terra", "Alphard (MH)"]]) {
    const [i, j] = [idx(a), idx(b)], r = jumpPath(net, i, j);
    assert.equal(r.path[0], i); assert.equal(r.path.at(-1), j);
    assert.equal(r.jumps, r.path.length - 1);
    for (let n = 1; n < r.path.length; n++) {
      const [p, q] = [at(r.path[n - 1]), at(r.path[n])], d = Math.hypot(p[0] - q[0], p[1] - q[1]);
      assert.ok(d > 0 && d <= 30, `${a} to ${b}: a jump of ${d.toFixed(2)} ly`);
    }
    const straight = Math.hypot(SX[i] - SX[j], SY[i] - SY[j]);
    assert.ok(r.jumps >= Math.ceil(straight / 30) && r.ly >= straight, `${a} to ${b}: ${r.jumps} jumps`);
  }
});
