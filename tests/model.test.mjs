// Unit tests for site/model.js, on small made-up inputs. Run: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  HIDDEN, disp, nameIndex, buildWaves, computeTimeline, keystoneEntries, keysAt, chapterNum, chapterAt, limitIndex, readPlace,
  stepForHash, clip, makeNear, buildGeometry, sharedEdges, worldStory, worldHistoryAt, areaOwnerOf, chainLines, cellBounds, batchCells, unionBounds,
  boxesMeet, buildTrackers, steadyViews, heldCounts, clanArrivals, clanCounts, boxAround, fitBox, fmtDate, esc, normS, matchWorlds, hexRgb, blendOver,
  waveOf, hitsIn, frontWorlds, gifFrontRange, waveJump, playPress, playLabels, waveLabel, placeTags, TAG, feedHeading, sortByDay, clanTally,
  groupHeld, detour, scaleBar, SCALE_STEPS, inFocus, changedHands, gainsBy, journeyLegs, matchCharacters,
  frameDiff, scatterIndex, jumpNet, jumpPath, planRoute, stackBoxes,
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

test("the place a reader left off is read back, and nonsense is ignored", () => {
  const steps = [{ chapter: 10 }, { chapter: 11 }, { chapter: 13 }];
  const view = { cx: 5, cy: -20.5, k: 3 };
  assert.deepEqual(readPlace(steps, JSON.stringify({ ch: 11, view, follow: "kai" })), { step: 1, view, follow: "kai" });
  assert.equal(readPlace(steps, JSON.stringify({ ch: 0, view })).step, -1, "0 is before the invasion");
  assert.equal(readPlace(steps, JSON.stringify({ ch: 12, view })).step, null, "a chapter the map doesn't have");
  assert.equal(readPlace(steps, JSON.stringify({ ch: 10, view: { cx: 1, cy: null, k: 2 } })).view, null);
  assert.equal(readPlace(steps, JSON.stringify({ ch: 10, view: { ...view, k: 0 } })).view, null);
  assert.equal(readPlace(steps, JSON.stringify({ ch: 10, view: { ...view, k: 999 } })).view.k, 30, "zoom stays in range");
  for (const bad of [null, "", "{", "null", "7", "{}", '{"ch":"11"}']) assert.equal(readPlace(steps, bad), null, String(bad));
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

test("cellBounds: each cell's box, y flipped; an empty cell gets no box", () => {
  const b = cellBounds([{ px: [0, 10, 10], py: [0, 0, 5] }, { px: [], py: [] }]);
  assert.deepEqual([...b.slice(0, 4)].map((v) => v + 0), [0, -5, 10, 0], "y is flipped for the canvas");
  assert.ok([...b.slice(4, 8)].every(Number.isNaN), "an empty cell's box is NaN, so it never meets the screen");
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

test("clanCounts splits conquests from all a Clan's worlds, and keeps Clans that lost theirs", () => {
  // World 0 is a homeworld, 1 a Periphery world held from the start; 2 to 4 are the Inner Sphere's.
  const holding = [1, 1, 0, 0, 0], clan = (c) => c.startsWith("C");
  const owners = [["CW", "CJF", "FC", "FC", "FC"], ["CW", "CJF", "CW", "CJF", "FC"], ["CW", "FC", "CW", "FC", "CW"]];
  const at = clanArrivals(owners, clan, holding);
  assert.deepEqual([...at], [["CW", 1], ["CJF", 1]]);
  assert.deepEqual(clanCounts(owners, 0, at, holding), [], "none before the first conquest");
  assert.deepEqual(clanCounts(owners, 1, at, holding), [["CW", 1, 2], ["CJF", 1, 2]]);
  assert.deepEqual(clanCounts(owners, 2, at, holding), [["CW", 2, 3], ["CJF", 0, 0]]);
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

// ---------- Timeline, front and playback ----------
// Six chapters: Wave 1 (steps 0-1), a named pause (2-3), Wave 2 (4-5). Worlds 0-3 sit near
// Terra; world 4 is a Clan homeworld 2000 ly out, which the front never counts.
const TL = [
  { wave: "Wave 1", events: [{ i: 0 }, { i: 4 }] },
  { wave: "Wave 1", events: [{ i: 1 }, { world: "unplaced" }] },
  { interlude: "Summit", events: [] },
  { interlude: "Summit", events: [{ i: 2 }] },
  { wave: "Wave 2", events: [] },
  { wave: "Wave 2", events: [{ i: 3 }] },
];
const TL_W = buildWaves(TL);
const TX = [0, 10, 20, 30, 2000], TY = [0, 0, 0, 0, 0];

test("waveOf finds a step's wave, or null between waves", () => {
  assert.equal(waveOf(TL_W, 1).label, "Wave 1");
  assert.equal(waveOf(TL_W, 2), null);
  assert.equal(waveOf(TL_W, -1), null);
});

test("hitsIn lists Inner Sphere worlds hit, skipping far-off and unplaced ones", () => {
  assert.deepEqual(hitsIn(TL, 0, 1, TX, TY), [0, 1]);
  assert.deepEqual(hitsIn(TL, -5, 0, TX, TY), [0], "a start before 0 is clamped");
  assert.deepEqual(hitsIn(TL, 0, 0, TX, TY, 3000), [0, 4], "a wider radius takes the homeworld too");
});

test("frontWorlds: the wave so far, topped up from earlier chapters to at least 4", () => {
  assert.deepEqual(frontWorlds(TL, TL_W, 1, TX, TY), [0, 1]); // nothing earlier to add
  assert.deepEqual(frontWorlds(TL, TL_W, 5, TX, TY), [3, 2, 1, 0]); // Wave 2's one hit, then back through the pause and Wave 1
  assert.deepEqual(frontWorlds(TL, TL_W, 99, TX, TY), [3, 2, 1, 0], "steps past the end are clamped");
  assert.deepEqual(frontWorlds(TL, TL_W, -1, TX, TY), [0], "before the start: the first chapter");
});

test("gifFrontRange: a whole wave or pause, never past the GIF's end", () => {
  assert.deepEqual(gifFrontRange(TL, TL_W, 0, 5), [0, 1]);
  assert.deepEqual(gifFrontRange(TL, TL_W, 4, 4), [4, 4], "cut at the last chapter");
  assert.deepEqual(gifFrontRange(TL, TL_W, 3, 5), [2, 3], "the named pause");
  assert.deepEqual(gifFrontRange(TL, TL_W, 2, 2), [2, 2]);
  assert.equal(gifFrontRange([{ events: [] }], [], 0, 0), null, "neither wave nor pause");
});

test("waveJump goes to the next or previous wave's start", () => {
  assert.equal(waveJump(TL_W, -1, 5, 1), 0);
  assert.equal(waveJump(TL_W, 0, 5, 1), 4);
  assert.equal(waveJump(TL_W, 4, 5, 1), 5, "past the last wave: the reader's limit");
  assert.equal(waveJump(TL_W, 5, 5, -1), 4);
  assert.equal(waveJump(TL_W, 4, 5, -1), 0);
  assert.equal(waveJump(TL_W, 0, 5, -1), -1, "before the first wave: the start");
});

test("playPress: play, 2x, 3x, then pause", () => {
  let st = { playing: false, speed: 1 };
  const seen = [];
  for (let n = 0; n < 5; n++) { st = playPress(st); seen.push(st.playing ? `${st.speed}x` : "paused"); }
  assert.deepEqual(seen, ["1x", "2x", "3x", "paused", "1x"]);
  assert.deepEqual(playPress({ playing: true, speed: 2 }, 2), { playing: false, speed: 1 }, "a lower top speed");
});

test("playLabels says the speed and what the next press does", () => {
  assert.deepEqual(playLabels({ playing: false, speed: 1 }), { text: "Play", title: "Play (space)", aria: "Play" });
  const two = playLabels({ playing: true, speed: 2 });
  assert.equal(two.text, "2×");
  assert.match(two.title, /tap for 3×/);
  assert.match(two.aria, /Play faster$/);
  const three = playLabels({ playing: true, speed: 3 });
  assert.match(three.title, /tap to pause/);
  assert.match(three.aria, /Pause$/);
});

test("waveLabel: full name, short name, number or nothing, by width", () => {
  assert.equal(waveLabel("Wave 7", "W7", 80), "Wave 7");
  assert.equal(waveLabel("Wave 7", "W7", 30), "W7");
  assert.equal(waveLabel("Wave 7", "W7", 12), "7");
  assert.equal(waveLabel("Wave 7", "W7", 8), "");
  assert.equal(waveLabel("Race for Terra", "", 60), "", "a pause too narrow for its name stays blank");
  assert.equal(waveLabel("Race for Terra", "", 200), "Race for Terra");
});

// ---------- Name tags and the contact log ----------
const overlap = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];

test("placeTags: a lone tag sits just above its diamond", () => {
  const [box] = placeTags([{ x: 100, y: 100, w: 60 }]);
  assert.deepEqual(box, [70, 100 - TAG.above, 130, 100 - TAG.above + TAG.h]);
});

test("placeTags: tags never cover each other or any diamond", () => {
  // A tight cluster, like the front at Lothan: five characters within 20 px.
  const spots = [[200, 200], [205, 210], [212, 196], [190, 215], [200, 200]].map(([x, y]) => ({ x, y, w: 70 }));
  const boxes = placeTags(spots);
  for (let a = 0; a < boxes.length; a++) {
    for (let b = a + 1; b < boxes.length; b++) assert.ok(!overlap(boxes[a], boxes[b]), `tags ${a} and ${b} overlap`);
    for (const { x, y } of spots) assert.ok(!overlap(boxes[a], [x - TAG.diamond, y - TAG.diamond, x + TAG.diamond, y + TAG.diamond]), `tag ${a} covers a diamond`);
  }
});

test("placeTags: a tag blocked above goes just below before stacking up", () => {
  // The second character's diamond sits where the first one's tag would go.
  const [, box] = placeTags([{ x: 100, y: 70, w: 40 }, { x: 100, y: 100, w: 40 }]);
  assert.equal(box[1], 100 + TAG.below);
});

test("feedHeading counts what the log lists, and where", () => {
  assert.equal(feedHeading("step", 3), "Contact log · 3 this chapter");
  assert.equal(feedHeading("step", 0), "Contact log · none this chapter");
  assert.equal(feedHeading("wave", 41, "Wave 8"), "Contact log · 41 in Wave 8");
  assert.equal(feedHeading("all", 261), "Contact log · 261 so far");
});

test("sortByDay: days in order, the busiest Clan first, takes before losses, then by name", () => {
  const ev = (date, by, type, world) => ({ date, by, type, world });
  const evs = [
    ev("3050-04-02", "CW", "taken", "Zeta"),
    ev("3050-04-01", "CJF", "taken", "Beta"),
    ev("3050-04-01", "CW", "retaken", "Alpha"),
    ev("3050-04-01", "CW", "taken", "Gamma"),
    ev("3050-04-01", "CW", "taken", "Delta"),
  ];
  const order = sortByDay(evs, (e) => e.by, (e) => e.world).map((e) => e.world);
  assert.deepEqual(order, ["Zeta", "Delta", "Gamma", "Alpha", "Beta"], "the first day listed stays first");
  assert.equal(evs[0].world, "Zeta", "the input isn't changed");
});

test("clanTally sums a Clan's events, leaving zeros out", () => {
  const t = (type) => ({ type });
  assert.equal(clanTally([t("taken"), t("taken"), t("contested"), t("retaken"), t("defended")]), "2 taken · 1 attacked · 1 lost · 1 repulsed");
  assert.equal(clanTally([t("raided")]), "1 raided");
  assert.equal(clanTally([t("retaken")]), "1 lost");
  assert.equal(clanTally([]), "");
});

test("groupHeld lists Inner Sphere and Clan powers, totals the rest", () => {
  const group = { FC: "is", CW: "clan", OA: "periphery", TC: "periphery", X: "other" };
  const g = groupHeld([["FC", 900], ["CW", 70], ["OA", 30], ["TC", 20], ["X", 4]], (c) => group[c]);
  assert.deepEqual(g, { is: [["FC", 900]], clan: [["CW", 70]], periphery: 50, other: 4 });
});

// ---------- Corridor ribbons ----------
test("detour runs straight when nothing is in the way, and bends around a world that is", () => {
  const SX = [0, 100, 50, 50], SY = [0, 0, 1, 40], active = [true, true, true, true];
  const geo = { SX, SY, active, near: makeNear(SX, SY, 30) };
  // World 2 sits 1 ly off the line from 0 to 100: the ribbon (8 ly wide) must pass it at 4 + 2 ly.
  const pts = detour(0, 1, new Set([0, 1]), 8, geo);
  assert.deepEqual(pts.at(-1), [100, 0], "it still ends at world b");
  assert.ok(pts.length > 1, "it bends");
  const bend = pts[0];
  assert.ok(Math.abs(Math.hypot(bend[0] - 50, bend[1] - 1) - 6) < 1e-9, `bends 6 ly from the world: ${bend}`);
  assert.ok(bend[1] < 1, "on the side the line already passed (below the world)");
  // A corridor's own worlds, and worlds not on the map, are never avoided.
  assert.deepEqual(detour(0, 1, new Set([0, 1, 2]), 8, geo), [[100, 0]]);
  assert.deepEqual(detour(0, 1, new Set([0, 1]), 8, { ...geo, active: [true, true, false, true] }), [[100, 0]]);
});

// ---------- Scale bar ----------
test("scaleBar picks the longest round distance that fits, and counts jumps", () => {
  assert.deepEqual(scaleBar(4, 120), { ly: 30, px: 120, label: "30 ly · 1 jump" });
  assert.deepEqual(scaleBar(1, 120), { ly: 90, px: 90, label: "90 ly · 3 jumps" });
  assert.equal(scaleBar(4.1, 120).label, "20 ly", "30 ly doesn't fit: 20, with no jump count");
  assert.equal(scaleBar(0.15, 120).label, "600 ly · 20 jumps", "zoomed all the way out");
  assert.equal(scaleBar(30, 120).label, "2 ly", "zoomed all the way in");
  assert.equal(scaleBar(500, 120).ly, 1, "never shorter than the shortest step");
  // Across the whole zoom range the bar is never longer than allowed, nor shorter than a third of it.
  for (let k = 0.15; k <= 30; k *= 1.07) {
    const { px } = scaleBar(k, 120);
    assert.ok(px <= 120 && px >= 40, `k=${k.toFixed(2)}: ${px.toFixed(0)} px`);
  }
  assert.deepEqual([...SCALE_STEPS].sort((a, b) => a - b), SCALE_STEPS, "steps in order");
});

test("inFocus lights a picked faction, or every faction in a picked group", () => {
  const groupOf = (c) => ({ CW: "clan", FC: "is", TC: "periphery", MOC: "periphery" })[c] || "other";
  assert.equal(inFocus("CW", "CW", groupOf), true);
  assert.equal(inFocus("FC", "CW", groupOf), false);
  assert.equal(inFocus("TC", "periphery", groupOf), true);
  assert.equal(inFocus("MOC", "periphery", groupOf), true);
  assert.equal(inFocus("CW", "periphery", groupOf), false);
  assert.equal(inFocus("IND", "other", groupOf), true);
  assert.equal(inFocus("CW", null, groupOf), false, "nothing picked: nothing is singled out");
});

test("changedHands finds worlds with a new holder; gainsBy counts them per holder", () => {
  const hidden = [...HIDDEN][0];
  const from = ["FC", "FC", "DC", "FRR", "FRR", hidden];
  const to = ["FC", "CW", "CJF", "CW", "CW", "CW"];
  const idx = changedHands(from, to);
  assert.deepEqual(idx, [1, 2, 3, 4], "unchanged and hidden worlds are left out");
  assert.deepEqual(gainsBy(idx, to), [["CW", 3], ["CJF", 1]]);
  assert.deepEqual(changedHands(to, to), []);
  assert.deepEqual(gainsBy([], to), []);
});

test("journeyLegs measures each move and totals the trip", () => {
  const way = { "0-1": { ly: 30, jumps: 1 }, "1-2": { ly: 48.4, jumps: 3 }, "2-3": { ly: 70.3, jumps: 4 } };
  const measure = (a, b) => way[`${a}-${b}`];
  const path = [{ i: 0, note: "a" }, { i: 1 }, { i: 1 }, { i: 2 }, { i: 3 }];
  const j = journeyLegs(path, measure);
  assert.deepEqual(j.legs.map((m) => [m.ly, m.jumps]), [[0, 0], [30, 1], [0, 0], [48, 3], [70, 4]], "a stay is no move, and isn't measured");
  assert.equal(j.legs[0].note, "a", "each stop keeps its move's details");
  assert.deepEqual([j.ly, j.jumps, j.worlds], [149, 8, 4]);
  // One move whose jumps can't be counted leaves the total uncounted, but not its light years.
  way["1-2"] = { ly: 48.4, jumps: null };
  const part = journeyLegs(path, measure);
  assert.deepEqual([part.ly, part.jumps, part.legs[4].jumps], [149, null, 4]);
  assert.deepEqual(journeyLegs([], measure), { legs: [], ly: 0, jumps: 0, worlds: 0 });
});

test("stackBoxes keeps Help's labels apart and near where they want to be", () => {
  const at = (...ys) => ys.map((y) => ({ y, h: 50 }));
  assert.deepEqual(stackBoxes(at(100, 300), 0, 600, 10), [100, 300], "room for both");
  assert.deepEqual(stackBoxes(at(100, 120), 0, 600, 10), [100, 160], "the lower one moves down");
  assert.deepEqual(stackBoxes(at(500, 560), 0, 600, 10), [490, 550], "pushed back up from the bottom");
  assert.deepEqual(stackBoxes(at(-40), 20, 600, 10), [20], "and down from the top");
  assert.equal(stackBoxes(at(0, 0, 0), 0, 160, 10), null, "too many to fit");
});

test("matchCharacters finds a short name or any word of the full name first, then anything containing it", () => {
  const entries = [
    ["natasha", "natasha", "natasha kerensky"],
    ["ulric", "ulric", "ulric kerensky"],
    ["victor", "victor", "victor steiner davion"],
    ["phelan", "phelan", "phelan kell phelan ward"],
  ];
  assert.deepEqual(matchCharacters("Kerensky", entries), { first: ["natasha", "ulric"], rest: [] });
  assert.deepEqual(matchCharacters("davi", entries), { first: ["victor"], rest: [] }, "a later word of a hyphenated name");
  assert.deepEqual(matchCharacters("phelan ward", entries), { first: [], rest: ["phelan"] });
  assert.deepEqual(matchCharacters("ensk", entries), { first: [], rest: ["natasha", "ulric"] });
  assert.deepEqual(matchCharacters("  ", entries), { first: [], rest: [] });
  assert.deepEqual(matchCharacters("Ulríc", entries).first, ["ulric"], "accents and case don't matter");
});

test("frameDiff keeps only the pixels that changed since the last frame", () => {
  const px = (...rgba) => Uint8ClampedArray.from(rgba);
  const prev = px(1, 2, 3, 255, 9, 9, 9, 255, 0, 0, 0, 255);
  const cur = px(1, 2, 3, 255, 9, 9, 8, 255, 5, 6, 7, 255);
  const d = frameDiff(prev, cur);
  assert.deepEqual([...d.mask], [0, 1, 1]);
  assert.equal(d.changed, 2);
  assert.deepEqual([...d.pixels], [9, 9, 8, 255, 5, 6, 7, 255], "the changed pixels, packed in order");
  const same = frameDiff(cur, cur.slice());
  assert.equal(same.changed, 0);
  assert.equal(same.pixels.length, 0);
  assert.equal(frameDiff(null, cur).changed, 3, "no previous frame: every pixel counts as changed");
});

test("scatterIndex puts the changed pixels' colours back in place, the rest transparent", () => {
  const mask = Uint8Array.from([0, 1, 1, 0]);
  assert.deepEqual([...scatterIndex(Uint8Array.from([4, 7]), mask, 255)], [255, 4, 7, 255]);
  assert.deepEqual([...scatterIndex(new Uint8Array(0), Uint8Array.from([0, 0]), 3)], [3, 3]);
});

test("jumpNet lists every star within one jump, up to exactly 30 ly", () => {
  const net = jumpNet([0, 30, 30.01, -29, 0], [0, 0, 0, 0, -30]);
  assert.deepEqual([...net.from(0)].sort(), [1, 3, 4]);
  assert.deepEqual([...net.from(1)].sort(), [0, 2]);
});

test("jumpPath goes star to star: a gap with no star in it can't be crossed straight", () => {
  // 50 ly apart is two jumps as the crow flies, but the only stars between are off to one side.
  const X = [0, 50, 5, 25, 45], Y = [0, 0, 28, 40, 28];
  const net = jumpNet(X, Y);
  const r = jumpPath(net, 0, 1);
  assert.deepEqual(r.path, [0, 2, 3, 4, 1]);
  assert.equal(r.jumps, 4);
  assert.ok(r.ly > 90 && r.ly < 110);
});

test("jumpPath takes the fewest jumps, then the fewest costly stars, then the shortest way", () => {
  // 0 to 1 is two jumps through 2 (longer), 3 (shorter) or 4 (shortest, but marked as costly).
  const X = [0, 40, 20, 20, 20], Y = [0, 0, 20, 10, 0];
  const net = jumpNet(X, Y);
  assert.deepEqual(jumpPath(net, 0, 1).path, [0, 4, 1]);
  assert.deepEqual(jumpPath(net, 0, 1, { costly: (i) => i === 4 }).path, [0, 3, 1]);
  // Three short hops never beat two long ones.
  const line = jumpNet([0, 60, 20, 30, 40], [0, 0, 0, 0, 0]);
  assert.deepEqual(jumpPath(line, 0, 1, { costly: (i) => i === 3 }).path, [0, 3, 1]);
});

test("jumpPath keeps out of closed stars, except as the place you're going to or from", () => {
  const net = jumpNet([0, 40, 20, 20], [0, 0, 0, 15]);
  const closed = (i) => i === 2;
  assert.deepEqual(jumpPath(net, 0, 1, { closed }).path, [0, 3, 1]);
  assert.deepEqual(jumpPath(net, 0, 2, { closed }).path, [0, 2]);
  assert.deepEqual(jumpPath(net, 2, 1, { closed }).path, [2, 1]);
  assert.equal(jumpPath(jumpNet([0, 100], [0, 0]), 0, 1), null, "nowhere to jump");
  assert.deepEqual(jumpPath(net, 1, 1), { path: [1], jumps: 0, ly: 0 });
});

test("planRoute adds up the legs, and says which one has no way through", () => {
  const net = jumpNet([0, 25, 50, 500], [0, 0, 0, 0]);
  const r = planRoute(net, [0, 2, 1]);
  assert.deepEqual(r.legs.map((l) => [l.from, l.to, l.jumps]), [[0, 2, 2], [2, 1, 1]]);
  assert.equal(r.jumps, 3);
  assert.equal(Math.round(r.ly), 75);
  assert.equal(Math.round(r.direct), 75);
  assert.equal(r.broken, false);
  const cut = planRoute(net, [0, 3, 1]);
  assert.equal(cut.broken, true);
  assert.deepEqual(cut.legs.map((l) => l.path), [null, null]);
  assert.deepEqual(planRoute(net, [0]).legs, []);
});
