// Unit tests for site/model.js, on small made-up inputs. Run: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  HIDDEN, disp, nameIndex, buildWaves, computeTimeline, keystoneEntries, keysAt, chapterNum, chapterAt, limitIndex,
  stepForHash, clip, makeNear, buildGeometry, sharedEdges, worldStory, worldHistoryAt, areaOwnerOf, chainLines, cellBounds, cellInBox, batchCells, unionBounds,
  boxesMeet, buildTrackers, steadyViews, heldCounts, boxAround, fitBox, fmtDate, esc, normS, matchWorlds, hexRgb, blendOver,
} from "../site/model.js";

test("disp drops an alias in brackets", () => {
  assert.equal(disp("Star's End (Novo Cressidas)"), "Star's End");
  assert.equal(disp("Tukayyid"), "Tukayyid");
  assert.equal(disp("New Avalon "), "New Avalon ");
});

test("nameIndex finds full and short names; a full name wins a clash", () => {
  const m = nameIndex([{ n: "Alpha (Old)" }, { n: "Beta" }, { n: "Alpha" }]);
  assert.equal(m.get("Alpha (Old)"), 0);
  assert.equal(m.get("Beta"), 1);
  assert.equal(m.get("Alpha"), 2);
});

test("buildWaves joins runs of chapters with the same wave", () => {
  const w = buildWaves([{ wave: "W1" }, { wave: "W1" }, {}, { wave: "W1" }, { wave: "W2" }, { wave: "W2" }]);
  assert.deepEqual(w, [{ label: "W1", a: 0, b: 1 }, { label: "W1", a: 3, b: 3 }, { label: "W2", a: 4, b: 5 }]);
  assert.deepEqual(buildWaves([]), []);
});

test("computeTimeline: owners, fights and history per step", () => {
  const byName = new Map([["A", 0], ["B", 1], ["C", 2]]);
  const steps = [
    { events: [{ type: "contested", world: "A", by: "CW" }, { type: "taken", world: "B", by: "CW" }] },
    { events: [{ type: "taken", world: "A", by: "CW" }, { type: "defended", world: "C", by: "CJF" }] },
    { date: "3052-01-01", transfers: [{ world: "B", to: "FRR", note: "treaty" }] },
    { events: [{ type: "retaken", world: "A", by: "FC" }, { type: "taken", world: "Nowhere", by: "CW" }] },
  ];
  const warned = [];
  const { ownersByStep, contestedByStep, worldEvents } = computeTimeline(["FC", "FRR", "DC"], steps, byName, (m) => warned.push(m));
  assert.equal(ownersByStep.length, steps.length + 1);
  assert.deepEqual(ownersByStep[0], ["FC", "FRR", "DC"]);
  assert.deepEqual(ownersByStep[1], ["FC", "CW", "DC"]);
  assert.deepEqual([...contestedByStep[1]], [[0, "CW"]]);
  assert.deepEqual(ownersByStep[2], ["CW", "CW", "DC"]);
  assert.equal(contestedByStep[2].size, 0, "taking a contested world ends the fight");
  assert.deepEqual(ownersByStep[3], ["CW", "FRR", "DC"]);
  assert.deepEqual(ownersByStep[4], ["FC", "FRR", "DC"]);
  assert.deepEqual(warned, ["Unknown world in timeline: Nowhere"]);
  // The start list isn't changed.
  assert.deepEqual(ownersByStep[0], ["FC", "FRR", "DC"]);
  const histB = worldEvents.get(1);
  assert.equal(histB.length, 2);
  assert.deepEqual(histB[1], { step: 2, ev: { type: "transfer", date: "3052-01-01", world: "B", by: "FRR", from: "CW", note: "treaty", i: 1 } });
  assert.equal(steps[0].events[0].i, 0, "events learn their world index");
});

test("worldStory collects the plot points tied to each world", () => {
  const byName = new Map([["A", 0], ["B (Old)", 1], ["B", 1]]);
  const steps = [
    { plot: ["No world here.", { text: "At A.", world: "A" }, { text: "Nowhere.", world: "Lost" }] },
    { plot: [{ text: "At B.", world: "B (Old)", tracker: "kat" }, { text: "A again.", world: "A" }] },
    {},
  ];
  const s = worldStory(steps, byName);
  assert.deepEqual(s.get(0), [{ step: 0, text: "At A.", tracker: undefined }, { step: 1, text: "A again.", tracker: undefined }]);
  assert.deepEqual(s.get(1), [{ step: 1, text: "At B.", tracker: "kat" }]);
  assert.equal(s.size, 2, "plot points without a known world are left out");
});

test("worldHistoryAt merges events and story lines in step order, events first, up to now", () => {
  const events = [{ step: 1, ev: { type: "taken" } }, { step: 3, ev: { type: "retaken" } }];
  const story = [{ step: 0, text: "s0" }, { step: 1, text: "s1" }, { step: 4, text: "s4" }];
  const at = (cur) => worldHistoryAt(events, story, cur).map((h) => (h.ev ? `e${h.step}` : h.text));
  assert.deepEqual(at(9), ["s0", "e1", "s1", "e3", "s4"]);
  assert.deepEqual(at(1), ["s0", "e1", "s1"], "nothing past the chapter on screen");
  assert.deepEqual(at(-1), []);
  assert.deepEqual(worldHistoryAt(undefined, undefined, 5), []);
});

test("keysAt picks the entries for a chapter, both ends included", () => {
  const byName = new Map([["A", 0], ["B", 1]]);
  const warned = [];
  const entries = keystoneEntries([
    { world: "A", tier: "rare", until: 10 },
    { world: "A", tier: "critical", from: 11 },
    { world: "B", tier: "useful", from: 5, until: 5 },
    { world: "Gone" },
  ], byName, (m) => warned.push(m));
  assert.equal(entries.length, 3);
  assert.deepEqual(warned, ["Unknown keystone world: Gone"]);
  assert.equal(keysAt(entries, 10).get(0).tier, "rare");
  assert.equal(keysAt(entries, 11).get(0).tier, "critical");
  assert.equal(keysAt(entries, 5).get(1).tier, "useful");
  assert.equal(keysAt(entries, 4).has(1), false);
  assert.equal(keysAt(entries, 6).has(1), false);
  assert.equal(keystoneEntries(undefined, byName).length, 0);
});

test("chapter numbers, the spoiler limit and #links", () => {
  const steps = [{ chapter: 10 }, { chapter: 11 }, { chapter: 13 }];
  assert.equal(chapterNum(steps, 1), 11);
  assert.equal(chapterNum([{}, {}], 1), 2, "steps without a chapter count from 1");
  assert.equal(chapterAt(steps, -1), 9);
  assert.equal(chapterAt(steps, 2), 13);
  assert.equal(chapterAt([], -1), 0);
  assert.equal(limitIndex(steps, null), 2);
  assert.equal(limitIndex(steps, "all"), 2);
  assert.equal(limitIndex(steps, "0"), -1);
  assert.equal(limitIndex(steps, "9"), -1);
  assert.equal(limitIndex(steps, "10"), 0);
  assert.equal(limitIndex(steps, "12"), 1, "a chapter between steps shows up to the one before");
  assert.equal(limitIndex(steps, "500"), 2);
  assert.equal(limitIndex(steps, "nonsense"), -1, "a value we didn't write unlocks nothing");
  assert.equal(stepForHash(steps, "#11"), 1);
  assert.equal(stepForHash(steps, "13"), 2);
  assert.equal(stepForHash(steps, "#12"), -1);
  assert.equal(stepForHash(steps, ""), null);
  assert.equal(stepForHash(steps, "#abc"), null);
});

test("clip keeps the part of a polygon on the near side of a line and tags the cut", () => {
  // Unit square, cut by x <= 0.5.
  const [ox, oy, ot] = clip([0, 1, 1, 0], [0, 0, 1, 1], [-1, -1, -1, -1], 1, 0, 0.5, 7);
  assert.deepEqual(ox, [0, 0.5, 0.5, 0]);
  assert.deepEqual(oy, [0, 0, 1, 1]);
  assert.deepEqual(ot, [-1, 7, -1, -1]);
  // A line that misses keeps everything; one past the far side drops everything.
  assert.equal(clip([0, 1, 1, 0], [0, 0, 1, 1], [1, 2, 3, 4], 1, 0, 5, 9)[0].length, 4);
  assert.equal(clip([0, 1, 1, 0], [0, 0, 1, 1], [1, 2, 3, 4], 1, 0, -5, 9)[0].length, 0);
});

test("makeNear visits every world within one grid cell", () => {
  const SX = [0, 5, 14, 100, -9], SY = [0, 5, 0, 100, -9];
  const near = makeNear(SX, SY, 10);
  const got = [];
  near(0, 0, (j) => got.push(j));
  assert.deepEqual(got.sort(), [0, 1, 2, 4]);
});

// Three worlds in a row, one Clan, plus a story world that starts hidden.
function tinyMap() {
  const positions = [{ x: 0, y: 0 }, { x: 40, y: 0 }, { x: 80, y: 0 }, { x: 52, y: 10 }, { x: 900, y: 900 }];
  const start = ["FC", "FC", "CW", "UND", "ABN"];
  const later = ["FC", "CW", "CW", "CW", "ABN"];
  const geo = buildGeometry(positions, start, [start, later], (c) => c?.startsWith("C") && c !== "CC");
  return { positions, start, later, geo };
}

test("buildGeometry: active worlds, radii, pockets and story hosts", () => {
  const { geo } = tinyMap();
  assert.deepEqual([...geo.active], [1, 1, 1, 1, 0], "a world nobody ever holds gets no area");
  assert.equal(geo.cells[4].px.length, 0);
  assert.equal(geo.RAD[3], 20, "story worlds keep a small area");
  assert.equal(geo.RAD[0], 32);
  assert.deepEqual([...geo.holding], [0, 0, 1, 1, 0], "Clan start worlds and Clan-first story worlds are pockets");
  assert.equal(geo.storyHost[3], 1, "the nearest neighbour it borders");
  assert.equal(geo.storyHost[0], -1);
  // Every pocket edge faces a world that wasn't a pocket.
  assert.ok(geo.holdingSegs.length > 0);
});

test("buildGeometry: cells hold their own world and tag shared edges on both sides", () => {
  const { positions, geo } = tinyMap();
  const inside = (c, x, y) => {
    let r = false;
    for (let k = 0, j = c.px.length - 1; k < c.px.length; j = k++) {
      if ((c.py[k] > y) !== (c.py[j] > y) && x < ((c.px[j] - c.px[k]) * (y - c.py[k])) / (c.py[j] - c.py[k]) + c.px[k]) r = !r;
    }
    return r;
  };
  positions.forEach((p, i) => {
    if (!geo.active[i]) return;
    assert.ok(inside(geo.cells[i], p.x, p.y), `world ${i} is inside its own cell`);
    positions.forEach((q, j) => { if (j !== i && geo.active[j]) assert.ok(!inside(geo.cells[i], q.x, q.y), `world ${j} is outside cell ${i}`); });
  });
  for (let i = 0; i < 4; i++) for (const j of geo.cells[i].pt) if (j >= 0) assert.ok(geo.cells[j].pt.includes(i), `${i} -> ${j} is shared both ways`);
});

test("sharedEdges keeps a shared tag only where both cells have the edge", () => {
  // A 2x2 square whose right edge was cut against world 1, but world 1's cell only covers the top half of it.
  const cells = [
    { px: [0, 2, 2, 0], py: [0, 0, 2, 2], pt: [-1, 1, -1, -1] },
    { px: [2, 3, 3, 2], py: [1, 1, 2, 2], pt: [-1, -1, -1, 0] },
    { px: [5, 6, 6], py: [0, 0, 1], pt: [3, -1, -1] }, // tagged with a world that has no edge back
    { px: [], py: [], pt: [] },
  ];
  sharedEdges(cells);
  assert.deepEqual(cells[0], { px: [0, 2, 2, 2, 0], py: [0, 0, 1, 2, 2], pt: [-1, -1, 1, -1, -1] });
  assert.deepEqual(cells[1].pt, [-1, -1, -1, 0]);
  assert.deepEqual(cells[2].pt, [-1, -1, -1]);
});

test("buildGeometry: a big circle cut against a small one that doesn't reach the cut faces empty space", () => {
  // World 1 is a story world (20 ly circle) 46 ly away: world 0's 32 ly circle is cut at x = 23,
  // which world 1's circle doesn't reach, so the cut is an outer edge on both sides.
  const g = buildGeometry([{ x: 0, y: 0 }, { x: 46, y: 0 }], ["FC", "UND"], [["FC", "UND"], ["FC", "FC"]], () => false);
  assert.ok(g.RAD[0] === 32 && g.RAD[1] === 20);
  assert.ok(Math.max(...g.cells[0].px) < 23.001, "world 0 is cut");
  assert.ok(!g.cells[0].pt.includes(1) && !g.cells[1].pt.includes(0));
  const g2 = buildGeometry([{ x: 0, y: 0 }, { x: 50, y: 0 }], ["FC", "FC"], [["FC", "FC"]], () => false);
  assert.ok(g2.cells[0].pt.includes(1) && g2.cells[1].pt.includes(0));
});

test("buildGeometry: two worlds on one spot leave the area to the first", () => {
  const g = buildGeometry([{ x: 0, y: 0 }, { x: 0, y: 0 }], ["FC", "FC"], [["FC", "FC"]], () => false);
  assert.ok(g.cells[0].px.length > 0);
  assert.equal(g.cells[1].px.length, 0);
});

test("areaOwnerOf shows a hidden story world in its host's colour", () => {
  const { start, later, geo } = tinyMap();
  assert.equal(areaOwnerOf(geo.storyHost, start, 3), "FC");
  assert.equal(areaOwnerOf(geo.storyHost, later, 3), "CW");
  assert.equal(areaOwnerOf(geo.storyHost, start, 4), "ABN", "hidden worlds without a host stay hidden");
  assert.ok(HIDDEN.has("ABN"));
});

const segCount = (lines) => lines.reduce((n, l) => n + l.length - 1, 0);
test("chainLines joins touching segments into lines and keeps every segment", () => {
  // An open path of three segments, given out of order and some reversed, plus a separate closed triangle.
  const segs = [[1, 0, 2, 0], [0, 0, 1, 0], [3, 0, 2, 0], [10, 10, 11, 10], [11, 10, 10, 11], [10, 11, 10, 10]];
  const lines = chainLines(segs);
  assert.equal(lines.length, 2);
  assert.equal(segCount(lines), segs.length);
  const open = lines.find((l) => l.some(([x]) => x === 3));
  const ends = [open[0], open[open.length - 1]].map(([x]) => x).sort();
  assert.deepEqual(ends, [0, 3], "an open line runs end to end");
  const loop = lines.find((l) => l !== open);
  assert.deepEqual(loop[0], loop[loop.length - 1], "a ring closes on itself");
  assert.deepEqual(chainLines([]), []);
});

test("chainLines treats points within 0.005 as the same", () => {
  const lines = chainLines([[0, 0, 1, 1], [1.001, 0.999, 2, 2]]);
  assert.equal(lines.length, 1);
});

test("cellBounds and cellInBox", () => {
  const b = cellBounds([{ px: [0, 10, 10], py: [0, 0, 5] }, { px: [], py: [] }]);
  assert.deepEqual([...b.slice(0, 4)].map((v) => v + 0), [0, -5, 10, 0], "y is flipped for the canvas");
  assert.ok(cellInBox(b, 0, 5, -1, 20, 20));
  assert.ok(!cellInBox(b, 0, 11, -10, 20, 20));
  assert.ok(!cellInBox(b, 1, -1e9, -1e9, 1e9, 1e9), "empty cells are never on screen");
});

test("batchCells: every world exactly once, small batches, near each other", () => {
  const SX = [], SY = [], idx = [];
  for (let i = 0; i < 500; i++) { SX.push((i * 37) % 1000); SY.push((i * 91) % 800); idx.push(i); }
  const batches = batchCells(idx, SX, SY, 64);
  assert.ok(batches.every((b) => b.length > 0 && b.length <= 64));
  assert.deepEqual(batches.flat().sort((a, b) => a - b), idx);
  assert.deepEqual(batchCells([], SX, SY), []);
  // Batches follow map rows: each one spans much less than the whole map from top to bottom.
  const spans = batches.map((b) => Math.max(...b.map((i) => SY[i])) - Math.min(...b.map((i) => SY[i])));
  assert.ok(Math.max(...spans) < 400, `batch heights ${spans}`);
});

test("unionBounds and boxesMeet", () => {
  const b = cellBounds([{ px: [0, 1], py: [0, 1] }, { px: [5, 6], py: [5, 6] }, { px: [], py: [] }]);
  assert.deepEqual(unionBounds(b, [0, 1, 2]).map((v) => v + 0), [0, -6, 6, 0]); // + 0 turns -0 into 0
  assert.ok(boxesMeet([0, 0, 1, 1], [1, 1, 2, 2]), "touching counts");
  assert.ok(!boxesMeet([0, 0, 1, 1], [1.1, 0, 2, 1]));
  assert.ok(!boxesMeet(unionBounds(b, [2]), [-1e9, -1e9, 1e9, 1e9]), "an empty batch is never on screen");
});

test("heldCounts skips hidden owners, Clan space and far worlds", () => {
  const own = ["FC", "FC", "CW", "UND", "CW"];
  const SX = [0, 10, 20, 30, 2000], SY = [0, 0, 0, 0, 0];
  const held = heldCounts(own, SX, SY, [0, 0, 0, 0, 0], 1000);
  assert.deepEqual([...held], [["FC", 2], ["CW", 1]]);
  assert.deepEqual([...heldCounts(own, SX, SY, [0, 0, 1, 0, 0], 1000)], [["FC", 2]]);
});

test("boxAround and fitBox", () => {
  assert.equal(boxAround([], [], []), null);
  const [x0, y0, x1, y1] = boxAround([0], [100], [50]);
  assert.ok(x1 - x0 >= 260 && y1 - y0 >= 180, "a single world gets room around it");
  assert.equal((x0 + x1) / 2, 100);
  assert.equal((y0 + y1) / 2, 50);
  const v = fitBox(0, 0, 200, 100, 400, 400);
  assert.deepEqual(v, { k: 2, cx: 100, cy: 50 });
});

test("fmtDate spells dates out and survives odd input", () => {
  assert.equal(fmtDate("3052-06-15"), "15 June 3052");
  assert.equal(fmtDate("3050-01-01"), "1 January 3050");
  assert.equal(fmtDate(""), "");
  assert.equal(fmtDate(undefined), "");
  assert.equal(fmtDate("3052"), "3052", "a date it can't read comes back as it is, not 'undefined'");
  assert.equal(fmtDate("3052-13-01"), "3052-13-01");
});

test("esc makes text safe in HTML and attributes", () => {
  assert.equal(esc(`<b a="1">Tom & Jerry's</b>`), "&lt;b a=&quot;1&quot;&gt;Tom &amp; Jerry&#39;s&lt;/b&gt;");
  assert.equal(esc(42), "42");
});

test("search: prefix matches first, then anywhere, accents ignored", () => {
  assert.equal(normS("Ét-Rhodes II"), "etrhodes ii");
  const names = ["Port Moseby", "Rasalhague", "Alshain", "Moseby Prime", "Hidden"];
  const entries = names.map((n, i) => [i, normS(n), normS(n)]);
  assert.deepEqual(matchWorlds("mos", entries, names), [3, 0]);
  assert.deepEqual(matchWorlds("  ", entries, names), []);
  assert.deepEqual(matchWorlds("hid", entries, names, { skip: (i) => i === 4 }), []);
  assert.deepEqual(matchWorlds("a", entries, names, { max: 2 }).length, 2);
  // rank orders within a group before the name does.
  assert.deepEqual(matchWorlds("mos", entries, names, { rank: (i) => (i === 0 ? 0 : 1) }), [3, 0], "prefix matches still come first");
  assert.deepEqual(matchWorlds("s", entries, names, { rank: (i) => (i === 2 ? 0 : 1) }), [2, 3, 0, 1], "rank first, then the name");
});

test("buildTrackers: ids, labels, colours and routes in story order", () => {
  const byName = new Map([["A", 0], ["B", 1]]);
  const warned = [];
  const tl = {
    trackers: [{ id: "kat", name: "KaTanya", short: "Kat" }, { name: "Victor", color: "#123456" }],
    start: { moves: [{ world: "A" }] },
    steps: [{ moves: [{ world: "B", who: "t1" }, { world: "Lost", who: "kat" }] }, { moves: [{ world: "A", who: "nobody" }] }],
  };
  const { trackers, routes, whoOf } = buildTrackers(tl, byName, ["#aaaaaa", "#bbbbbb"], (m) => warned.push(m));
  assert.deepEqual(trackers, [
    { id: "kat", name: "KaTanya", label: "Kat", color: "#aaaaaa" },
    { id: "t1", name: "Victor", label: "Victor", color: "#123456" },
  ]);
  assert.deepEqual(routes.get("kat").map((m) => [m.i, m.step]), [[0, -1], [0, 1]], "no 'who' or an unknown one means the first");
  assert.deepEqual(routes.get("t1").map((m) => [m.i, m.step]), [[1, 0]]);
  assert.deepEqual(warned, ["Unknown tracker world: Lost"]);
  assert.equal(whoOf(undefined).id, "kat");
  // The older single-tracker form.
  const old = buildTrackers({ tracker: { name: "Solo" }, steps: [] }, byName, ["#cccccc"]);
  assert.deepEqual(old.trackers, [{ id: "main", name: "Solo", label: "Solo", color: "#cccccc" }]);
  assert.equal(buildTrackers({ steps: [] }, byName, []).trackers.length, 0);
});

test("steadyViews keeps the camera still for small moves", () => {
  const a = { k: 1, cx: 0, cy: 0 };
  // Fits inside the last view and zooms in less than 1.6 times: hold.
  assert.deepEqual(steadyViews([a, { k: 1.2, cx: 10, cy: 0 }], 400, 300)[1], a);
  // Zooms in a lot: move.
  assert.deepEqual(steadyViews([a, { k: 2, cx: 0, cy: 0 }], 400, 300)[1], { k: 2, cx: 0, cy: 0 });
  // Pokes out of the last view: move.
  assert.deepEqual(steadyViews([a, { k: 1.2, cx: 150, cy: 0 }], 400, 300)[1], { k: 1.2, cx: 150, cy: 0 });
  // Holding carries on through a run of small moves.
  const v = steadyViews([a, { k: 1.1, cx: 5, cy: 0 }, { k: 1.2, cx: 10, cy: 0 }], 400, 300);
  assert.ok(v.every((x) => x === a));
  assert.deepEqual(steadyViews([], 400, 300), []);
});

test("hexRgb and blendOver", () => {
  assert.deepEqual(hexRgb("#f5c518"), [245, 197, 24]);
  assert.equal(blendOver("#ffffff", 1, "#000000"), "rgb(255,255,255)");
  assert.equal(blendOver("#ffffff", 0, "#102030"), "rgb(16,32,48)");
  assert.equal(blendOver("#f5c518", 0.9, "#080b10"), "rgb(221,178,23)");
});
