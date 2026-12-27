// Clan Invasion Timeline: map + wave timeline. No dependencies.
// The data and geometry logic lives in model.js (no DOM), which tests/ check under Node.
import {
  HIDDEN, GEOMETRY, disp, nameIndex, buildWaves, computeTimeline, keystoneEntries, keysAt, chapterNum, chapterAt,
  limitIndex, stepForHash, readPlace, buildGeometry, areaOwnerOf, chainLines, cellBounds, batchCells, unionBounds, boxesMeet,
  heldCounts as countHeld, clanArrivals, clanCounts, boxAround as boxAroundIn, fitBox, fmtDate, esc, normS, matchWorlds, hexRgb, blendOver,
  buildTrackers, steadyViews, worldStory, worldHistoryAt, waveOf, hitsIn as hitsInSteps, frontWorlds, gifFrontRange,
  waveJump, playPress, playLabels, waveLabel, placeTags, feedHeading, sortByDay, clanTally, groupHeld as groupHeldBy, detour as detourAround,
  scaleBar, inFocus, changedHands, gainsBy, journeyLegs, matchCharacters, frameDiff, scatterIndex,
  jumpNet, jumpPath, planRoute, stackBoxes,
} from "./model.js?v=61";
const $ = (id) => document.getElementById(id);

// ---------- Colours & names (follow the thread's fan maps where possible) ----------
const COLORS = {
  FC: "#f5c518", LA: "#f5c518", FS: "#f5c518",
  DC: "#e3262b", FWL: "#9b45b2", CC: "#1f8a3c", CCS: "#6f8f1f", SIC: "#b5e0b8", FRR: "#7fe9ee", CS: "#c3cad6",
  CW: "#f4b6c0", CJF: "#9be27c", CGB: "#1597e5", CSJ: "#dedede", CNC: "#fff23a", CSV: "#4ea29f",
  CHH: "#22dcc2", CSR: "#a7c9f5", CSA: "#b52ce8", CDS: "#2e6f8e", CCO: "#8b5a2b", CIH: "#2f2fe8",
  CB: "#9c7752", CBS: "#c9605d", CFM: "#d9773a", CCC: "#5d70e0",
};
const NAMES = { CCS: "Capellan Confederation (Sun-Tzu)", CDS: "Clan Diamond Shark", CHH: "Clan Hell's Horses", CS: "ComStar", IND: "Independent" };
const PERIPHERY_COLOR = "#7a7459";
const MINOR_COLOR = "#59606f";
const IS_ORDER = ["FC", "DC", "FRR", "FWL", "CC", "CCS", "SIC", "CS"];

const HOLDING_GAP = 2.5;  // light years of empty space between the Clans' pre-invasion Periphery worlds and their neighbours...
const HOLDING_GAP_PX = 7; // ...but never more than this many screen pixels, so it stays narrow when zoomed in
const IS_RADIUS = 1000; // counts only worlds this close to Terra (skips Clan homeworlds)

// ---------- Load data ----------
// index.html shows a loading screen; window.showLoadError (also in index.html) swaps it for an error box.
// index.html preloads these; keep its list in step. Its links carry a stamp of each file's contents
// (?v=..., written by tools/stamp-data.mjs), and the same address is fetched here, so a page always
// gets the data it was published with and the preload is used.
const DATA_FILES = ["data/systems.json", "data/factions.json", "data/timeline.json", "data/keystones.json", "data/chapter-links.json"];
const preloaded = new Map([...document.querySelectorAll('link[rel="preload"][as="fetch"]')].map((l) => [l.getAttribute("href").split("?")[0], l.getAttribute("href")]));
const [systems, factions, timeline, keystones, chapterLinks] = await Promise.all(
  DATA_FILES.map((u) => fetch(preloaded.get(u) || u).then((r) => (r.ok ? r.json() : null)).catch(() => null))
);
{
  const missing = DATA_FILES.filter((u, n) => n < 3 && ![systems, factions, timeline][n]);
  if (!missing.length && !Array.isArray(timeline.steps)) missing.push("data/timeline.json (no \"steps\" list)");
  if (missing.length) {
    window.showLoadError?.(`Couldn't load ${missing.join(", ")}.`);
    throw new Error(`Missing data: ${missing.join(", ")}`);
  }
}
// Each step is one chapter. A chapter can belong to a wave ("wave": "Wave 3");
// runs of chapters with the same wave are drawn as one band on the timeline.
const steps = timeline.steps;
steps.forEach((st) => { st.events ||= []; });
steps.forEach((st, si) => { st.label ||= `Chapter ${st.chapter ?? si + 1}`; });
const waves = buildWaves(steps);
const waveAt = (si) => waveOf(waves, si);
const chShort = (si) => (si < 0 ? "Start" : `Ch ${steps[si].chapter ?? si + 1}`);
const stepName = (si) => (si < 0 ? timeline.start?.label || "Before the invasion" : `${steps[si].label}${steps[si].wave ? ` · ${steps[si].wave}` : ""}`);
const N = systems.length;
const byName = nameIndex(systems); // full names and short forms ("Star's End (Novo Cressidas)" and "Star's End")

// Important ("keystone") worlds
const TIER_ORDER = ["rare", "critical", "useful"];
const CAPITAL_ORDER = ["major", "minor", "regional"];
// An entry may hold only for some chapters ("from" / "until", both included), so a world's
// marker can change as the story goes on; keyOf holds the entries for the current chapter.
const keyAll = keystoneEntries(keystones?.worlds, byName, (m) => console.warn(m));
let keyOf = new Map();
function refreshKeys(ch) { keyOf = keysAt(keyAll, ch); }

// Smaller choices, remembered together in the browser: which panels are folded, the contact log's
// buttons, and the Important worlds tick.
const PREFS_KEY = "aywdis.prefs";
let prefs = {};
try { prefs = JSON.parse(localStorage.getItem(PREFS_KEY)) || {}; } catch { /* use the defaults */ }
function setPref(name, v) {
  prefs[name] = v;
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch { /* keep for this visit */ }
}
let showKeys = prefs.keys !== false;

// Tracked characters (KaTanya, Victor, ...). Each has an id, a name, an optional short
// label for the map and a colour. Older data with a single "tracker" still works.
const TRACKER_COLORS = ["#e3262b", "#3d9bff", "#ff8c1a", "#2fd38a", "#ff5fd2", "#b38cff", "#00d0e0", "#c8ff4d"];
// Each character's moves in order, with the chapter index they happen in (-1 = start).
const { trackers, byId: trackerById, whoOf, routes } = buildTrackers(timeline, byName, TRACKER_COLORS, (m) => console.warn(m));
// Every character is shown until the reader unticks some; only KaTanya has a trail at first (below).
// The reader's choice is remembered in the browser.
// The characters a reader has unticked are saved, so characters added later show up ticked.
// (An older version saved the ticked ones; that list only ever held the first eight.)
const HIDE_KEY = "aywdis.hiddenTrackers";
const OLD_SHOW_KEY = "aywdis.shownTrackers";
const FIRST_TRACKERS = ["katanya", "victor", "phelan", "natasha", "ragnar", "kai", "ulric", "hanse"];
let hiddenIds = new Set();
try {
  const v = localStorage.getItem(HIDE_KEY), old = localStorage.getItem(OLD_SHOW_KEY);
  if (v !== null) hiddenIds = new Set(JSON.parse(v));
  else if (old !== null) { const shown = new Set(JSON.parse(old)); hiddenIds = new Set(FIRST_TRACKERS.filter((id) => !shown.has(id))); }
} catch { /* use the default */ }
const isShown = (id) => !hiddenIds.has(id);
const shownTrackers = () => trackers.filter((t) => isShown(t.id));
function setTrackerShown(id, on) {
  on ? hiddenIds.delete(id) : hiddenIds.add(id);
  if (!on && following === id) { following = null; renderFollow(); }
  try { localStorage.setItem(HIDE_KEY, JSON.stringify([...hiddenIds])); localStorage.removeItem(OLD_SHOW_KEY); } catch { /* keep for this visit */ }
  baseDirty = true;
  renderPanels();
}
// Route trails: each character has their own setting, off, recent (the last few moves) or full
// (the whole route); the trail button on their row cycles through them. Only the first character,
// KaTanya, has a trail at first. The markers and name tags stay either way.
const TRAIL_MODES_KEY = "aywdis.trailModes";
const TRAIL_CYCLE = { off: "recent", recent: "full", full: "off" };
const TRAIL_WORDS = { off: "Off", recent: "Recent", full: "Full" };
const RECENT_MOVES = 3;
let trailModes = {};
try {
  const v = localStorage.getItem(TRAIL_MODES_KEY);
  if (v !== null) trailModes = JSON.parse(v) || {};
  else {
    // Carry over the older settings: one on/off list plus a single length for everyone.
    const ids = localStorage.getItem("aywdis.trailIds"), len = localStorage.getItem("aywdis.trails") === "full" ? "full" : "recent";
    trailModes = Object.fromEntries((ids ? JSON.parse(ids) : trackers.slice(0, 1).map((t) => t.id)).map((id) => [id, len]));
  }
} catch { trailModes = Object.fromEntries(trackers.slice(0, 1).map((t) => [t.id, "recent"])); }
const trailOf = (id) => (TRAIL_CYCLE[trailModes[id]] ? trailModes[id] : "off");
function setTrailMode(id, mode) {
  for (const k of id === "*" ? trackers.map((t) => t.id) : [id]) trailModes[k] = mode;
  try { localStorage.setItem(TRAIL_MODES_KEY, JSON.stringify(trailModes)); } catch { /* keep for this visit */ }
  baseDirty = true;
  renderPanels();
}
// Characters whose list of places is open in the panel (this visit only).
const openHist = new Set();
// Distances in the list of places: "1,576 ly", "about 64 jumps".
const lyText = (n) => `${n.toLocaleString("en-US")} ly`;
const jumpText = (n) => `${n} jump${n === 1 ? "" : "s"}`;
// The Tracking list folds down to its header line; remembered between visits.
const TRACK_OPEN_KEY = "aywdis.trackOpen";
let trackOpen = true;
try { trackOpen = localStorage.getItem(TRACK_OPEN_KEY) !== "0"; } catch { /* open */ }
// Past the first few characters the list ends in a "Show N more" button; remembered between visits.
const TRACK_FEW = 3;
const TRACK_MORE_KEY = "aywdis.trackMore";
let trackMore = false;
try { trackMore = localStorage.getItem(TRACK_MORE_KEY) === "1"; } catch { /* short list */ }
// The sitrep's events fold the same way, under a "Chapter N" header.
const PLOT_OPEN_KEY = "aywdis.plotOpen";
let plotOpen = true;
try { plotOpen = localStorage.getItem(PLOT_OPEN_KEY) !== "0"; } catch { /* open */ }
function setPlotOpen(open) {
  plotOpen = open;
  $("plotBody").hidden = !open;
  $("plotFoldCount").hidden = open;
  const b = $("plotFold");
  b.setAttribute("aria-expanded", open);
  b.title = `${open ? "Hide" : "Show"} this chapter's events`;
  b.querySelector(".caret").textContent = open ? "▾" : "▸";
}
$("plotFold").addEventListener("click", () => {
  setPlotOpen(!plotOpen);
  try { localStorage.setItem(PLOT_OPEN_KEY, plotOpen ? "1" : "0"); } catch { /* keep for this visit */ }
});

const isClan = (c) => (factions[c]?.tags || []).includes("CLAN");
const isPeriphery = (c) => (factions[c]?.tags || []).some((t) => t === "PERIPHERY" || t === "DEEP_PERIPHERY");
const fname = (c) => NAMES[c] || factions[c]?.name || c;
function fcolor(c) {
  if (COLORS[c]) return COLORS[c];
  if (c === "IND") return "#3f4552";
  if (isPeriphery(c)) return PERIPHERY_COLOR;
  return MINOR_COLOR;
}
const legendGroup = (c) => (isClan(c) ? "clan" : IS_ORDER.includes(c) ? "is" : isPeriphery(c) ? "periphery" : "other");

// ---------- Timeline state ----------
const startOwner = systems.map((s) => s.o);
// ownersByStep[0] = before the invasion, [s + 1] = after step s; contestedByStep the same, world ->
// attacker for worlds under attack that haven't fallen; worldEvents: world -> [{step, ev}].
const { ownersByStep, contestedByStep, worldEvents } = computeTimeline(startOwner, steps, byName, (m) => console.warn(m));

// ---------- Geometry: each world's territory = circle clipped by bisectors (model.js) ----------
const G = 2 * GEOMETRY.R_INNER; // reach of near()
const { SX, SY, near, active, holding, clanSpace, cells, holdingSegs, storyHost } = buildGeometry(systems, startOwner, ownersByStep, isClan);
const toPath = (lines) => {
  const p = new Path2D();
  for (const pts of lines) { p.moveTo(pts[0][0], pts[0][1]); for (let n = 1; n < pts.length; n++) p.lineTo(pts[n][0], pts[n][1]); }
  return p;
};
const cellPath = cells.map(({ px, py }) => {
  const p = new Path2D();
  for (let k = 0; k < px.length; k++) (k ? p.lineTo : p.moveTo).call(p, px[k], -py[k]);
  if (px.length) p.closePath();
  return p;
});
const cellBox = cellBounds(cells); // per world, in canvas coordinates (y down), for skipping what's off screen

// The old border: where a pocket meets a world that wasn't Clan-held at the start, a narrow gap
// of even width is painted on the pocket's side (holdingPath keeps the paint inside the pockets),
// and a dashed line runs along the edge. Inside a pocket nothing is cut, so it stays solid.
const holdingPath = new Path2D();
for (let i = 0; i < N; i++) if (holding[i]) holdingPath.addPath(cellPath[i]);
// The edges joined end to end into long lines, so the dashes run on without restarting at every corner.
const holdingEdge = toPath(chainLines(holdingSegs));
// Who a world's area is drawn for: its owner, or while a story world (Zertarum) is hidden, its host's owner.
const areaOwner = (i, o = owner) => areaOwnerOf(storyHost, o, i);
let cur = -1;          // -1 = before invasion
let owner = startOwner;
// The chapter on screen; before the first step it is the chapter before it.
const curChapter = () => chapterAt(steps, cur);
refreshKeys(curChapter());
let contestedNow = contestedByStep[0];

// ---------- Spoiler guard: readers pick how far they've read; later chapters stay locked ----------
const READ_KEY = "aywdis.readTo";
const chNum = (si) => chapterNum(steps, si);
function loadReadTo() {
  try { return localStorage.getItem(READ_KEY); } catch { return null; }
}
let readTo = loadReadTo(); // null = not asked yet, "all", or a chapter number as text
// Index of the last chapter the reader may see.
function limitIdx() { return limitIndex(steps, readTo); }
let limit = limitIdx();
function setReadTo(v) {
  readTo = v;
  try { localStorage.setItem(READ_KEY, v); } catch { /* private mode: keep it for this visit only */ }
  limit = limitIdx();
}

// ---------- Reduced motion ----------
const motionQuery = matchMedia("(prefers-reduced-motion: reduce)");
let still = motionQuery.matches;
motionQuery.addEventListener?.("change", (e) => { still = e.matches; });
const BG = "#080b10"; // the map background
const AREA_ALPHA = 0.9; // territories are this opaque over the background
// Territory fills, a few dozen worlds at a time: [{c, fill, path, box}]. Each batch has a box, so the
// ones off screen are skipped (zoomed in, most of the map is).
let areaBatches = [];
let factionPaths = new Map(); // code -> Path2D, only for Clans with corridors (to keep ribbons outside their land)
// Corridors (timeline.json "corridors"): a Clan's worlds joined by a ribbon of its colour, where
// its territory runs as a narrow line through someone else's. A link shows while it holds both ends.
const CORRIDOR_W = 11; // light years
const corridors = (timeline.corridors || []).map((c) => {
  const idx = (c.worlds || []).map((w) => byName.get(w) ?? byName.get(disp(w))).filter((i) => i !== undefined);
  return { by: c.by, idx, legs: idx.slice(1).map((b, k) => detourAround(idx[k], b, new Set(idx), CORRIDOR_W, { SX, SY, active, near })) };
});
let ribbonPaths = new Map(); // code -> Path2D
let borderPath = new Path2D();
let anim = null;       // {t0, dur, cells:[{i, from, to}]}

function rebuildTerritory(skip) {
  ribbonPaths = new Map();
  for (const { by, idx, legs } of corridors) {
    const p = ribbonPaths.get(by) || new Path2D();
    // Runs of links the Clan holds both ends of, each drawn as one smooth line:
    // straight to the first midpoint, then curves through the midpoints with the bends as handles.
    const draw = (pts) => {
      if (pts.length < 2) return;
      p.moveTo(pts[0][0], -pts[0][1]);
      for (let k = 1; k < pts.length - 1; k++) {
        const [x, y] = pts[k], [nx, ny] = pts[k + 1];
        p.quadraticCurveTo(x, -y, (x + nx) / 2, -(y + ny) / 2);
      }
      const [lx, ly] = pts[pts.length - 1];
      p.lineTo(lx, -ly);
    };
    let run = [];
    for (let k = 1; k < idx.length; k++) {
      const a = idx[k - 1], b = idx[k];
      if (owner[a] !== by || owner[b] !== by) { draw(run); run = []; continue; }
      if (!run.length) run.push([SX[a], SY[a]]);
      run.push(...legs[k - 1]);
    }
    draw(run);
    ribbonPaths.set(by, p);
  }
  const byFaction = new Map();
  for (let i = 0; i < N; i++) {
    const c = areaOwner(i);
    if (HIDDEN.has(c) || (skip && skip.has(i))) continue;
    if (!byFaction.has(c)) byFaction.set(c, []);
    byFaction.get(c).push(i);
  }
  areaBatches = [];
  factionPaths = new Map();
  for (const [c, idx] of byFaction) {
    const fill = blendOver(fcolor(c), AREA_ALPHA, BG);
    for (const batch of batchCells(idx, SX, SY)) {
      const path = new Path2D();
      for (const i of batch) path.addPath(cellPath[i]);
      areaBatches.push({ c, fill, path, box: unionBounds(cellBox, batch) });
    }
    if (ribbonPaths.has(c)) {
      const p = new Path2D();
      for (const i of idx) p.addPath(cellPath[i]);
      factionPaths.set(c, p);
    }
  }
  borderPath = new Path2D();
  for (let i = 0; i < N; i++) {
    const c = areaOwner(i);
    if (HIDDEN.has(c)) continue;
    const { px, py, pt } = cells[i];
    for (let k = 0; k < px.length; k++) {
      const t = pt[k];
      if (t !== -1 && areaOwner(t) === c) continue;
      const k2 = (k + 1) % px.length;
      borderPath.moveTo(px[k], -py[k]);
      borderPath.lineTo(px[k2], -py[k2]);
    }
  }
  rebuildSpot();
}

// ---------- Spotlight: faction highlight and compare ----------
// Both dim most of the map and outline what's left lit. Only one is on at a time.
// spot = { path: the lit land, edges: [[Path2D, colour]] outlines where lit land meets the rest }
let spot = null;
// Lit land and its outlines for the worlds `on` picks; colourOf(i) gives each world's outline colour
// (an edge is drawn where a lit world meets a world that isn't lit in the same colour).
function buildSpot(on, colourOf) {
  const path = new Path2D(), edges = new Map();
  let any = false;
  for (let i = 0; i < N; i++) {
    if (HIDDEN.has(areaOwner(i)) || !on(i)) continue;
    any = true;
    path.addPath(cellPath[i]);
    const col = colourOf(i);
    if (!edges.has(col)) edges.set(col, new Path2D());
    const e = edges.get(col);
    const { px, py, pt } = cells[i];
    for (let k = 0; k < px.length; k++) {
      if (pt[k] !== -1 && on(pt[k]) && colourOf(pt[k]) === col) continue;
      const k2 = (k + 1) % px.length;
      e.moveTo(px[k], -py[k]);
      e.lineTo(px[k2], -py[k2]);
    }
  }
  return any ? { path, edges: [...edges].map(([c, p]) => [p, c]) } : null;
}
function rebuildSpot() {
  spot = null;
  if (focus) spot = buildSpot(lit, () => "#ffffff");
  else if (comparing()) updateCompare();
}
// The dimming and outlines, over the worlds' dots but under their names.
function drawSpot(k) {
  bctx.save();
  bctx.setTransform(dpr * k, 0, 0, dpr * k, dpr * (W / 2 - view.cx * k), dpr * (H / 2 + view.cy * k));
  const seen = viewBox(4 / k);
  const dim = new Path2D();
  dim.rect(seen[0], seen[1], seen[2] - seen[0], seen[3] - seen[1]);
  dim.addPath(spot.path);
  bctx.fillStyle = "rgba(8,11,16,0.74)";
  bctx.fill(dim, "evenodd");
  // A highlighted Clan's corridor ribbon is part of its land.
  if (focus && ribbonPaths.has(focus)) {
    bctx.lineCap = "round";
    bctx.globalAlpha = 0.9;
    bctx.strokeStyle = fcolor(focus);
    bctx.lineWidth = CORRIDOR_W;
    bctx.stroke(ribbonPaths.get(focus));
    bctx.globalAlpha = 1;
  }
  bctx.lineJoin = "round";
  for (const [p] of spot.edges) { bctx.strokeStyle = "rgba(3,5,9,0.9)"; bctx.lineWidth = (focus ? 4 : 5) / k; bctx.stroke(p); }
  for (const [p, c] of spot.edges) { bctx.strokeStyle = c; bctx.lineWidth = (focus ? 1.6 : 2.4) / k; bctx.stroke(p); }
  bctx.restore();
}
// Frame some worlds, unless they're all on screen already at a size close to what framing
// would give (so a small group gets zoomed in on).
function bringIntoView(worlds) {
  worlds = worlds.filter((i) => !clanSpace[i] && SX[i] ** 2 + SY[i] ** 2 < IS_RADIUS ** 2);
  if (!worlds.length) return;
  const a = visibleArea();
  const shown = worlds.every((i) => { const [x, y] = toScreen(SX[i], SY[i]); return x >= a.l && x <= a.r && y >= a.t && y <= a.b; });
  const to = frame(...boxAround(worlds));
  if (!shown || to.k > view.k * 1.5) { stopFollow(); flyTo(to); }
}

// Faction highlight: picking a power in the order of battle dims everyone else's land and outlines its own.
let focus = null; // a faction code, or "periphery" / "other" for a whole group; null = everyone
const lit = (i) => inFocus(areaOwner(i), focus, legendGroup);
// Pick a power (or null for everyone), and bring its worlds into view.
function setFocus(f) {
  if (f && comparing()) setCompare(null);
  if (f && route.on) setRoute(false);
  focus = f;
  rebuildSpot();
  baseDirty = true;
  for (const b of document.querySelectorAll("#oobBody .force")) b.setAttribute("aria-pressed", b.dataset.focus === focus);
  $("oob").classList.toggle("focusing", !!focus);
  $("focusName").textContent = focus ? focusLabel(focus) : "";
  $("focusChip").hidden = !focus;
  refreshUiRects();
  if (!focus) return;
  if (narrow()) setMenu(false);
  const worlds = [];
  for (let i = 0; i < N; i++) if (lit(i) && !HIDDEN.has(owner[i])) worlds.push(i);
  bringIntoView(worlds);
}
const focusLabel = (f) => (f === "periphery" ? "Periphery states" : f === "other" ? "Minor & independent" : fname(f));

// Compare: the worlds that changed hands between an earlier chapter and the one on screen,
// outlined in the colour of whoever holds them now; everything else is dimmed.
let compareFrom = null; // the earlier step (-1 = before the invasion); null = not comparing
const comparing = () => compareFrom !== null;
// Opening Compare starts from just before this wave (or the chapter before this one).
function compareDefault() {
  const w = cur >= 0 ? waveAt(cur) : null;
  return Math.max(-1, w ? w.a - 1 : cur - 1);
}
const compareOption = (si) => `${stepLabel(si)}${si >= 0 && waves.some((w) => w.a === si + 1) ? ` · before ${steps[si + 1].wave}` : ""}`;
function setCompare(from) {
  if (from !== null && focus) setFocus(null);
  if (from !== null && route.on) setRoute(false);
  compareFrom = from === null ? null : Math.max(-1, Math.min(limit - 1, from));
  $("compareBar").hidden = !comparing();
  $("compareBtn").setAttribute("aria-pressed", comparing());
  if (comparing()) {
    // Earlier points only up to where the reader has read.
    const sel = $("compareFrom");
    if (sel.options.length !== limit + 1) sel.innerHTML = [-1, ...steps.keys()].filter((si) => si < limit).map((si) => `<option value="${si}">${esc(compareOption(si))}</option>`).join("");
    sel.value = compareFrom;
  }
  rebuildSpot();
  baseDirty = true;
  refreshUiRects();
  if (comparing() && compareWorlds.length) bringIntoView(compareWorlds);
}
let compareWorlds = [];
// Recomputed whenever the chapter on screen changes (rebuildTerritory calls rebuildSpot).
function updateCompare() {
  compareWorlds = cur > compareFrom ? changedHands(ownersByStep[compareFrom + 1], owner) : [];
  const changed = new Set(compareWorlds);
  spot = changed.size ? buildSpot((i) => changed.has(i), (i) => fcolor(owner[i])) : null;
  const gains = gainsBy(compareWorlds, owner);
  const n = compareWorlds.length;
  $("compareSum").textContent = cur <= compareFrom ? `Move past ${chShort(compareFrom)} to see what changed`
    : n ? `${n} world${n === 1 ? "" : "s"} changed hands by ${chShort(cur)}` : `No worlds changed hands by ${chShort(cur)}`;
  const SHOW = narrow() ? 4 : 8; // phones keep the bar short
  $("compareList").innerHTML = gains.slice(0, SHOW).map(([c, k]) => `<span class="gain" title="${esc(fname(c))} took ${k} of them">${swatch(c)}${esc(fname(c))} <b>+${k}</b></span>`).join("")
    + (gains.length > SHOW ? `<span class="gain">+${gains.length - SHOW} more</span>` : "");
  $("compareList").hidden = !gains.length;
}

// ---------- Canvas & view ----------
// Firefox draws canvases on the GPU, and on phones (Firefox for Android) that drops fills at random
// while the map pans: whole patches of territory turned black, and lone worlds showed as empty rings
// (the outline drawn, the fill lost). willReadFrequently keeps a canvas off the GPU, which draws
// everything; other browsers keep the GPU. The timelapse's own canvases always use it.
const CANVAS_OPTS = navigator.userAgent.includes("Firefox/") ? { willReadFrequently: true } : {};
const canvas = $("map");
const ctx = canvas.getContext("2d", CANVAS_OPTS);
let base = document.createElement("canvas"); // swapped for a private canvas while a timelapse draws
let bctx = base.getContext("2d", CANVAS_OPTS);
let W = 0, H = 0, dpr = 1;
const view = { cx: 0, cy: 300, k: 2 };
let baseDirty = true;

function resize() {
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  W = window.innerWidth; H = window.innerHeight;
  const w = Math.round(W * dpr), h = Math.round(H * dpr);
  // Setting a canvas's size wipes it, even to the size it already has, and phones send resize
  // events often (the address bar sliding in and out). Only touch them when the size changes,
  // and draw again straight away so no blank frame is shown.
  baseDirty = true; // W and H may have changed even if the pixel size didn't (page zoom)
  if (canvas.width === w && canvas.height === h && base.width === w && base.height === h) return;
  for (const c of [canvas, base]) { c.width = w; c.height = h; }
  if (started && !frozen) paint(performance.now());
}
// A browser can drop a canvas's contents (on phones, when the GPU is busy or the tab was in the
// background); draw everything again when it gives the canvas back.
for (const c of [canvas, base]) c.addEventListener("contextrestored", () => { baseDirty = true; });
let started = false; // the frame loop is running
const toScreen = (x, y) => [(x - view.cx) * view.k + W / 2, (view.cy - y) * view.k + H / 2];
// The part of the map on screen, in canvas coordinates (y down), plus pad all round.
const viewBox = (pad = 0) => [view.cx - W / 2 / view.k - pad, -view.cy - H / 2 / view.k - pad, view.cx + W / 2 / view.k + pad, -view.cy + H / 2 / view.k + pad];
const toWorld = (sx, sy) => [(sx - W / 2) / view.k + view.cx, view.cy - (sy - H / 2) / view.k];
// Phone layout: narrow windows, and short ones (phones held sideways are often wider than 820px).
// Keep in step with the "(max-width: 820px), (max-height: 500px)" media queries in style.css.
const narrow = () => W <= 820 || H <= 500;
// Sideways phones: the top bar moves into the bottom row (the "(max-height: 500px)" block in style.css).
const shortScreen = () => innerHeight <= 500;

function visibleArea() {
  // Screen box not covered by the bars and panels, for framing.
  const box = (id) => { const el = $(id); return el && el.getClientRects().length && !el.classList.contains("collapsed") ? el.getBoundingClientRect() : null; };
  const top = shortScreen() ? 0 : document.querySelector(".topbar").getBoundingClientRect().bottom;
  const tape = document.querySelector(".tape").getBoundingClientRect().top;
  const oob = box("oob"), sit = box("sitrep"), card = $("worldCard").hidden ? null : box("worldCard");
  if (narrow()) {
    // Upright phones put the sitrep and world card along the bottom; sideways ones put them on the right.
    let r = W - 8, b = tape - 8;
    for (const p of [sit, card]) if (p) { if (p.left > W * 0.4) r = Math.min(r, p.left - 8); else b = Math.min(b, p.top - 8); }
    return { l: 8, r, t: top + 8, b };
  }
  return { l: (oob ? oob.right : 0) + 12, r: (sit ? sit.left : W) - 12, t: top + 12, b: tape - 12 };
}
function frame(x0, y0, x1, y1, a = visibleArea()) {
  const k = Math.min((a.r - a.l) / (x1 - x0), (a.b - a.t) / (y1 - y0));
  const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
  return { k, cx: mx - ((a.l + a.r) / 2 - W / 2) / k, cy: my + ((a.t + a.b) / 2 - H / 2) / k };
}
let flight = null;
function flyTo(target, dur = 700) {
  if (still) { Object.assign(view, target); flight = null; baseDirty = true; return; }
  flight = { from: { ...view }, to: target, t0: performance.now(), dur };
}
// The fighting at chapter s: worlds hit so far in its wave (or, outside a wave,
// the last few worlds hit), so Front frames what is happening now.
// The box around the fighting at step s (see frontWorlds in model.js).
const frontBounds = (s = cur) => boxAround(frontWorlds(steps, waves, s, SX, SY)) || [-200, 100, 250, 520];
// Inner Sphere worlds hit in chapters a..b.
const hitsIn = (a, b) => hitsInSteps(steps, a, b, SX, SY);
const boxAround = (pts) => boxAroundIn(pts, SX, SY);
const ALL_IS = (() => {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  // Lone far-off worlds (St. Jean, over 1,100 ly out) stay on the map but don't widen All.
  for (let i = 0; i < N; i++) if (active[i] && !clanSpace[i] && SX[i] ** 2 + SY[i] ** 2 < 800 ** 2) { x0 = Math.min(x0, SX[i]); x1 = Math.max(x1, SX[i]); y0 = Math.min(y0, SY[i]); y1 = Math.max(y1, SY[i]); }
  return [x0 - 20, y0 - 20, x1 + 20, y1 + 20];
})();

// ---------- Drawing ----------
function drawBase(now) {
  const k = view.k;
  bctx.setTransform(1, 0, 0, 1, 0, 0);
  bctx.fillStyle = BG;
  bctx.fillRect(0, 0, base.width, base.height);
  bctx.setTransform(dpr * k, 0, 0, dpr * k, dpr * (W / 2 - view.cx * k), dpr * (H / 2 + view.cy * k));

  // Range rings around Terra
  bctx.strokeStyle = "rgba(255,255,255,0.07)";
  bctx.lineWidth = 1 / k;
  for (const r of [250, 500]) { bctx.beginPath(); bctx.arc(0, 0, r, 0, Math.PI * 2); bctx.stroke(); }

  // Territories, in solid colours (each faction's colour as it looks at AREA_ALPHA over the background).
  // Each batch is also outlined in its own colour about a pixel wide: neighbouring worlds' edges then
  // overlap, so the background can't show through as faint lines where they meet. The outline's outer
  // half sits under the borders drawn below.
  const seen = viewBox(4 / k);
  bctx.lineJoin = "round";
  bctx.lineWidth = 1 / k;
  for (const { fill, path, box } of areaBatches) {
    if (!boxesMeet(box, seen)) continue;
    bctx.fillStyle = bctx.strokeStyle = fill;
    bctx.fill(path);
    bctx.stroke(path);
  }
  bctx.globalAlpha = AREA_ALPHA;
  if (anim) {
    const t = Math.min(1, (now - anim.t0) / anim.dur);
    const e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    for (const a of anim.cells) {
      if (!a.to && !a.from) continue;
      const f = a.from || a.to, g = a.to || a.from;
      const rgb = f.map((v, n) => Math.round(v + (g[n] - v) * e));
      bctx.globalAlpha = 0.9 * (a.to ? (a.from ? 1 : e) : 1 - e);
      bctx.fillStyle = `rgb(${rgb})`;
      bctx.fill(cellPath[a.i]);
      // flash
      if (a.to && t < 1) {
        bctx.globalAlpha = 0.55 * Math.sin(Math.PI * t);
        bctx.fillStyle = "#ffffff";
        bctx.fill(cellPath[a.i]);
      }
    }
    if (t >= 1) { anim = null; rebuildTerritory(); }
  }
  bctx.globalAlpha = 1;
  // The old border around the Clans' pre-invasion pockets: an even gap on the pocket side,
  // then (after the ordinary borders) a white dashed line on a dark casing, sized in screen pixels.
  bctx.save();
  bctx.lineCap = "round";
  bctx.lineJoin = "round";
  bctx.clip(holdingPath);
  bctx.strokeStyle = BG;
  bctx.lineWidth = (2 * Math.max(1.5, Math.min(HOLDING_GAP_PX, HOLDING_GAP * k))) / k;
  bctx.stroke(holdingEdge);
  bctx.restore();
  bctx.strokeStyle = "rgba(3,5,9,0.95)";
  bctx.lineWidth = Math.max(0.9, Math.min(2.2, k * 0.5)) / k;
  bctx.lineJoin = "round";
  bctx.stroke(borderPath);
  // The dashes go over the ordinary borders, which often run along the same edge.
  bctx.save();
  bctx.lineCap = "round";
  bctx.strokeStyle = "rgba(8,11,16,0.9)";
  bctx.lineWidth = 5 / k;
  bctx.stroke(holdingEdge);
  bctx.setLineDash([8 / k, 5 / k]);
  bctx.lineCap = "butt";
  bctx.strokeStyle = "rgba(255,255,255,0.95)";
  bctx.lineWidth = 2.2 / k;
  bctx.stroke(holdingEdge);
  bctx.restore();
  // Corridor ribbons: a dark edge where they cross other territory, then the Clan's colour.
  if (ribbonPaths.size) {
    const edge = bctx.lineWidth;
    bctx.lineCap = "round";
    for (const [c, p] of ribbonPaths) {
      bctx.save();
      // Everything on screen but the Clan's own land (a rect the size of the view: a huge one
      // turns into enormous canvas coordinates when zoomed in).
      const outside = new Path2D();
      outside.rect(seen[0], seen[1], seen[2] - seen[0], seen[3] - seen[1]);
      if (factionPaths.has(c)) outside.addPath(factionPaths.get(c));
      bctx.clip(outside, "evenodd");
      bctx.lineWidth = CORRIDOR_W + 2 * edge;
      bctx.stroke(p);
      bctx.restore();
      bctx.globalAlpha = 0.9;
      bctx.strokeStyle = fcolor(c);
      bctx.lineWidth = CORRIDOR_W;
      bctx.stroke(p);
      bctx.globalAlpha = 1;
      bctx.strokeStyle = "rgba(3,5,9,0.95)";
    }
    bctx.lineWidth = edge;
    bctx.lineCap = "butt";
  }

  // Contested worlds: stripes in the attacker's colour over the holder's.
  // The pattern is scaled back by 1/k so stripes keep the same size on screen at any zoom.
  for (const [i, by] of contestedNow) {
    const pat = bctx.createPattern(stripeTile(fcolor(by)), "repeat");
    pat.setTransform(new DOMMatrix().scale(1 / k));
    bctx.fillStyle = pat;
    bctx.fill(cellPath[i]);
    bctx.strokeStyle = fcolor(by);
    bctx.lineWidth = 1.6 / k;
    bctx.stroke(cellPath[i]);
  }

  // Worlds and labels, in screen space
  bctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (showGrid) drawGrid(bctx, k);
  const r = Math.max(0.9, Math.min(3.2, k * 0.75)) * mapScale();
  const dots = new Path2D();
  const vis = [];
  for (let i = 0; i < N; i++) {
    if (HIDDEN.has(owner[i])) continue;
    const [x, y] = toScreen(SX[i], SY[i]);
    if (x < -20 || y < -20 || x > W + 20 || y > H + 20) continue;
    dots.moveTo(x + r, y); dots.arc(x, y, r, 0, Math.PI * 2);
    vis.push([i, x, y]);
  }
  bctx.fillStyle = "rgba(255,255,255,0.92)";
  bctx.strokeStyle = "rgba(0,0,0,0.65)";
  bctx.lineWidth = 1;
  bctx.fill(dots);
  if (r > 1.6) bctx.stroke(dots);

  // Important worlds
  const ks = keyScale(k);
  const markR = new Map(); // world -> radius of whatever is drawn on it, so labels keep clear
  if (showKeys) {
    for (const [i, kw] of keyOf) {
      if (!keyVisible(kw, k)) continue;
      const [x, y] = toScreen(SX[i], SY[i]);
      if (x < -20 || y < -20 || x > W + 20 || y > H + 20) continue;
      drawKeystone(bctx, x, y, kw, ks);
      markR.set(i, keyRadius(kw, ks));
    }
  }
  if (spot) drawSpot(k);
  if (routeShown()) drawRoute(bctx);
  drawLabels(vis, r, markR);
}

// ---------- Scale grid ----------
// Squares of one jump (30 ly), lines through Terra, a stronger line every 5 jumps (150 ly).
// Off at first; the Grid box in the Order of Battle turns it on, and it's remembered.
const JUMP_LY = 30;
const GRID_KEY = "aywdis.grid";
let showGrid = false;
try { showGrid = localStorage.getItem(GRID_KEY) === "1"; } catch { /* off */ }
function drawGrid(g, k) {
  const x0 = view.cx - W / 2 / k, x1 = view.cx + W / 2 / k;
  const y0 = view.cy - H / 2 / k, y1 = view.cy + H / 2 / k;
  // Each line is a dark pixel beside a light one, so it shows on bright territory and on the
  // dark background alike. Lines closer than a few pixels apart are skipped.
  const lines = (step, alpha) => {
    if (step * k < 7) return;
    for (const [off, col] of [[0.5, `rgba(0,0,0,${alpha * 1.6})`], [1.5, `rgba(255,255,255,${alpha})`]]) {
      g.beginPath();
      for (let x = Math.ceil(x0 / step) * step; x <= x1; x += step) { const sx = Math.round((x - view.cx) * k + W / 2) + off; g.moveTo(sx, 0); g.lineTo(sx, H); }
      for (let y = Math.ceil(y0 / step) * step; y <= y1; y += step) { const sy = Math.round((view.cy - y) * k + H / 2) + off; g.moveTo(0, sy); g.lineTo(W, sy); }
      g.strokeStyle = col;
      g.lineWidth = 1;
      g.stroke();
    }
  };
  lines(JUMP_LY, 0.14);
  lines(JUMP_LY * 5, 0.3);
}

// One jump around the picked world: a red dashed circle 30 ly across in radius, named once it's big enough.
const JUMP_RED = "#ff4040";
function jumpRing(c, i) {
  const [x, y] = toScreen(SX[i], SY[i]);
  const r = JUMP_LY * view.k;
  c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2);
  c.fillStyle = "rgba(255,64,64,0.08)"; c.fill();
  c.setLineDash([]); c.strokeStyle = "rgba(0,0,0,.65)"; c.lineWidth = 4; c.stroke();
  c.setLineDash([7, 5]); c.strokeStyle = JUMP_RED; c.lineWidth = 2; c.stroke();
  c.setLineDash([]);
  if (r < 34) return;
  const text = "1 JUMP · 30 LY";
  c.font = `700 11px ${MAP_FONT}`;
  const w = c.measureText(text).width + 10, ty = y - r;
  c.fillStyle = "rgba(8,11,16,.9)";
  c.fillRect(x - w / 2, ty - 8, w, 16);
  c.strokeStyle = JUMP_RED; c.lineWidth = 1;
  c.strokeRect(x - w / 2 + 0.5, ty - 7.5, w - 1, 15);
  c.fillStyle = "#ffb3b3"; c.textAlign = "center"; c.textBaseline = "middle";
  c.fillText(text, x, ty + 0.5);
  c.textAlign = "start"; c.textBaseline = "alphabetic";
}

const stripeCache = new Map();
function stripeTile(color) {
  if (!stripeCache.has(color)) {
    const s = 10, c = document.createElement("canvas");
    c.width = c.height = s;
    const g = c.getContext("2d", CANVAS_OPTS);
    g.strokeStyle = color;
    g.lineWidth = 3;
    g.beginPath();
    for (const o of [-s, 0, s]) { g.moveTo(o, s); g.lineTo(o + s, 0); }
    g.stroke();
    stripeCache.set(color, c);
  }
  return stripeCache.get(color);
}

// ---------- Labels ----------
// Text grows a little as you zoom in (it never shrinks when more names appear),
// each label tries right, left, above and below its world and is skipped if it
// would cover another label, a marker or a world dot.
// Monitors are seen from further away than phones, so world dots, stars and names are drawn larger there.
const mapScale = () => (narrow() ? 1 : 1.2);
const keyScale = (k) => Math.min(1.25, Math.max(0.8, k / 2)) * mapScale();
function keyVisible(kw, k) {
  if (kw.capital === "major") return true;
  return k >= (kw.capital ? 0.7 : 1.0);
}
function keyRadius(kw, sc) {
  if (kw.capital === "major") return 10.5 * sc;
  if (kw.capital === "minor") return 9 * sc + 1;
  const st = KEY_STYLE[kw.tier] || KEY_STYLE.useful;
  return st.o * sc + (kw.capital === "regional" ? 5 : 1);
}
// When each kind of world gets a name (zoom level k)
const LABEL_FROM = { tracker: 0.5, route: 0.5, major: 0.5, event: 1.0, minor: 0.8, regional: 1.0, rare: 1.25, critical: 1.4, useful: 1.55, other: 1.7 };
const labelFont = (k) => Math.round(Math.max(11, Math.min(15, 10 + k * 0.6)) * mapScale());

// Where each shown character is now, with the box of their name tag. A tag that would
// cover another tag or another character's diamond (two characters on one world, or
// close by) is stacked upwards, with a stalk down to its world.
function trackerSpots() {
  const spots = [];
  for (const t of shownTrackers()) {
    const path = trackerPath(cur, t.id);
    if (!path.length) continue;
    const i = path[path.length - 1].i;
    const [x, y] = toScreen(SX[i], SY[i]);
    spots.push({ t, i, x, y, w: textWidth(bctx, TRACKER_FONT, t.label) + 22 });
  }
  placeTags(spots).forEach((pill, n) => { spots[n].pill = pill; });
  return spots;
}
const MAP_FONT = '"Chakra Petch", system-ui, sans-serif';
const TRACKER_FONT = `700 12px ${MAP_FONT}`;

// Text widths are measured once per font and name (measureText is slow on phones).
// The cache is cleared when the web fonts finish loading.
const widthCache = new Map();
function textWidth(c, font, text) {
  const key = font + "|" + text;
  let w = widthCache.get(key);
  if (w === undefined) {
    c.font = font;
    w = c.measureText(text).width;
    if (widthCache.size > 20000) widthCache.clear();
    widthCache.set(key, w);
  }
  return w;
}

// Screen boxes of the panels, so names flip away from them. Refreshed by a
// ResizeObserver (panels open, fold, change content) rather than read every frame.
let uiRects = [];
function refreshUiRects() {
  uiRects = [];
  for (const el of document.querySelectorAll(".ui")) {
    if (el.hidden || !el.getClientRects().length) continue;
    const b = el.getBoundingClientRect();
    if (b.width && b.height) uiRects.push([b.left - 2, b.top - 2, b.right + 2, b.bottom + 2]);
  }
  baseDirty = true;
}

// While the map is moving, only important names are placed; the rest come back when it stops.
let lastWheel = 0;
const busy = () => !!(flight || pinch || (drag && moved) || performance.now() - lastWheel < 160);
let exporting = false; // drawing for "Save image": ignore the panels

function drawLabels(vis, dotR, markR) {
  const k = view.k;
  // Obstacles live in a coarse grid so collision checks stay fast.
  // Plain world dots go in a separate grid that only plain names avoid, so
  // capitals and markers still get named where worlds are packed tight.
  const CELL = 48, hard = new Map(), soft = new Map();
  const cellsOf = (b, fn) => {
    for (let gx = Math.floor(b[0] / CELL); gx <= Math.floor(b[2] / CELL); gx++)
      for (let gy = Math.floor(b[1] / CELL); gy <= Math.floor(b[3] / CELL); gy++) fn(gx * 4099 + gy);
  };
  const add = (b, grid = hard) => cellsOf(b, (key) => (grid.get(key) || grid.set(key, []).get(key)).push(b));
  const hitIn = (grid, b) => {
    let hit = false;
    cellsOf(b, (key) => {
      if (hit) return;
      for (const o of grid.get(key) || []) if (b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1]) { hit = true; return; }
    });
    return hit;
  };
  const blocked = (b, plain) =>
    b[0] < 2 || b[1] < 2 || b[2] > W - 2 || b[3] > H - 2 || hitIn(hard, b) || (plain && hitIn(soft, b));

  // What is drawn on each world: this chapter's markers, characters, important worlds, plain dots.
  const evNow = new Set();
  if (cur >= 0) for (const ev of steps[cur].events) if (ev.i !== undefined) evNow.add(ev.i);
  const spots = trackerSpots();
  const at = new Set(spots.map((sp) => sp.i));
  const onRoute = routeShown() ? route.nodes : new Map(); // star -> the radius drawn on it
  const radius = (i) => (onRoute.has(i) ? Math.max(onRoute.get(i), at.has(i) ? 14 : 0, markR.get(i) || 0) : at.has(i) || i === pinned ? Math.max(14, markR.get(i) || 0) : evNow.has(i) ? Math.max(11, markR.get(i) || 0) : markR.get(i) || dotR + 1);
  // Names don't hide under the panels; they flip to the open side instead.
  if (!exporting) for (const b of uiRects) add(b);
  const marked = (i) => onRoute.has(i) || at.has(i) || i === pinned || evNow.has(i) || markR.has(i);
  for (const [i, x, y] of vis) { const m = radius(i); add([x - m, y - m, x + m, y + m], marked(i) ? hard : soft); }
  for (const sp of spots) add(sp.pill);
  for (const [i, x, y] of vis) if (evNow.has(i) && at.has(i)) add([x - BESIDE - 10, y - 10, x - 12, y + 10]);
  // Stars on the route that the map doesn't otherwise show.
  const bare = [...onRoute.keys()].filter((i) => !onMap(i)).map((i) => [i, ...toScreen(nodeX(i), nodeY(i))]);
  for (const [i, x, y] of bare) { const m = radius(i); add([x - m, y - m, x + m, y + m]); }

  // Who gets a name, most important first.
  const kindOf = (i) => {
    if (at.has(i)) return "tracker";
    if (onRoute.has(i)) return "route";
    const kw = showKeys ? keyOf.get(i) : null;
    if (kw?.capital === "major") return "major";
    if (evNow.has(i)) return "event";
    if (kw) return kw.capital || kw.tier || "other";
    return "other";
  };
  const rank = { tracker: -1, route: -0.5, major: 0, event: 1, minor: 2, regional: 3, rare: 4, critical: 5, useful: 6, other: 7 };
  const list = [];
  const quick = !exporting && busy();
  for (const v of vis) {
    const kind = kindOf(v[0]);
    if (k < LABEL_FROM[kind]) continue;
    if (kind === "other" && vis.length > 1500 && !exporting) continue;
    if (quick && rank[kind] > 3) continue;
    list.push([rank[kind], kind, ...v]);
  }
  if (k >= LABEL_FROM.other && !quick) for (const v of bare) list.push([rank.other, "star", ...v]);
  list.sort((a, b) => a[0] - b[0]);

  const fs = labelFont(k);
  bctx.textBaseline = "middle";
  bctx.textAlign = "left";
  bctx.lineJoin = "round";
  for (const [rk, kind, i, x, y] of list) {
    const big = rk <= 3;
    const size = kind === "major" ? fs + 2 : big ? fs + 1 : fs;
    const font = `${big || kind === "rare" ? 700 : 600} ${size}px ${MAP_FONT}`;
    const label = nodeName(i);
    const w = textWidth(bctx, font, label), h = size + 2;
    bctx.font = font;
    const m = radius(i), gap = 3;
    const tries = [
      [x + m + gap, y - h / 2],                 // right
      [x - m - gap - w, y - h / 2],             // left
      [x - w / 2, y - m - gap - h],             // above
      [x - w / 2, y + m + gap],                 // below
    ];
    for (const [lx, ly] of tries) {
      const box = [lx - 1, ly, lx + w + 1, ly + h];
      if (blocked(box, kind === "other")) continue;
      add(box);
      const ty = ly + h / 2;
      bctx.lineWidth = 3.5;
      bctx.strokeStyle = "rgba(4,6,10,0.85)";
      bctx.strokeText(label, lx, ty);
      bctx.fillStyle = kind === "major" || big && kind !== "event" && kind !== "route" ? "#ffe9a8" : kind === "event" || kind === "route" || kind === "tracker" ? "#ffffff" : rk <= 6 ? "#f3f0e4" : "rgba(255,255,255,0.86)";
      bctx.fillText(label, lx, ty);
      break;
    }
  }
}

let hot = -1, hotUntil = 0, hover = -1, pinned = -1;
const BESIDE = 22; // how far left of a world its battle mark goes when a character is standing on it
function drawMarkers(now, c = ctx) {
  if (cur < 0) return;
  const st = steps[cur];
  const pulse = still ? 0.5 : (Math.sin(now / 320) + 1) / 2;
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  // Worlds taken earlier in this wave: small faint rings, so the wave's shape stays visible.
  const w = waveAt(cur);
  if (w) {
    c.globalAlpha = 0.55;
    for (let si = w.a; si < cur; si++) for (const ev of steps[si].events) {
      if (ev.i === undefined || ev.type !== "taken") continue;
      const [x, y] = toScreen(SX[ev.i], SY[ev.i]);
      if (x < -20 || y < -20 || x > W + 20 || y > H + 20) continue;
      c.beginPath(); c.arc(x, y, 4.5, 0, Math.PI * 2);
      c.strokeStyle = "rgba(0,0,0,0.7)"; c.lineWidth = 3; c.stroke();
      c.strokeStyle = fcolor(ev.by); c.lineWidth = 1.4; c.stroke();
    }
    c.globalAlpha = 1;
  }
  const seen = new Set(), at = new Set(trackerSpots().map((sp) => sp.i));
  for (const ev of st.events) {
    if (ev.i === undefined) continue;
    const [wx, y] = toScreen(SX[ev.i], SY[ev.i]);
    const x = ev.type !== "taken" && at.has(ev.i) ? wx - BESIDE : wx;
    if (x < -30 || y < -30 || x > W + 30 || y > H + 30) continue;
    if (ev.type === "taken") {
      c.beginPath();
      c.arc(x, y, 5 + pulse * 3.5, 0, Math.PI * 2);
      c.strokeStyle = "rgba(0,0,0,0.8)"; c.lineWidth = 4; c.stroke();
      c.strokeStyle = fcolor(ev.by); c.lineWidth = 2; c.stroke();
    } else if (ev.type === "retaken") {
      drawX(c, x, y, 5.5);
    } else if (ev.type === "defended") {
      if (seen.has(ev.i)) continue;
      drawShield(c, x, y - 1, 7.5);
    } else if (ev.type === "contested" || ev.type === "raided") {
      drawSwords(c, x, y, 6.5, fcolor(ev.by));
    }
    seen.add(ev.i);
  }
}
// Two crossed blades: fighting has started but the world hasn't fallen, or a raid on it.
function drawSwords(c, x, y, s, color) {
  c.lineCap = "round";
  c.beginPath();
  c.moveTo(x - s, y + s); c.lineTo(x + s, y - s);
  c.moveTo(x + s, y + s); c.lineTo(x - s, y - s);
  c.moveTo(x - s - 1, y + s * 0.35); c.lineTo(x - s * 0.35, y + s + 1);
  c.moveTo(x + s + 1, y + s * 0.35); c.lineTo(x + s * 0.35, y + s + 1);
  c.strokeStyle = "rgba(0,0,0,0.85)"; c.lineWidth = 5; c.stroke();
  c.strokeStyle = color; c.lineWidth = 2.2; c.stroke();
}
function drawX(c, x, y, s) {
  c.lineCap = "round";
  c.beginPath(); c.moveTo(x - s, y - s); c.lineTo(x + s, y + s); c.moveTo(x + s, y - s); c.lineTo(x - s, y + s);
  c.strokeStyle = "rgba(0,0,0,0.85)"; c.lineWidth = 5; c.stroke();
  c.strokeStyle = "#ffffff"; c.lineWidth = 2.2; c.stroke();
}
function shieldPath(c, x, y, s) {
  c.beginPath();
  c.moveTo(x, y - s);
  c.lineTo(x + s * 0.85, y - s * 0.6);
  c.lineTo(x + s * 0.75, y + s * 0.25);
  c.quadraticCurveTo(x + s * 0.45, y + s * 0.85, x, y + s * 1.05);
  c.quadraticCurveTo(x - s * 0.45, y + s * 0.85, x - s * 0.75, y + s * 0.25);
  c.lineTo(x - s * 0.85, y - s * 0.6);
  c.closePath();
}
function drawShield(c, x, y, s) {
  shieldPath(c, x, y, s);
  c.fillStyle = "#111"; c.fill();
  c.strokeStyle = "#ffffff"; c.lineWidth = 1.8; c.stroke();
}
function ring(c, i, color, rad) {
  const [x, y] = toScreen(SX[i], SY[i]);
  c.beginPath(); c.arc(x, y, rad, 0, Math.PI * 2);
  c.strokeStyle = "rgba(0,0,0,.8)"; c.lineWidth = 5; c.stroke();
  c.strokeStyle = color; c.lineWidth = 2.5; c.stroke();
}

function starPath(c, x, y, points, outer, inner) {
  c.beginPath();
  for (let n = 0; n < points * 2; n++) {
    const r = n % 2 ? inner : outer;
    const a = -Math.PI / 2 + (n * Math.PI) / points;
    const px = x + r * Math.cos(a), py = y + r * Math.sin(a);
    n ? c.lineTo(px, py) : c.moveTo(px, py);
  }
  c.closePath();
}
const KEY_STYLE = {
  rare: { p: 8, o: 7.5, i: 3.4, fill: "#ffffff" },
  critical: { p: 6, o: 6.5, i: 3.2, fill: "#ffffff" },
  useful: { p: 5, o: 5.5, i: 2.4, fill: "#ffffff" },
};
const GOLD = "#ffd84a";
// kw = { tier?: rare|critical|useful, capital?: major|minor|regional }
function drawKeystone(c, x, y, kw, scale = 1) {
  c.lineJoin = "round";
  if (kw.capital === "major") {
    starPath(c, x, y, 12, 10.5 * scale, 6 * scale);
    c.strokeStyle = "rgba(0,0,0,0.9)"; c.lineWidth = 3; c.stroke();
    c.fillStyle = GOLD; c.fill();
    c.beginPath(); c.arc(x, y, 3.2 * scale, 0, Math.PI * 2);
    c.fillStyle = "#1a1405"; c.fill();
    return;
  }
  const st = KEY_STYLE[kw.tier] || KEY_STYLE.useful;
  if (kw.capital === "minor") {
    // State capital: dark disc with a gold rim, star inside
    c.beginPath(); c.arc(x, y, 9 * scale, 0, Math.PI * 2);
    c.fillStyle = "#14110a"; c.fill();
    c.strokeStyle = "rgba(0,0,0,0.9)"; c.lineWidth = 4; c.stroke();
    c.strokeStyle = GOLD; c.lineWidth = 2; c.stroke();
    starPath(c, x, y, st.p, st.o * scale * 0.85, st.i * scale * 0.85);
    c.fillStyle = kw.tier ? st.fill : GOLD; c.fill();
    return;
  }
  starPath(c, x, y, st.p, st.o * scale, st.i * scale);
  c.strokeStyle = "rgba(0,0,0,0.9)"; c.lineWidth = 3; c.stroke();
  c.fillStyle = st.fill; c.fill();
  if (kw.capital === "regional") {
    c.beginPath(); c.arc(x, y, st.o * scale + 3.5, 0, Math.PI * 2);
    c.strokeStyle = "rgba(0,0,0,0.85)"; c.lineWidth = 3.5; c.stroke();
    c.strokeStyle = GOLD; c.lineWidth = 1.4; c.stroke();
  }
}
// Small <img> of a keystone glyph, for the legend and tooltip.
const keyIconCache = new Map();
function KEY_ICON(kw) {
  const id = `${kw.tier || ""}/${kw.capital || ""}`;
  if (!keyIconCache.has(id)) {
    const cv = document.createElement("canvas");
    cv.width = cv.height = 48;
    const g = cv.getContext("2d", CANVAS_OPTS);
    g.scale(2, 2);
    drawKeystone(g, 12, 12, kw, 0.95);
    keyIconCache.set(id, cv.toDataURL());
  }
  return `<img class="kicon" src="${keyIconCache.get(id)}" width="18" height="18" alt="">`;
}
function keyText(kw) {
  return [kw.capital && keystones.capitals?.[kw.capital], kw.tier && keystones.tiers?.[kw.tier]].filter(Boolean).join(" · ");
}

// Where a character has been, up to chapter index s: [{i, date, note, step}]
const trackerPath = (s, id) => (routes.get(id) || []).filter((m) => m.step <= s);
// Every shown character's route: trails first, then markers and name tags on top.
function drawTrackers(now, c = ctx) {
  const spots = trackerSpots();
  if (!spots.length) return;
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  for (const { t } of spots) {
    const mode = trailOf(t.id);
    if (mode === "off") continue;
    let pts = trackerPath(cur, t.id).map((m) => toScreen(SX[m.i], SY[m.i]));
    if (mode === "recent") pts = pts.slice(-(RECENT_MOVES + 1));
    if (pts.length < 2) continue;
    c.beginPath();
    pts.forEach(([x, y], n) => (n ? c.lineTo(x, y) : c.moveTo(x, y)));
    c.setLineDash([]);
    c.strokeStyle = "rgba(0,0,0,0.75)"; c.lineWidth = 4.5; c.stroke();
    c.setLineDash([6, 5]);
    c.lineDashOffset = still ? 0 : -now / 60;
    c.strokeStyle = t.color; c.lineWidth = 2; c.stroke();
    c.setLineDash([]);
    for (const [x, y] of pts.slice(0, -1)) {
      c.beginPath(); c.arc(x, y, 3, 0, Math.PI * 2);
      c.fillStyle = t.color; c.fill(); c.strokeStyle = "#000"; c.lineWidth = 1.5; c.stroke();
    }
  }
  for (const { t, x, y, pill } of spots) {
    if (!still) {
      const p = (Math.sin(now / 400) + 1) / 2;
      c.beginPath(); c.arc(x, y, 10 + p * 5, 0, Math.PI * 2);
      c.strokeStyle = `rgba(255,255,255,${0.6 - p * 0.45})`; c.lineWidth = 2; c.stroke();
    }
    diamond(c, x, y, 7, t.color);
    // A stalk to the world when the name tag had to be stacked higher.
    if (pill[1] < y - 31) {
      c.beginPath(); c.moveTo(x, y - 8); c.lineTo(x, pill[1] + 18);
      c.strokeStyle = "rgba(255,255,255,0.45)"; c.lineWidth = 1; c.stroke();
    }
  }
  // Name tags last, so stalks and diamonds never draw over them.
  for (const { t, pill } of spots) {
    const [x0, y0, x1] = pill, w = x1 - x0;
    c.fillStyle = "rgba(0,0,0,0.85)";
    c.beginPath(); c.roundRect(x0, y0, w, 18, 9); c.fill();
    c.strokeStyle = t.color; c.lineWidth = 1.2; c.stroke();
    c.beginPath(); c.arc(x0 + 9, y0 + 9, 3, 0, Math.PI * 2); c.fillStyle = t.color; c.fill();
    c.font = TRACKER_FONT;
    c.textBaseline = "middle";
    c.textAlign = "left";
    c.fillStyle = "#fff"; c.fillText(t.label, x0 + 16, y0 + 9.5);
  }
}
function diamond(c, x, y, s, color = "#e3262b") {
  c.beginPath(); c.moveTo(x, y - s); c.lineTo(x + s, y); c.lineTo(x, y + s); c.lineTo(x - s, y); c.closePath();
  c.fillStyle = "#ffffff"; c.fill();
  c.strokeStyle = "#000"; c.lineWidth = 2.5; c.stroke();
  c.beginPath(); c.arc(x, y, s * 0.38, 0, Math.PI * 2); c.fillStyle = color; c.fill();
}

let wasBusy = false, lastFrame = 0, lastRings = "";
const IDLE_MS = 66; // idle animation: about 15 frames a second
let frozen = false; // a timelapse is drawing into the shared canvases
function frameLoop(now) {
  if (frozen) { requestAnimationFrame(frameLoop); return; }
  // With nobody touching the map only the trail dashes and marker pulses move: draw those about
  // 15 times a second to save battery, and with reduced motion (nothing moves) only when a ring
  // on top changes. Dragging, zooming, flights, chapter changes and Play get every frame.
  const rings = `${hover}|${hot >= 0 && now < hotUntil ? hot : -1}|${pinned}`;
  if (!(flight || anim || baseDirty || wasBusy || playTimer || busy()) && (still ? rings === lastRings : now - lastFrame < IDLE_MS)) {
    requestAnimationFrame(frameLoop);
    return;
  }
  lastFrame = now;
  lastRings = rings;
  if (flight) {
    const t = Math.min(1, (now - flight.t0) / flight.dur);
    const e = 1 - Math.pow(1 - t, 3);
    const lk = Math.log(flight.from.k) + (Math.log(flight.to.k) - Math.log(flight.from.k)) * e;
    view.k = Math.exp(lk);
    view.cx = flight.from.cx + (flight.to.cx - flight.from.cx) * e;
    view.cy = flight.from.cy + (flight.to.cy - flight.from.cy) * e;
    baseDirty = true;
    if (t >= 1) flight = null;
  }
  // When panning or zooming stops, redraw once with every name.
  const b = busy();
  if (wasBusy && !b) baseDirty = true;
  wasBusy = b;
  // Ask for the next frame first, so one bad frame can't stop the map for good.
  requestAnimationFrame(frameLoop);
  paint(now);
}
// The scale bar under the map follows the zoom; phones get a shorter one.
let scaleK = 0;
function updateScale() {
  scaleK = view.k;
  const { px, label } = scaleBar(view.k, narrow() ? 90 : 120);
  $("scaleLine").style.width = `${px.toFixed(1)}px`;
  $("scaleText").textContent = label;
}
// Draw a frame: the map (again, if it changed) and what moves on top of it.
function paint(now) {
  if (baseDirty || anim) { drawBase(now); baseDirty = false; }
  if (view.k !== scaleK) updateScale();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(base, 0, 0);
  drawMarkers(now);
  drawTrackers(now);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (pinned >= 0) { jumpRing(ctx, pinned); ring(ctx, pinned, "#f5c518", 12); }
  if (hot >= 0 && now < hotUntil) ring(ctx, hot, "#ffffff", 11 + (still ? 0 : 2 * Math.sin(now / 150)));
  if (hover >= 0) ring(ctx, hover, "#ffffff", 8);
}

// ---------- Step changes ----------
function setStep(next, { animate = true } = {}) {
  next = Math.max(-1, Math.min(limit, next)); // never past where the reader has read
  const prevOwner = owner;
  owner = ownersByStep[next + 1];
  contestedNow = contestedByStep[next + 1];
  const changed = [];
  for (let i = 0; i < N; i++) {
    const a = areaOwner(i, prevOwner), b = areaOwner(i);
    if (a !== b) changed.push({ i, from: HIDDEN.has(a) ? null : hexRgb(fcolor(a)), to: HIDDEN.has(b) ? null : hexRgb(fcolor(b)) });
  }
  cur = next;
  refreshKeys(curChapter());
  if (animate && !still && changed.length) {
    anim = { t0: performance.now(), dur: 900 / (playTimer ? playSpeed : 1), cells: changed }; // fades keep up with fast playback
    rebuildTerritory(new Set(changed.map((c) => c.i)));
  } else {
    anim = null;
    rebuildTerritory();
  }
  baseDirty = true;
  history.replaceState(null, "", cur < 0 ? location.pathname : `#${steps[cur].chapter ?? cur + 1}`);
  renderPanels();
  renderFollow();
  followCamera();
  if (route.on) planStops(); // worlds can appear or change hands
  savePlace();
}

// ---------- Where the reader left off ----------
// The chapter, the camera and who it follows are saved as the chapter changes and when the page is
// hidden or closed, and the plain address opens there again. Only a change is saved, so opening
// someone's chapter link and closing it again doesn't lose the reader's own place.
const PLACE_KEY = "aywdis.place";
let placeSaved = null; // what was last saved, or the place the page opened at; null until it has opened
const placeText = () => {
  const { cx, cy, k } = flight?.to ?? view, round = (n) => +n.toFixed(3);
  return JSON.stringify({ ch: cur < 0 ? 0 : chNum(cur), view: { cx: round(cx), cy: round(cy), k: round(k) }, follow: following });
};
function savePlace() {
  if (placeSaved === null || frozen) return;
  const now = placeText();
  if (now === placeSaved) return;
  placeSaved = now;
  try { localStorage.setItem(PLACE_KEY, now); } catch { /* opens at the last chapter read */ }
}
document.addEventListener("visibilitychange", () => { if (document.hidden) savePlace(); });
window.addEventListener("pagehide", savePlace);

// ---------- Panels ----------
// Dates are spelled out: "29 September 3050" (fmtDate, in model.js).
const fmtDay = (d) => fmtDate(d).replace(/ \d+$/, "");

const swatch = (c) => `<span class="dot" style="background:${fcolor(c)}"></span>`;
const ICON_X = `<svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M3 3l8 8M11 3l-8 8" stroke="#000" stroke-width="4.5" stroke-linecap="round"/><path d="M3 3l8 8M11 3l-8 8" stroke="#fff" stroke-width="2" stroke-linecap="round"/></svg>`;
const ICON_SHIELD = `<svg width="14" height="14" viewBox="-7 -7 14 14" aria-hidden="true"><path d="M0-6.2L5.3-3.7 4.6 1.6Q2.8 5.3 0 6.5-2.8 5.3-4.6 1.6L-5.3-3.7Z" fill="#111" stroke="#fff" stroke-width="1.4"/></svg>`;
const iconRing = (c) => `<svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><circle cx="7" cy="7" r="5" fill="none" stroke="#000" stroke-width="4"/><circle cx="7" cy="7" r="5" fill="none" stroke="${fcolor(c)}" stroke-width="2"/></svg>`;
const ICON_EARLIER = `<svg width="14" height="14" viewBox="0 0 14 14" opacity=".6" aria-hidden="true"><circle cx="7" cy="7" r="3.5" fill="none" stroke="#000" stroke-width="3"/><circle cx="7" cy="7" r="3.5" fill="none" stroke="#f4b6c0" stroke-width="1.4"/></svg>`;
const iconDiamond = (color = "#e3262b") => `<svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M7 1L13 7 7 13 1 7Z" fill="#fff" stroke="#000" stroke-width="1.6"/><circle cx="7" cy="7" r="2.3" fill="${color}"/></svg>`;
// "Name here 3 May 3050, ..." lines for the tooltip and world card: every character who has been to world i.
function visitLines(i, cls) {
  return trackers.map((t) => {
    const v = trackerPath(cur, t.id).filter((m) => m.i === i);
    return v.length ? `<div class="${cls}">${iconDiamond(t.color)}<span>${esc(t.name)} here ${v.map((m) => fmtDate(m.date)).join(", ")}</span></div>` : "";
  }).join("");
}
const iconSwords = (c) => `<svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M2 12L12 2M12 12L2 2M1 8.5L5.5 13M13 8.5L8.5 13" stroke="#000" stroke-width="4" stroke-linecap="round"/><path d="M2 12L12 2M12 12L2 2M1 8.5L5.5 13M13 8.5L8.5 13" stroke="${fcolor(c)}" stroke-width="1.8" stroke-linecap="round"/></svg>`;
const ICON_FOLLOW = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="6.5"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/><path d="M12 1.5v4M12 18.5v4M1.5 12h4M18.5 12h4"/></svg>`;
const ICON_STRIPES = `<svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><defs><pattern id="stp" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="5" height="5" fill="#e3262b"/><rect width="2.2" height="5" fill="#f4b6c0"/></pattern></defs><rect x="1" y="1" width="12" height="12" fill="url(#stp)" stroke="#f4b6c0" stroke-width="1.2"/></svg>`;
function evIcon(ev) {
  return ev.type === "taken" || ev.type === "transfer" ? iconRing(ev.by) : ev.type === "retaken" ? ICON_X : ev.type === "contested" || ev.type === "raided" ? iconSwords(ev.by) : ICON_SHIELD;
}
function evText(ev) {
  if (ev.type === "transfer") {
    const how = HIDDEN.has(ev.from) ? `Settled by ${esc(fname(ev.by))}` : `Passed to ${esc(fname(ev.by))} from ${esc(fname(ev.from))}`;
    return how + (ev.note ? ` · ${esc(ev.note)}` : "");
  }
  if (ev.type === "taken") return `Taken by ${esc(fname(ev.by))} from ${esc(fname(ev.from))}`;
  if (ev.type === "retaken") return `Retaken by ${esc(fname(ev.by))} from ${esc(fname(ev.from))}`;
  if (ev.type === "contested") return `${esc(fname(ev.by))} attacks; ${esc(fname(ev.from))} fights on`;
  if (ev.type === "raided") return `Raided by ${esc(fname(ev.by))}; still held by ${esc(fname(ev.from))}`;
  return `${esc(fname(ev.by))} attack held off by ${esc(fname(ev.from))}`;
}
// Short faction names for the contact log: "WOLF ← FC".
const SHORT = { CS: "ComStar", CCS: "Sun-Tzu", CJF: "Falcon", CGB: "Bear", CSJ: "Jaguar", CSV: "Viper", CDS: "Shark", CHH: "Horses", CSR: "Raven", CCO: "Coyote", CIH: "Ice Hellion", CGS: "Goliath" };
const short = (c) => (SHORT[c] || (isClan(c) ? fname(c).replace(/^Clan\s+/, "") : c)).toUpperCase();
function evShort(ev) {
  if (ev.type === "taken") return `${short(ev.by)} ← ${short(ev.from)}`;
  if (ev.type === "retaken") return `${short(ev.by)} retakes`.toUpperCase();
  if (ev.type === "contested") return `${short(ev.by)} vs ${short(ev.from)}`.toUpperCase();
  if (ev.type === "raided") return `${short(ev.by)} raid`.toUpperCase();
  return `${short(ev.from)} holds`.toUpperCase();
}
const evColor = (ev) => fcolor(ev.type === "defended" ? ev.from : ev.by);
const evClan = (ev) => (ev.type === "retaken" ? ev.from : ev.by); // for the by-clan grouping
const pad2 = (n) => String(n).padStart(2, "0");

let feedScope = ["step", "wave", "all"].includes(prefs.scope) ? prefs.scope : "step";
let feedSort = prefs.sort === "clan" ? "clan" : "date";

// Worlds each faction holds (inside the Inner Sphere area), for the order of battle.
const heldCounts = (own) => countHeld(own, SX, SY, clanSpace, IS_RADIUS);
const groupHeld = (held) => groupHeldBy(held, legendGroup);
const startHeld = heldCounts(startOwner);
const startGroups = groupHeld(startHeld);
const arrivals = clanArrivals(ownersByStep, isClan, holding);

function renderPanels() {
  const st = steps[cur];
  const w = st ? waveAt(cur) : null;

  // Top bar
  $("nowStep").textContent = st ? `Ch ${st.chapter ?? cur + 1}` : "Start";
  const wv = $("nowWave");
  wv.textContent = st ? (w ? `${w.label} · ${cur - w.a + 1}/${w.b - w.a + 1}` : st.interlude || "Between waves") : timeline.start?.label || "Before the invasion";
  wv.classList.toggle("quiet", !w);
  $("nowDate").textContent = fmtDate(st ? st.date : timeline.start?.date);

  // Sitrep: plot points
  $("sitrepTitle").textContent = `Sitrep // ${st ? st.label : "Before the invasion"}`;
  const sub = $("sitrepSub");
  sub.hidden = !st?.title;
  sub.textContent = st?.title || "";
  const pl = (st ? st.plot : timeline.start?.plot) || [];
  $("plotList").innerHTML = pl.length
    ? pl.map((p, n) => {
        const o = typeof p === "string" ? { text: p } : p;
        const i = o.world ? byName.get(o.world) ?? byName.get(disp(o.world)) : undefined;
        // A plot point with a world is a button, so keyboards can reach it too.
        const text = i !== undefined
          ? `<button type="button" class="plot-go" title="Show ${esc(disp(systems[i].n))} on the map">${esc(o.text)}</button>`
          : `<span>${esc(o.text)}</span>`;
        return `<li${i !== undefined ? ` data-i="${i}" class="go"` : ""}><span class="no">${pad2(n + 1)}</span>${o.tracker ? iconDiamond(whoOf(o.tracker).color) : ""}${text}</li>`;
      }).join("")
    : `<li class="none">No plot points for this chapter yet.</li>`;
  // The events fold under a header naming the chapter (count shown while folded).
  $("plotFoldLabel").textContent = st ? `Chapter ${st.chapter ?? cur + 1}` : "Before the invasion";
  $("plotFoldCount").textContent = `${pl.length} event${pl.length === 1 ? "" : "s"}`;
  setPlotOpen(plotOpen);

  // A character's trail button: the route icon with the setting's word under it; a tap moves to the next setting.
  const trailBtn = (t) => {
    const m = trailOf(t.id), next = TRAIL_CYCLE[m];
    const tip = { off: "No trail", recent: `Trail: last ${RECENT_MOVES} moves`, full: "Trail: whole route" }[m];
    return `<button type="button" class="trail-tog ${m}" data-trail="${esc(t.id)}" aria-label="${esc(t.name)}'s trail: ${TRAIL_WORDS[m]}" title="${tip} · tap for ${TRAIL_WORDS[next]}" style="--c:${t.color}"><svg width="22" height="10" viewBox="0 0 22 10" aria-hidden="true"><path d="M2 8 L9 3 L20 5" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="3 2.5" stroke-linecap="round"/><circle cx="2" cy="8" r="1.8" fill="currentColor"/><circle cx="9" cy="3" r="1.8" fill="currentColor"/></svg><span>${TRAIL_WORDS[m]}</span></button>`;
  };
  // Follow: keeps the camera on this character.
  const followBtn = (t) => {
    const on = following === t.id;
    return `<button type="button" class="follow-btn${on ? " on" : ""}" data-follow="${esc(t.id)}" aria-pressed="${on}" aria-label="Follow ${esc(t.name)}" title="${on ? `Stop following ${esc(t.name)}` : `Follow ${esc(t.name)}: keep the camera on them`}" style="--c:${t.color}">${ICON_FOLLOW}</button>`;
  };
  // One switch for everyone's trail at once; it lights up when all of them match.
  const trailAll = () => {
    const modes = new Set(trackers.map((t) => trailOf(t.id)));
    const same = modes.size === 1 ? [...modes][0] : null;
    return `<span class="trail-all"><span class="trail-all-lab">All trails</span><span class="seg" role="group" aria-label="Every character's trail">${
      ["off", "recent", "full"].map((m) => `<button type="button" data-trail-all="${m}" class="${same === m ? "on" : ""}" aria-pressed="${same === m}" title="Set every trail to ${TRAIL_WORDS[m]}">${TRAIL_WORDS[m]}</button>`).join("")
    }</span></span>`;
  };
  // Characters: where each one is now, with a box to show or hide them on the map.
  // Everyone is listed from the start; those who haven't appeared yet get a dimmed row,
  // so they can be switched off before they turn up.
  const rowList = trackers.map((t) => {
    const path = trackerPath(cur, t.id);
    if (!path.length) {
      const on = isShown(t.id);
      return `<div class="track-row later${on ? "" : " off"}">
      <input type="checkbox" data-t="${esc(t.id)}" ${on ? "checked" : ""} aria-label="Show ${esc(t.name)} on the map once they appear" style="accent-color:${t.color}">
      <span class="track-btn" title="${esc(t.name)} hasn't appeared yet">${iconDiamond(t.color)}<span class="tb-txt"><b title="${esc(t.name)}">${esc(t.label)}</b><span class="where">Not yet</span></span></span>
      ${followBtn(t)}${trailBtn(t)}<span class="track-gap" aria-hidden="true"></span>
    </div>`;
    }
    const last = path[path.length - 1], on = isShown(t.id), world = disp(systems[last.i].n);
    const open = openHist.has(t.id), hid = `hist-${esc(t.id)}`;
    // Every place so far, newest first, under a line of totals. Each gives its date and how far the
    // move there was; the place links fly there, the chapter links jump to that chapter.
    let hist = "";
    if (open) {
      const j = journeyLegs(path, moveLength);
      const total = `<p class="hist-total">${j.legs.length} stop${j.legs.length === 1 ? "" : "s"} · ${j.worlds} world${j.worlds === 1 ? "" : "s"} · ${lyText(j.ly)} ${j.jumps !== null ? `travelled, at least ${jumpText(j.jumps)}` : `in straight lines${route.state === "loading" ? ", counting jumps…" : ""}`}</p>`;
      hist = `<div class="track-hist" id="${hid}">${total}<ol>${j.legs.map((m, n) => {
        const w = disp(systems[m.i].n);
        const ch = m.step < 0 ? `<span class="hist-ch">Start</span>` : `<button type="button" class="hist-ch" data-step="${m.step}" title="Go to ${esc(stepName(m.step))}">${esc(chShort(m.step))}</button>`;
        const leg = n === 0 ? "" : m.ly ? ` · ${lyText(m.ly)}${m.jumps !== null ? `, ${jumpText(m.jumps)}` : ""}` : " · same world";
        return `<li>${ch}<button type="button" class="hist-world" data-i="${m.i}" title="Show ${esc(w)} on the map">${esc(w)}</button><span class="hist-meta">${fmtDate(m.date)}${leg}</span>${m.note ? `<span class="hist-note">${esc(m.note)}</span>` : ""}</li>`;
      }).reverse().join("")}</ol></div>`;
    }
    return `<div class="track-row${on ? "" : " off"}">
      <input type="checkbox" data-t="${esc(t.id)}" ${on ? "checked" : ""} aria-label="Show ${esc(t.name)} on the map" style="accent-color:${t.color}">
      <button type="button" class="track-btn" data-i="${last.i}" title="Show ${esc(world)} on the map${last.note ? ` · ${esc(last.note)}` : ""} · ${fmtDate(last.date)}">${iconDiamond(t.color)}<span class="tb-txt"><b title="${esc(t.name)}">${esc(t.label)}</b><span class="where">${esc(world)}</span></span></button>
      ${followBtn(t)}${trailBtn(t)}
      <button type="button" class="hist-btn${open ? " on" : ""}" data-hist="${esc(t.id)}" aria-expanded="${open}" aria-controls="${hid}" aria-label="Places ${esc(t.name)} has been (${path.length})" title="Places ${esc(t.name)} has been">${path.length}<span aria-hidden="true">${open ? "▴" : "▾"}</span></button>
    </div>${hist}`;
  });
  // Only the first few characters are listed until the reader asks for the rest.
  const extra = rowList.length - TRACK_FEW;
  const moreBtn = extra > 0
    ? `<button type="button" class="track-more" aria-expanded="${trackMore}" title="${trackMore ? "List only the first " + TRACK_FEW : "List every tracked character"}">${trackMore ? "Show fewer ▴" : `Show ${extra} more ▾`}</button>`
    : "";
  const rowsT = (trackMore || extra <= 0 ? rowList : rowList.slice(0, TRACK_FEW)).join("") + moreBtn;
  $("nowWhere").innerHTML = rowsT
    ? `<div class="track-head"><button type="button" class="track-fold" aria-expanded="${trackOpen}" aria-controls="trackRows" title="${trackOpen ? "Hide" : "Show"} the tracked characters"><span class="caret" aria-hidden="true">${trackOpen ? "▾" : "▸"}</span>Tracking${trackOpen ? "" : `<em>${shownTrackers().filter((t) => trackerPath(cur, t.id).length).length} on the map</em>`}</button>${trackOpen ? trailAll() : ""}</div><div id="trackRows" class="track-rows"${trackOpen ? "" : " hidden"}>${rowsT}</div>`
    : "";

  // Where to read this chapter: the chapter's own links, then data/chapter-links.json,
  // then the story's front page for any site without a link for this chapter.
  const LINK_NAMES = { ao3: "AO3", sb: "SpaceBattles", sv: "Sufficient Velocity", qq: "Questionable Questing", ff: "FanFiction.net" };
  const own = st ? { ...(chapterLinks?.chapters?.[chNum(cur)] || {}), ...(st.links || {}) } : {};
  const sites = [...new Set([...Object.keys(own), ...Object.keys(timeline.links || {})])];
  const items = sites.map((k) => {
    const u = own[k] || timeline.links?.[k];
    if (!/^https:\/\//.test(u || "")) return "";
    const name = LINK_NAMES[k] || k;
    const label = st && !own[k] ? `${name} thread` : name;
    const title = own[k] ? `Read ${st.label} on ${name}` : `Open the story on ${name}`;
    return `<a href="${esc(u)}" target="_blank" rel="noopener" title="${esc(title)}">${esc(label)} ↗</a>`;
  }).filter(Boolean);
  $("readLinks").innerHTML = items.length
    ? `<span class="k">${st && Object.keys(own).length ? `Read ${esc(st.label)}` : "Read the story"}</span><span class="links">${items.join("")}</span>`
    : "";

  // Contact log
  const scope = feedScope === "wave" && !w ? "step" : feedScope; // between waves, "Wave" means this chapter
  const firstSi = scope === "all" ? 0 : scope === "wave" ? w.a : cur;
  const rows = [];
  for (let si = cur; si >= Math.max(0, firstSi); si--) steps[si].events.forEach((ev) => rows.push([ev, si]));
  const row = (ev) =>
    `<tr data-i="${ev.i ?? ""}"><td>${fmtDay(ev.date)}</td><td><button type="button" class="w" data-i="${ev.i ?? ""}">${esc(disp(ev.world))}</button></td><td title="${evText(ev)}"><span class="sq" style="background:${evColor(ev)}"></span>${esc(evShort(ev))}</td></tr>`;
  // Date view: dates keep their order, and worlds hit on the same day are grouped by Clan
  // (the Clan with most worlds that day first), its takes before the worlds won back from it, then by name.
  const byDate = (evs) => sortByDay(evs, evClan, (ev) => disp(ev.world));
  let html = "";
  if (feedSort === "clan") {
    const groups = new Map();
    for (const r of rows) (groups.get(evClan(r[0])) || groups.set(evClan(r[0]), []).get(evClan(r[0]))).push(r);
    for (const [c, list] of [...groups].sort((a, b) => b[1].length - a[1].length)) {
      const parts = clanTally(list.map(([ev]) => ev));
      html += `<tr class="grp"><td colspan="3">${swatch(c)} ${esc(fname(c))}<em>${parts}</em></td></tr>`;
      list.sort((a, b) => (a[0].date < b[0].date ? -1 : a[0].date > b[0].date ? 1 : 0));
      html += list.map(([ev]) => row(ev)).join("");
    }
  } else if (scope === "step") {
    html = byDate(rows.map(([ev]) => ev)).map(row).join("");
  } else {
    for (let si = cur; si >= Math.max(0, firstSi); si--) {
      if (!steps[si].events.length) continue;
      html += `<tr class="sep"><td colspan="3">${esc(steps[si].label)} · ${fmtDate(steps[si].date)}</td></tr>`;
      html += byDate(steps[si].events).map((ev) => row(ev)).join("");
    }
  }
  $("feedTitle").textContent = feedHeading(scope, rows.length, w?.label);
  $("feedList").innerHTML = html || `<tr class="empty"><td colspan="3">No worlds changed hands${scope === "step" ? " this chapter" : " yet"}.</td></tr>`;

  // Order of battle
  const g = groupHeld(heldCounts(owner));
  g.is.sort((a, b) => IS_ORDER.indexOf(a[0]) - IS_ORDER.indexOf(b[0]));
  const clans = clanCounts(ownersByStep, cur + 1, arrivals, holding);
  const change = (d) => `<span class="d ${d > 0 ? "up" : d < 0 ? "down" : ""}" title="Change since the invasion began">${d > 0 ? `+${d}` : d < 0 ? `−${-d}` : ""}</span>`;
  const force = (key, label, color, n, was, max, aside = change(n - was)) => {
    return `<button type="button" class="force" data-focus="${key}" aria-pressed="${focus === key}" title="Show only ${esc(label)} on the map"><span>${esc(label)}</span><span class="n">${n}</span>${aside}<div class="bar"><i style="width:${n ? Math.max(2, (n / max) * 100) : 0}%;background:${color}"></i></div></button>`;
  };
  const isMax = Math.max(1, ...g.is.map((x) => x[1]));
  const clanMax = Math.max(1, ...clans.map((x) => x[1]));
  let ob = `<h3>Inner Sphere · worlds held</h3>` + g.is.map(([c, n]) => force(c, fname(c), fcolor(c), n, startHeld.get(c) || 0, isMax)).join("");
  ob += `<h3 title="Worlds taken in the invasion and still held. In brackets: every world the Clan holds, with its homeworlds and the ones it had before the invasion">Clans · conquests (all worlds)</h3>`
    + (clans.length ? clans.map(([c, n, all]) => force(c, fname(c), fcolor(c), n, 0, clanMax, `<span class="d" title="All its worlds, with its homeworlds and the ones it had before the invasion">(${all})</span>`)).join("") : `<div class="keyrow">None yet</div>`);
  const otherMax = Math.max(g.periphery, g.other, 1);
  ob += `<h3>Other</h3>` + force("periphery", "Periphery states", PERIPHERY_COLOR, g.periphery, startGroups.periphery, otherMax) + force("other", "Minor & independent", MINOR_COLOR, g.other, startGroups.other, otherMax);
  ob += `<h3>Markers · this chapter</h3>
    <div class="keyrow">${iconRing("CW")}Taken by a Clan</div>
    <div class="keyrow">${ICON_EARLIER}Taken earlier this wave</div>
    <div class="keyrow">${iconSwords("CW")}Attack</div>
    <div class="keyrow">${ICON_STRIPES}Under attack, not yet fallen</div>
    <div class="keyrow">${ICON_X}Retaken</div>
    <div class="keyrow">${ICON_SHIELD}Attack held off</div>`;
  if (trackers.length) ob += `<div class="keyrow">${iconDiamond(trackers[0].color)}A character · dashes show their route</div>`;
  if (keyOf.size) {
    ob += `<h3><label class="keys-toggle"><input type="checkbox" id="keysToggle" ${showKeys ? "checked" : ""}> Important worlds</label></h3>`;
    ob += CAPITAL_ORDER.map((c) => `<div class="keyrow">${KEY_ICON({ capital: c })}${esc(keystones.capitals?.[c] || c)}</div>`).join("");
    ob += TIER_ORDER.map((t) => `<div class="keyrow">${KEY_ICON({ tier: t })}${esc(keystones.tiers?.[t] || t)}</div>`).join("");
  }
  ob += `<div class="keyrow"><svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M1 7H13" stroke="#080b10" stroke-width="4"/><path d="M1 7H13" stroke="#fff" stroke-width="1.6" stroke-dasharray="3 2"/></svg>Edge of the Clans' pre-invasion Periphery worlds</div>`;
  ob += `<h3>Grid and jumps</h3>`;
  ob += `<div class="keyrow"><svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M1 1H13V13H1ZM7 1V13M1 7H13" fill="none" stroke="#aab2bd" stroke-width="1"/></svg>1 square = 30 ly, one jump</div>`;
  ob += `<div class="keyrow"><svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><circle cx="7" cy="7" r="5.5" fill="rgba(255,64,64,.15)" stroke="${JUMP_RED}" stroke-width="1.6" stroke-dasharray="3 2"/></svg>Click a world: its one-jump range</div>`;
  keepFocus($("oobBody"), () => { $("oobBody").innerHTML = ob; });

  renderCard();
  updateTrack();
  updateReadBtn();
}

// ---------- Tape timeline: one cell per chapter, wave bands above ----------
// Grid column 1 is the Start cell; chapter si sits in column si + 2.
function buildTrack() {
  const track = $("track");
  track.style.setProperty("--n", steps.length);
  const cells = $("cells"), bands = $("bands");
  const cell = (si, text) => {
    const c = document.createElement("div");
    c.className = "cell";
    c.dataset.s = si;
    c.textContent = text;
    cells.appendChild(c);
    return c;
  };
  cell(-1, "S").classList.add("start");
  steps.forEach((st, si) => {
    const n = st.chapter ?? si + 1;
    const c = cell(si, n % 5 === 0 || si === 0 ? n : "");
    if (st.events.length) c.classList.add("ev");
    c.dataset.who = [...new Set((st.moves || []).map((m) => whoOf(m.who).id))].join(" ");
  });
  // Bands: each wave, plus named pauses between waves (steps carrying "interlude").
  for (let si = 0; si < steps.length; ) {
    const st = steps[si];
    let b = si;
    if (st.wave) while (b + 1 < steps.length && steps[b + 1].wave === st.wave) b++;
    else while (b + 1 < steps.length && !steps[b + 1].wave && steps[b + 1].interlude === st.interlude) b++;
    if (st.wave || st.interlude) {
      const el = document.createElement("div");
      el.className = "band" + (st.wave ? "" : " lull");
      el.style.gridColumn = `${si + 2} / ${b + 3}`;
      el.dataset.a = si; el.dataset.b = b;
      el.dataset.full = st.wave || st.interlude;
      el.dataset.short = st.wave ? st.wave.replace(/^Wave\s*/i, "W") : "";
      bands.appendChild(el);
    }
    si = b + 1;
  }
  fitWaveLabels();
}
function fitWaveLabels() {
  document.querySelectorAll(".band").forEach((b) => {
    const wpx = b.getBoundingClientRect().width;
    const full = b.dataset.full, sh = b.dataset.short;
    b.textContent = waveLabel(full, sh, wpx);
    b.title = full;
  });
}
function updateTrack() {
  document.querySelectorAll(".cell").forEach((c) => {
    const s = +c.dataset.s;
    c.classList.toggle("past", s >= 0 && s < cur);
    c.classList.toggle("on", s === cur);
    c.classList.toggle("locked", s > limit);
    // Red diamond on chapters where a shown character moves.
    c.classList.toggle("mv", !!c.dataset.who && c.dataset.who.split(" ").some((id) => isShown(id)));
  });
  document.querySelectorAll(".band").forEach((b) => {
    b.classList.toggle("on", +b.dataset.a <= cur && cur <= +b.dataset.b);
    b.classList.toggle("past", +b.dataset.b < cur);
    b.classList.toggle("locked", +b.dataset.a > limit);
  });
  const t = $("track");
  t.setAttribute("aria-valuemin", 0);
  t.setAttribute("aria-valuemax", limit + 1);
  t.setAttribute("aria-valuenow", cur + 1);
  t.setAttribute("aria-valuetext", `${stepName(cur)}, ${fmtDate(cur < 0 ? timeline.start?.date : steps[cur].date)}`);
}
// Click or drag along the tape to scrub chapter by chapter.
function cellAtX(x) {
  let best = null, bd = Infinity;
  for (const c of document.querySelectorAll(".cell")) {
    const r = c.getBoundingClientRect();
    const d = x < r.left ? r.left - x : x > r.right ? x - r.right : 0;
    if (d < bd) { bd = d; best = c; }
  }
  return best;
}
let scrubbing = false;
$("track").addEventListener("pointerdown", (e) => {
  stopPlay();
  scrubbing = true;
  $("track").setPointerCapture(e.pointerId);
  const s = +cellAtX(e.clientX).dataset.s;
  if (s > limit) { scrubbing = false; return openSpoiler({ want: s }); }
  if (s !== cur) setStep(s);
});
$("track").addEventListener("pointermove", (e) => {
  const c = cellAtX(e.clientX);
  const s = +c.dataset.s;
  const hv = $("trackHover");
  const tr = $("track").getBoundingClientRect(), cr = c.getBoundingClientRect();
  hv.hidden = false;
  hv.textContent = s < 0 ? stepName(-1) : s > limit ? `${steps[s].label} · locked: past where you've read` : `${stepName(s)} · ${fmtDate(steps[s].date)}`;
  const half = hv.offsetWidth / 2;
  hv.style.left = `${Math.min(tr.width - half, Math.max(half, cr.left + cr.width / 2 - tr.left))}px`;
  if (scrubbing && s !== cur) setStep(s, { animate: false });
});
const endScrub = () => { scrubbing = false; };
$("track").addEventListener("pointerup", endScrub);
$("track").addEventListener("pointercancel", endScrub);
$("track").addEventListener("pointerleave", () => { if (!scrubbing) $("trackHover").hidden = true; });
function jumpWave(dir) {
  stopPlay();
  setStep(waveJump(waves, cur, limit, dir));
}

// ---------- Interaction ----------
// Play steps a chapter every 1.7 seconds. Tapping it again while playing goes to 2x, then 3x;
// the tap after 3x pauses. Space, the step buttons and the tape pause straight away.
let playTimer = null, playSpeed = 1;
const PLAY_MS = 1700, MAX_SPEED = 3;
// The chapter chips at the top are a live region; during playback they stay quiet so
// screen readers aren't read every chapter every 1.7 seconds.
const statusBar = document.querySelector(".status");
function setPlayBtn() {
  const b = $("playBtn"), l = playLabels({ playing: !!playTimer, speed: playSpeed }, MAX_SPEED);
  b.textContent = l.text;
  b.classList.toggle("playing", !!playTimer);
  b.title = l.title;
  b.setAttribute("aria-label", l.aria);
}
function stopPlay() {
  clearInterval(playTimer); playTimer = null; playSpeed = 1;
  setPlayBtn();
  statusBar.setAttribute("aria-live", "polite");
}
const playTick = () => { if (cur >= limit) return stopPlay(); setStep(cur + 1); };
// The play button: start, then faster, then pause.
function pressPlay() {
  if (!playTimer) return togglePlay();
  const next = playPress({ playing: true, speed: playSpeed }, MAX_SPEED);
  if (!next.playing) return stopPlay();
  playSpeed = next.speed;
  clearInterval(playTimer);
  playTimer = setInterval(playTick, PLAY_MS / playSpeed);
  setPlayBtn();
}
function togglePlay() {
  if (playTimer) return stopPlay();
  if (cur >= limit) setStep(-1, { animate: false });
  statusBar.setAttribute("aria-live", "off");
  playSpeed = 1;
  playTimer = setInterval(playTick, PLAY_MS);
  setPlayBtn();
  playTick();
}
// At the reader's limit, "next" offers to unlock the next chapter instead of doing nothing.
function stepNext() {
  stopPlay();
  if (cur >= limit && limit < steps.length - 1) return openSpoiler({ want: cur + 1 });
  setStep(cur + 1);
}
$("prevBtn").onclick = () => { stopPlay(); setStep(cur - 1); };
$("nextBtn").onclick = stepNext;
$("playBtn").onclick = pressPlay;
$("prevWaveBtn").onclick = () => jumpWave(-1);
$("nextWaveBtn").onclick = () => jumpWave(1);

function zoomAt(f, sx = W / 2, sy = H / 2) {
  flight = null;
  const fw = followWorld();
  if (fw >= 0) [sx, sy] = toScreen(SX[fw], SY[fw]);
  const [wx, wy] = toWorld(sx, sy);
  view.k = Math.max(0.15, Math.min(30, view.k * f));
  view.cx = wx - (sx - W / 2) / view.k;
  view.cy = wy + (sy - H / 2) / view.k;
  baseDirty = true;
}
// While following, the buttons zoom around the character instead of the middle of the screen.
const zoomBy = (f) => {
  const fw = followWorld();
  flyTo(fw >= 0 ? centerView(SX[fw], SY[fw], view.k * f) : { ...view, k: view.k * f }, 250);
};
$("zoomIn").onclick = () => zoomBy(1.6);
$("zoomOut").onclick = () => zoomBy(1 / 1.6);
$("zoomFront").onclick = () => { stopFollow(); flyTo(frame(...frontBounds())); };
$("zoomAll").onclick = () => { stopFollow(); flyTo(frame(...ALL_IS)); };

canvas.addEventListener("wheel", (e) => {
  e.preventDefault();
  lastWheel = performance.now();
  zoomAt(Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0015)), e.clientX, e.clientY);
}, { passive: false });

const pointers = new Map();
let drag = null, pinch = null, moved = false;
canvas.addEventListener("pointerdown", (e) => {
  // The first finger of a new touch: forget any pointer whose end the browser never reported,
  // or it would turn every later drag into a pinch and the map would stop moving.
  if (e.isPrimary) { pointers.clear(); pinch = null; }
  try { canvas.setPointerCapture(e.pointerId); } catch {}
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  flight = null; moved = false;
  if (pointers.size === 1) drag = { x: e.clientX, y: e.clientY, cx: view.cx, cy: view.cy };
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), k: view.k };
    drag = null;
  }
});
canvas.addEventListener("pointermove", (e) => {
  if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pinch && pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    zoomAt((pinch.k * d) / pinch.d / view.k, (a.x + b.x) / 2, (a.y + b.y) / 2);
    moved = true;
    return;
  }
  if (drag) {
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (Math.abs(dx) + Math.abs(dy) > 3) { moved = true; canvas.classList.add("dragging"); stopFollow(); }
    view.cx = drag.cx - dx / view.k;
    view.cy = drag.cy + dy / view.k;
    baseDirty = true;
    hideTip();
    return;
  }
  if (e.pointerType === "mouse") updateHover(e.clientX, e.clientY);
});
const endPointer = (e) => {
  if (!pointers.delete(e.pointerId)) return;
  if (pointers.size < 2 && pinch) {
    // Lifting one finger of a pinch carries on as a drag with the other.
    pinch = null;
    const [p] = [...pointers.values()];
    if (p) drag = { x: p.x, y: p.y, cx: view.cx, cy: view.cy };
  }
  if (pointers.size === 0) {
    // A click or tap on a world pins its card; on empty space it closes the card.
    if (!moved && e.type === "pointerup") {
      const i = nearestWorld(e.clientX, e.clientY, e.pointerType === "mouse" ? 12 : 22);
      if (i >= 0) { if (route.on) addStop(i); else openCard(i); tip.hidden = true; } else { closeCard(); if (e.pointerType !== "mouse") hideTip(); }
    }
    drag = null;
    canvas.classList.remove("dragging");
  }
};
canvas.addEventListener("pointerup", endPointer);
canvas.addEventListener("pointercancel", endPointer);
canvas.addEventListener("lostpointercapture", endPointer);
canvas.addEventListener("pointerleave", () => { if (!drag) hideTip(); });

function nearestWorld(sx, sy, maxPx) {
  const [wx, wy] = toWorld(sx, sy);
  let best = -1, bd = Infinity;
  const reach = Math.max(G, maxPx / view.k);
  const check = (j) => {
    if (HIDDEN.has(owner[j])) return;
    const d = (SX[j] - wx) ** 2 + (SY[j] - wy) ** 2;
    if (d < bd) { bd = d; best = j; }
  };
  if (reach <= G) near(wx, wy, check);
  else for (let j = 0; j < N; j++) check(j);
  return best >= 0 && Math.sqrt(bd) * view.k <= maxPx ? best : -1;
}
const tip = $("tip");
function hideTip() { tip.hidden = true; hover = -1; }
function updateHover(sx, sy, tap = false) {
  const i = nearestWorld(sx, sy, tap ? 22 : 12);
  hover = i;
  if (i < 0) { tip.hidden = true; return; }
  const name = systems[i].n;
  const hist = worldHistory(i);
  const kw = keyOf.get(i);
  const fight = contestedNow.get(i);
  tip.innerHTML = `<div class="t">${esc(disp(name))}</div>
    <div class="o">${swatch(owner[i])}${esc(fname(owner[i]))}</div>
    ${fight ? `<div class="k alert">${iconSwords(fight)}Under attack by ${esc(fname(fight))}</div>` : ""}
    ${kw ? `<div class="k">${KEY_ICON(kw)}<span>${esc(keyText(kw))}${kw.note ? ` · ${esc(kw.note)}` : ""}</span></div>` : ""}
    ${visitLines(i, "k")}
    ${hist.length ? `<ul>${hist.slice(-4).map((h) => `<li><b>${esc(stepName(h.step))}</b> · ${fmtDate(h.ev.date)}<br>${evText(h.ev)}</li>`).join("")}</ul>` : ""}
    <div class="hint">${route.on ? "Click to add to the route" : "Click for the full history"}</div>`;
  tip.hidden = false;
  const tw = tip.offsetWidth, th = tip.offsetHeight;
  let x = sx + 14, y = sy + 14;
  if (x + tw > W - 8) x = sx - tw - 14;
  if (y + th > H - 8) y = sy - th - 14;
  tip.style.left = `${x}px`; tip.style.top = `${y}px`;
}

// The view that puts world point (x, y) in the middle of the part of the screen the panels leave free.
function centerView(x, y, k = view.k) {
  const a = visibleArea();
  return { k, cx: x - ((a.l + a.r) / 2 - W / 2) / k, cy: y + ((a.t + a.b) / 2 - H / 2) / k };
}
function focusWorld(i) {
  if (i !== followWorld()) stopFollow();
  flyTo(centerView(SX[i], SY[i], Math.max(view.k, 4)));
  hot = i; hotUntil = performance.now() + 2600;
}
const showWorld = (i) => { openCard(i); focusWorld(i); };

// ---------- Follow a character ----------
// The camera stays on one character: it recentres on them every chapter, and zooming keeps
// them in place. Dragging the map, Front, All or flying to another world ends it.
let following = null; // tracker id
function followWorld() {
  if (!following) return -1;
  const path = trackerPath(cur, following);
  return path.length ? path[path.length - 1].i : -1;
}
function followCamera() {
  const i = followWorld();
  if (i < 0) return;
  const t = centerView(SX[i], SY[i]);
  if (Math.hypot(t.cx - view.cx, t.cy - view.cy) * view.k < 1) return;
  flyTo(t, 600);
}
function renderFollow() {
  const t = following && trackerById.get(following);
  $("followPill").hidden = !t;
  if (!t) return;
  $("followPill").style.setProperty("--c", t.color);
  $("followText").textContent = `Following ${t.label}${followWorld() < 0 ? " · not on the map yet" : ""}`;
}
function setFollow(id) {
  following = id;
  if (id && !isShown(id)) setTrackerShown(id, true); // can't follow someone hidden
  renderFollow();
  renderPanels();
  followCamera();
}
function stopFollow() { if (following) setFollow(null); }
$("followStop").onclick = stopFollow;

// Redraws a panel's insides with innerHTML and, if keyboard focus was in there, puts it back
// on the same control in the new markup (found by id, or by its data-* attributes).
function keepFocus(box, redraw) {
  const a = document.activeElement;
  let sel = null;
  if (a && a !== box && box.contains(a)) {
    sel = a.id ? `#${CSS.escape(a.id)}`
      : a.tagName.toLowerCase() + Object.entries(a.dataset).map(([k, v]) => `[data-${k.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase())}="${CSS.escape(v)}"]`).join("");
  }
  redraw();
  if (sel) box.querySelector(sel)?.focus({ preventScroll: true });
}

// ---------- World card: pinned details for one world ----------
const worldHistory = (i) => (worldEvents.get(i) || []).filter((h) => h.step <= cur);
// Plot points tied to each world; the card lists them in its history beside the changes of hands.
const storyOf = worldStory(steps, byName);
const ICON_STORY = `<svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M3 1.5h5.5L11 4v8.5H3z" fill="#111" stroke="#fff" stroke-width="1.3" stroke-linejoin="round"/><path d="M5 6.5h4M5 9h4" stroke="#fff" stroke-width="1.1"/></svg>`;
// Keyboard focus goes back to whatever opened the card when it closes.
let cardOpener = null;
function openCard(i) {
  const a = document.activeElement;
  if (a && a !== document.body && !$("worldCard").contains(a)) cardOpener = a;
  pinned = i;
  $("worldCard").hidden = false;
  document.body.classList.add("card-open"); // phones: the card takes the sitrep's place
  baseDirty = true;
  renderCard();
}
function closeCard() {
  if (pinned < 0) return;
  pinned = -1;
  const hadFocus = $("worldCard").contains(document.activeElement);
  $("worldCard").hidden = true;
  if (hadFocus && cardOpener?.isConnected) cardOpener.focus({ preventScroll: true });
  cardOpener = null;
  document.body.classList.remove("card-open");
  baseDirty = true;
}
function renderCard() {
  if (pinned < 0) return;
  const i = pinned, kw = keyOf.get(i), fight = contestedNow.get(i);
  const hist = worldHistory(i);
  const lines = worldHistoryAt(worldEvents.get(i), storyOf.get(i), cur);
  $("wcName").textContent = disp(systems[i].n);
  let h = `<div class="wc-row">${swatch(owner[i])}<span>Held by <b>${esc(fname(owner[i]))}</b></span></div>`;
  if (fight) h += `<div class="wc-row alert">${iconSwords(fight)}<span>Under attack by <b>${esc(fname(fight))}</b></span></div>`;
  if (kw) h += `<div class="wc-row key">${KEY_ICON(kw)}<span>${esc(keyText(kw))}${kw.note ? ` · ${esc(kw.note)}` : ""}</span></div>`;
  h += visitLines(i, "wc-row key");
  h += `<h3>History to ${cur < 0 ? "the start" : esc(steps[cur].label)}</h3><ol class="wc-hist">`;
  h += `<li><span class="when">Start · ${fmtDate(timeline.start?.date)}</span><span class="what">${swatch(startOwner[i])}Held by ${esc(fname(startOwner[i]))}</span></li>`;
  h += lines.map(({ step, ev, text, tracker }) => {
    const what = ev ? `${evIcon(ev)}${evText(ev)}` : `${tracker ? iconDiamond(whoOf(tracker).color) : ICON_STORY}<span>${esc(text)}</span>`;
    return `<li${ev ? "" : ` class="story"`}><button type="button" class="when" data-s="${step}" title="Go to ${esc(steps[step].label)}">${esc(steps[step].label)} · ${fmtDate(ev ? ev.date : steps[step].date)}</button><span class="what">${what}</span></li>`;
  }).join("");
  h += `</ol>`;
  if (!hist.length) h += `<p class="wc-none">No fighting here so far.</p>`;
  h += `<div class="wc-acts"><button type="button" class="mini-btn" id="wcGo">Show on map</button>`;
  h += `<button type="button" class="mini-btn" id="wcRoute">${route.stops.length ? "Add to route" : "Route from here"}</button></div>`;
  keepFocus($("wcBody"), () => { $("wcBody").innerHTML = h; });
}
$("wcClose").onclick = closeCard;
$("wcBody").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  if (b.id === "wcGo") focusWorld(pinned);
  else if (b.id === "wcRoute") { const i = pinned; setRoute(true); addStop(i); }
  else if (b.dataset.s !== undefined) { stopPlay(); setStep(+b.dataset.s); }
});

// ---------- Find a world or character ----------
const searchable = [];
for (let i = 0; i < N; i++) if (active[i]) searchable.push([i, normS(disp(systems[i].n)), normS(systems[i].n)]);
const keyRank = (i) => { const kw = keyOf.get(i); return !kw ? 9 : kw.capital === "major" ? 0 : kw.capital ? 1 : 2; };
const searchNames = systems.map((s) => s.n);
// Worlds nobody holds yet (Zertarum before the story finds it) stay out, so search can't spoil them.
const searchWorlds = (q) => matchWorlds(q, searchable, searchNames, { skip: (i) => HIDDEN.has(owner[i]), rank: keyRank });
// Characters: matched on their short name or any word of their full name ("Kerensky" finds
// Natasha and Ulric). Those whose name starts with what's typed come before the worlds.
const charEntries = trackers.map((t) => [t.id, normS(t.label), normS(t.name.replace(/[-()]/g, " ")).replace(/\s+/g, " ").trim()]);
const SEARCH_MAX = 8;
function searchAll(q) {
  const c = matchCharacters(q, charEntries);
  return [...c.first.map((id) => ({ id })), ...searchWorlds(q).map((i) => ({ i })), ...c.rest.map((id) => ({ id }))].slice(0, SEARCH_MAX);
}
const searchIn = $("searchIn"), searchList = $("searchList");
// The box's hint, shortened where the bar leaves it too little room to read in full.
const SEARCH_HINT = searchIn.placeholder;
const fitSearchHint = () => { searchIn.placeholder = searchIn.clientWidth && searchIn.clientWidth < 170 ? "Find  /" : SEARCH_HINT; };
fitSearchHint();
window.addEventListener("resize", fitSearchHint);
let results = [], sel = -1; // results: {i} for a world, {id} for a character
function resultRow(r, n) {
  const head = `<li role="option" id="sr${n}" data-n="${n}" aria-selected="${n === sel}"`;
  if (r.id) {
    // A character: where they are at the chapter on screen.
    const t = trackerById.get(r.id), at = trackerPath(cur, r.id).at(-1);
    const where = at ? disp(systems[at.i].n) : "Not yet";
    return `${head} class="who" title="${esc(t.name)}${at ? ` · on ${esc(where)}` : " · not in the story yet"}"><span class="kspace">${iconDiamond(t.color)}</span><span class="nm">${esc(t.label)}</span><span class="ow">${esc(where)}</span></li>`;
  }
  const i = r.i, kw = keyOf.get(i);
  return `${head}>${kw ? KEY_ICON(kw) : `<span class="kspace"></span>`}<span class="nm">${esc(disp(systems[i].n))}</span><span class="ow">${swatch(owner[i])}${esc(short(owner[i]))}</span></li>`;
}
function renderResults() {
  searchList.hidden = !searchIn.value.trim();
  searchIn.setAttribute("aria-expanded", !searchList.hidden);
  searchList.innerHTML = results.length ? results.map(resultRow).join("") : `<li class="none">No world or character called that</li>`;
  if (sel >= 0) searchIn.setAttribute("aria-activedescendant", `sr${sel}`); else searchIn.removeAttribute("aria-activedescendant");
}
function closeSearch() {
  searchList.hidden = true;
  searchIn.setAttribute("aria-expanded", false);
}
// A world opens its card. A character is shown on the map (if they were hidden) and the map flies
// to where they are; one who hasn't appeared yet has nowhere to go.
function pickResult(r) {
  searchIn.value = "";
  closeSearch();
  searchIn.blur();
  setSearchOpen(false);
  if (!r.id) return showWorld(r.i);
  const at = trackerPath(cur, r.id).at(-1);
  if (!at) return;
  if (!isShown(r.id)) setTrackerShown(r.id, true);
  focusWorld(at.i);
}
searchIn.addEventListener("input", () => { results = searchAll(searchIn.value); sel = results.length ? 0 : -1; renderResults(); });
searchIn.addEventListener("keydown", (e) => {
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault();
    if (!results.length) return;
    sel = (sel + (e.key === "ArrowDown" ? 1 : results.length - 1)) % results.length;
    renderResults();
  } else if (e.key === "Enter") {
    if (sel >= 0) pickResult(results[sel]);
  } else if (e.key === "Escape") {
    if (searchIn.value) { searchIn.value = ""; results = []; closeSearch(); } else { searchIn.blur(); setSearchOpen(false); }
  }
});
searchList.addEventListener("pointerdown", (e) => {
  const li = e.target.closest("li[data-n]");
  if (li) { e.preventDefault(); pickResult(results[+li.dataset.n]); }
});
searchIn.addEventListener("blur", () => setTimeout(closeSearch, 120));
searchIn.addEventListener("focus", () => { if (searchIn.value.trim()) renderResults(); });
// Phones: the search box opens as its own row under the bar.
function setSearchOpen(open) {
  if (!narrow()) return;
  $("search").classList.toggle("open", open);
  $("searchToggle").setAttribute("aria-expanded", open);
  syncLayout();
  if (open) searchIn.focus();
}
$("searchToggle").onclick = () => setSearchOpen(!$("search").classList.contains("open"));

// ---------- Route planner ----------
// Stops picked by name or by clicking worlds, joined by the fewest jumps of 30 ly or less from star
// to star (jumpPath in model.js). Besides the worlds on the map it can use every other star MegaMek
// has (data/stars.json: empty, abandoned and far-off systems), fetched when the planner, or a
// character's list of places (which counts jumps the same way), first opens.
// Stars are numbered worlds first (0 to N-1), then the extra ones.
const route = { on: false, stops: [], plan: null, nodes: new Map(), stars: null, net: null, state: "" };
const ROUTE_COLOR = "#00e5ff";
const routeShown = () => route.on && !frozen && route.nodes.size > 0; // timelapses leave it out
const nodeX = (i) => (i < N ? SX[i] : route.stars[i - N][1]);
const nodeY = (i) => (i < N ? SY[i] : route.stars[i - N][2]);
const nodeName = (i) => disp(i < N ? systems[i].n : route.stars[i - N][0]);
const onMap = (i) => i < N && !HIDDEN.has(owner[i]);
async function loadStars() {
  if (route.net || route.state === "loading") return;
  route.state = "loading";
  try {
    const r = await fetch(document.querySelector('meta[name="lazy-data"]').content);
    if (!r.ok) throw new Error(r.status);
    route.stars = await r.json();
    route.net = jumpNet([...SX, ...route.stars.map((s) => s[1])], [...SY, ...route.stars.map((s) => s[2])], JUMP_LY);
    route.state = "";
  } catch { route.state = "failed"; }
  planStops(true);
  if (openHist.size) keepFocus($("nowWhere"), renderPanels); // the lists of places count jumps too
}
// Which stars a route may use. Worlds the story hides are no help to a navigator (and their places
// are guesses), and between equal routes those with fewer empty stars win.
const JUMP_RULES = { closed: (i) => i < N && startOwner[i] === "UND", costly: (i) => i >= N || HIDDEN.has(startOwner[i]) };
// How far a character's move was: the best route's light years and jumps, or the straight line
// with no jump count until the stars have loaded. Moves never change, so each is worked out once.
const moves = new Map();
function moveLength(a, b) {
  const key = a * N + b;
  if (route.net && !moves.has(key)) moves.set(key, jumpPath(route.net, a, b, JUMP_RULES));
  return moves.get(key) || { ly: Math.hypot(SX[a] - SX[b], SY[a] - SY[b]), jumps: null };
}
function setRoute(on) {
  if (on && comparing()) setCompare(null);
  if (on && focus) setFocus(null);
  if (on) closeCard();
  route.on = on;
  $("routeBar").hidden = !on;
  $("routeBtn").setAttribute("aria-pressed", on);
  if (on) {
    if (narrow() && !$("sitrep").classList.contains("collapsed")) foldSitrep(true); // room for the map
    if (route.state === "failed") route.state = "";
    loadStars();
  }
  planStops();
  refreshUiRects();
}
// The same world twice in a row isn't a leg.
function setStops(stops) {
  route.stops = stops.filter((i, n) => i !== stops[n - 1]);
  try { localStorage.setItem(STOPS_KEY, JSON.stringify(route.stops.map((i) => systems[i].n))); } catch { /* keep for this visit */ }
  planStops(true);
}
// The stops wait in the planner for the next visit, saved by name.
const STOPS_KEY = "aywdis.routeStops";
try {
  const names = JSON.parse(localStorage.getItem(STOPS_KEY)) || [];
  route.stops = names.map((n) => systems.findIndex((s) => s.n === n)).filter((i) => i >= 0);
} catch { /* start empty */ }
const addStop = (i) => setStops([...route.stops, i]);
// Works the route out again and shows it; show: also bring it into view.
function planStops(show = false) {
  // A stop the story hasn't put on the map yet (after stepping back) is skipped until it has.
  const stops = route.stops.filter(onMap);
  route.plan = route.net && stops.length > 1 ? planRoute(route.net, stops, JUMP_RULES) : null;
  const small = Math.max(4, 4 * mapScale());
  route.nodes = new Map();
  for (const l of route.plan?.legs || []) for (const i of l.path || []) route.nodes.set(i, small);
  for (const i of stops) route.nodes.set(i, 10);
  renderRoute();
  baseDirty = true;
  if (show && route.on) frameRoute();
}
// Moves the map only when some of the route is off screen or under the planner.
function frameRoute() {
  const pts = [...route.nodes.keys()];
  if (!pts.length) return;
  const a = visibleArea(), r = $("routeBar").getBoundingClientRect();
  if (narrow() && !shortScreen()) a.t = Math.min(r.bottom + 8, a.b - 80); else if (a.r - r.right > 240) a.l = r.right + 12;
  const pad = 24;
  const seen = pts.every((i) => { const [x, y] = toScreen(nodeX(i), nodeY(i)); return x >= a.l + pad / 2 && x <= a.r - pad / 2 && y >= a.t + pad / 2 && y <= a.b - pad / 2; });
  if (seen) return;
  const xs = pts.map(nodeX), ys = pts.map(nodeY);
  // Never closer than 60 ly across, so a single stop or a short hop keeps its surroundings.
  const mid = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
  const hw = Math.max(30, (Math.max(...xs) - Math.min(...xs)) / 2), hh = Math.max(30, (Math.max(...ys) - Math.min(...ys)) / 2);
  stopFollow();
  const to = frame(mid[0] - hw, mid[1] - hh, mid[0] + hw, mid[1] + hh, { l: a.l + pad, r: a.r - pad, t: a.t + pad, b: a.b - pad });
  flyTo(pts.length > 1 || to.k < view.k ? to : { ...to, ...centerIn(a, mid, view.k) });
}
const centerIn = (a, [x, y], k) => ({ k, cx: x - ((a.l + a.r) / 2 - W / 2) / k, cy: y + ((a.t + a.b) / 2 - H / 2) / k });
// The route on the map: a line through every star it stops at, a dot for each (hollow where the map
// shows no world) and a number for each stop picked.
function drawRoute(c) {
  c.save();
  c.lineJoin = c.lineCap = "round";
  const line = new Path2D();
  for (const l of route.plan?.legs || []) {
    if (l.path) l.path.forEach((i, n) => { const p = toScreen(nodeX(i), nodeY(i)); if (n) line.lineTo(...p); else line.moveTo(...p); });
  }
  c.strokeStyle = "rgba(0,0,0,.85)"; c.lineWidth = 6.5; c.stroke(line);
  c.strokeStyle = ROUTE_COLOR; c.lineWidth = 3; c.stroke(line);
  for (const [i, r] of route.nodes) {
    const [x, y] = toScreen(nodeX(i), nodeY(i));
    c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2);
    c.fillStyle = onMap(i) ? ROUTE_COLOR : "#0b0e13"; c.fill();
    c.strokeStyle = "#000"; c.lineWidth = 3; c.stroke();
    if (!onMap(i)) { c.strokeStyle = ROUTE_COLOR; c.lineWidth = 1.6; c.stroke(); }
  }
  // A world stopped at twice shows both numbers.
  const nums = new Map();
  route.stops.filter(onMap).forEach((i, n) => nums.set(i, [...(nums.get(i) || []), n + 1]));
  c.font = `700 12px ${MAP_FONT}`;
  c.textAlign = "center"; c.textBaseline = "middle";
  for (const [i, ns] of nums) {
    const [x, y] = toScreen(nodeX(i), nodeY(i)), t = ns.join(" · "), w = Math.max(20, c.measureText(t).width + 10);
    c.beginPath(); c.roundRect(x - w / 2, y - 10, w, 20, 10);
    c.fillStyle = "#0b0e13"; c.fill();
    c.strokeStyle = "#000"; c.lineWidth = 4; c.stroke();
    c.strokeStyle = ROUTE_COLOR; c.lineWidth = 2; c.stroke();
    c.fillStyle = "#fff"; c.fillText(t, x, y + 1);
  }
  c.restore();
}
const legOpen = new Map(); // which legs' jump lists the reader has opened or closed
function renderRoute() {
  if (!route.on) return;
  const { stops, plan } = route;
  const shown = stops.filter(onMap);
  $("routeClear").hidden = !stops.length;
  $("routeSum").innerHTML = route.state === "failed" ? `Couldn't load the star chart. <button type="button" class="mini-btn" id="routeRetry">Try again</button>`
    : shown.length < 2 ? (shown.length ? "Now pick where to go." : "Type a world's name, or click one on the map, to start.")
    : !plan ? "Loading the star chart…"
    : `<b>${jumpText(plan.jumps)}</b> · ${lyText(Math.round(plan.ly))}<span>${lyText(Math.round(plan.direct))} in a straight line</span>`;
  let leg = 0, num = 0, bare = false;
  const rows = stops.map((i, n) => {
    const here = onMap(i);
    const tools = `${n ? `<button type="button" class="r-btn" data-up="${n}" aria-label="Move ${esc(nodeName(i))} up" title="Move up">↑</button>` : ""}<button type="button" class="r-btn" data-del="${n}" aria-label="Remove ${esc(nodeName(i))}" title="Remove">×</button>`;
    if (!here) return `<li class="r-stop off"><span class="r-num">–</span><span class="r-name">${esc(nodeName(i))} <em>not on the map yet</em></span>${tools}</li>`;
    let way = "";
    if (num && plan) {
      const l = plan.legs[leg++], key = `${l.from}-${l.to}`;
      if (!l.path) way = `<li class="r-leg"><p>No way through: no star within one jump</p></li>`;
      else {
        const sum = `${jumpText(l.jumps)} · ${lyText(Math.round(l.ly))}`;
        const via = l.path.slice(1, -1).map((j) => { if (onMap(j)) return esc(nodeName(j)); bare = true; return `<i>◇ ${esc(nodeName(j))}</i>`; });
        way = via.length ? `<li class="r-leg"><details data-leg="${key}"${(legOpen.get(key) ?? !narrow()) ? " open" : ""}><summary>${sum}</summary><p>via ${via.join(", ")}</p></details></li>` : `<li class="r-leg"><p>${sum}</p></li>`;
      }
    }
    num++;
    return `${way}<li class="r-stop"><span class="r-num">${num}</span><button type="button" class="r-name" data-go="${i}" title="Show on the map">${swatch(owner[i])}${esc(nodeName(i))}</button>${tools}</li>`;
  }).join("");
  keepFocus($("routeStops"), () => { $("routeStops").innerHTML = rows; });
  $("routeNote").hidden = !bare;
}
$("routeStops").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  const s = [...route.stops];
  if (b.dataset.go !== undefined) return focusWorld(+b.dataset.go);
  if (b.dataset.up !== undefined) { const n = +b.dataset.up; [s[n - 1], s[n]] = [s[n], s[n - 1]]; }
  else s.splice(+b.dataset.del, 1);
  setStops(s);
  if (!$("routeStops").contains(document.activeElement) && !narrow()) $("routeIn").focus({ preventScroll: true });
});
// "toggle" doesn't bubble, so listen on the way down.
$("routeStops").addEventListener("toggle", (e) => { if (e.target.isConnected) legOpen.set(e.target.dataset.leg, e.target.open); }, true);
$("routeSum").addEventListener("click", (e) => { if (e.target.id === "routeRetry") { route.state = ""; loadStars(); renderRoute(); } });
$("routeClear").onclick = () => { setStops([]); if (!narrow()) $("routeIn").focus({ preventScroll: true }); };
$("routeClose").onclick = () => { setRoute(false); $("routeBtn").focus({ preventScroll: true }); };
$("routeBtn").onclick = () => { setRoute(!route.on); if (route.on) $("routeIn").focus({ preventScroll: true }); };
$("routeBtn2").onclick = () => { setMenu(false); setRoute(!route.on); };
// Adding a stop by name: worlds only, with the same matching as Find.
const routeIn = $("routeIn"), routeList = $("routeList");
let routeHits = [], routeSel = -1;
function renderRouteHits() {
  const open = !!routeIn.value.trim();
  routeList.hidden = !open;
  routeIn.setAttribute("aria-expanded", open);
  routeList.innerHTML = routeHits.length ? routeHits.map((i, n) => `<li role="option" id="rr${n}" data-n="${n}" aria-selected="${n === routeSel}"><span class="nm">${esc(disp(systems[i].n))}</span><span class="ow">${swatch(owner[i])}${esc(short(owner[i]))}</span></li>`).join("") : `<li class="none">No world called that</li>`;
  if (routeSel >= 0) routeIn.setAttribute("aria-activedescendant", `rr${routeSel}`); else routeIn.removeAttribute("aria-activedescendant");
}
function pickRouteHit(n) {
  if (routeHits[n] === undefined) return;
  const i = routeHits[n];
  routeIn.value = ""; routeHits = []; routeSel = -1;
  renderRouteHits();
  addStop(i);
}
routeIn.addEventListener("input", () => { routeHits = searchWorlds(routeIn.value); routeSel = routeHits.length ? 0 : -1; renderRouteHits(); });
routeIn.addEventListener("keydown", (e) => {
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault();
    if (!routeHits.length) return;
    routeSel = (routeSel + (e.key === "ArrowDown" ? 1 : routeHits.length - 1)) % routeHits.length;
    renderRouteHits();
  } else if (e.key === "Enter") pickRouteHit(routeSel);
  else if (e.key === "Escape") { if (routeIn.value) { routeIn.value = ""; routeHits = []; renderRouteHits(); } else $("routeClose").onclick(); }
});
routeList.addEventListener("pointerdown", (e) => {
  const li = e.target.closest("li[data-n]");
  if (li) { e.preventDefault(); pickRouteHit(+li.dataset.n); }
});
routeIn.addEventListener("blur", () => setTimeout(() => { routeList.hidden = true; routeIn.setAttribute("aria-expanded", false); }, 120));
routeIn.addEventListener("focus", () => { if (routeIn.value.trim()) renderRouteHits(); });

// ---------- Save the map as a picture ----------
// "view": the current view without the panels. "whole": the whole Inner Sphere at a
// fixed zoom where every world gets its name. Both get a caption strip along the bottom.
const WHOLE_K = 2.5;    // zoom for the whole-map picture: about 3600 × 3000 pixels
const MAX_PIXELS = 16e6; // phone browsers refuse canvases much bigger than this
async function renderImage({ whole = false } = {}) {
  await document.fonts?.ready;
  const saved = { W, H, dpr, view: { ...view }, bw: base.width, bh: base.height };
  if (whole) {
    const pad = 60;
    const [x0, y0, x1, y1] = [ALL_IS[0] - pad, ALL_IS[1] - pad, ALL_IS[2] + pad, ALL_IS[3] + pad];
    let k = WHOLE_K;
    const area = (x1 - x0) * (y1 - y0);
    if (area * k * k > MAX_PIXELS) k = Math.sqrt(MAX_PIXELS / area);
    W = Math.round((x1 - x0) * k);
    H = Math.round((y1 - y0) * k);
    dpr = 1;
    Object.assign(view, { k, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 });
    base.width = W;
    base.height = H;
  }
  try {
    // The caption grows with the picture so it stays readable on the big one.
    const cs = whole ? Math.max(1, W / 1600) : 1;
    const CAP = CAPTION_H * cs;
    const out = document.createElement("canvas");
    out.width = base.width;
    out.height = base.height + Math.round(CAP * dpr);
    const c = out.getContext("2d", CANVAS_OPTS);
    exporting = true;
    drawBase(performance.now());
    exporting = false;
    c.drawImage(base, 0, 0);
    const now = performance.now();
    drawMarkers(now, c);
    drawTrackers(now, c);
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (pinned >= 0 && !whole) ring(c, pinned, "#f5c518", 12);
    c.setTransform(dpr * cs, 0, 0, dpr * cs, 0, base.height);
    drawCaption(c, W / cs);
    return out;
  } finally {
    exporting = false;
    if (whole) {
      ({ W, H, dpr } = saved);
      Object.assign(view, saved.view);
      base.width = saved.bw;
      base.height = saved.bh;
    }
    baseDirty = true;
  }
}
// The strip under a saved picture or timelapse frame: chapter, wave or band, date and title,
// then the credits. Drawn 58 units tall at the current transform; cw is its width in those units.
const CAPTION_H = 58;
function drawCaption(c, cw) {
  c.fillStyle = "#0b0e13"; c.fillRect(0, 0, cw, CAPTION_H);
  c.fillStyle = "#f5c518"; c.fillRect(0, 0, cw, 2);
  const st = steps[cur], w = st ? waveAt(cur) : null;
  const head = [st ? st.label : timeline.start?.label || "Before the invasion", st ? (w ? w.label : st.interlude || "") : "", fmtDate(st ? st.date : timeline.start?.date)]
    .filter(Boolean).join("  ·  ").toUpperCase();
  c.textBaseline = "alphabetic";
  c.textAlign = "left";
  c.font = `700 16px ${MAP_FONT}`;
  c.fillStyle = "#f5c518";
  c.fillText(head + (st?.title ? `  ·  ${st.title}` : ""), 16, 26);
  c.font = `400 11px "JetBrains Mono", ui-monospace, monospace`;
  c.fillStyle = "#959eab";
  const story = `A Young Woman's Defense of the Inner Sphere · Clan invasion map${timeline.sample ? " · SAMPLE DATA" : ""}`;
  const credit = "Map data: MegaMek (CC BY-NC-SA 4.0)";
  if (cw >= 720) {
    c.fillText(story, 16, 46);
    c.textAlign = "right";
    c.fillText(credit, cw - 16, 46);
  } else c.fillText(credit, 16, 46);
}
let saving = false;
async function saveImage(whole) {
  if (saving) return;
  saving = true;
  setPngMenu(false);
  const btns = [$("savePng"), $("saveMap2"), $("saveView2")];
  const old = btns.map((b) => b.textContent);
  btns.forEach((b) => { b.textContent = "Saving…"; b.disabled = true; });
  try {
    const out = await renderImage({ whole });
    const blob = await new Promise((res) => out.toBlob(res, "image/png"));
    if (!blob) throw new Error("toBlob failed");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `invasion-${cur < 0 ? "start" : `ch${pad2(chNum(cur))}`}-${whole ? "map" : "view"}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  } catch (err) {
    console.error(err);
    alert("Couldn't make the picture. Your browser may not have enough memory for the whole map; try \"This view\" instead.");
  } finally {
    btns.forEach((b, n) => { b.textContent = old[n]; b.disabled = false; });
    saving = false;
  }
}
function setPngMenu(open) {
  $("pngMenu").hidden = !open;
  $("savePng").setAttribute("aria-expanded", open);
}
$("savePng").onclick = () => setPngMenu($("pngMenu").hidden);
// The Grid button beside Save (and in the phone Menu) turns the one-jump grid on and off.
function setGrid(on) {
  showGrid = on;
  try { localStorage.setItem(GRID_KEY, on ? "1" : "0"); } catch { /* keep for this visit */ }
  $("gridBtn").setAttribute("aria-pressed", on);
  $("gridBtn2").setAttribute("aria-pressed", on);
  $("gridBtn2").textContent = `Grid: ${on ? "on" : "off"}`;
  baseDirty = true;
}
setGrid(showGrid);
$("gridBtn").onclick = () => setGrid(!showGrid);
$("gridBtn2").onclick = () => { setMenu(false); setGrid(!showGrid); };
$("pngMenu").addEventListener("click", (e) => {
  const b = e.target.closest("[data-png]");
  if (b) saveImage(b.dataset.png === "whole");
});
document.addEventListener("pointerdown", (e) => { if (!e.target.closest(".png-wrap")) setPngMenu(false); });
$("saveMap2").onclick = () => { setMenu(false); saveImage(true); };
$("saveView2").onclick = () => { setMenu(false); saveImage(false); };
window.renderMapImage = renderImage; // used by tools to make the link-preview picture

// ---------- Timelapse GIF ----------
// One frame per chapter over a range, drawn off screen with the reader's Tracking settings
// (who is shown, each trail), then encoded with gifenc (site/lib, loaded only when needed).
const GIF_SIZES = { s: [640, 480], m: [960, 720], l: [1280, 960] };
const GIF_HOLD = 1500; // extra time on the last frame, ms
// Front for a timelapse: one frame for a whole wave (or a named band between waves), so the
// camera holds still while the wave plays out instead of re-framing every chapter. Chapters
// past the end of the GIF are left out, so it can't hint at fighting the reader hasn't reached.
function gifFrontBox(s, to) {
  if (s < 0) return frontBounds(0);
  const r = gifFrontRange(steps, waves, s, to);
  return (r && boxAround(hitsIn(r[0], r[1]))) || frontBounds(s);
}
// Where the camera points for chapter s.
function gifCamera(camera, who, s, w, h, to = s) {
  if (camera === "front") return fitBox(...gifFrontBox(s, to), w, h);
  if (camera === "follow") {
    // Before they appear, wait where they first turn up.
    const route = routes.get(who) || [];
    const m = route.filter((r) => r.step <= s).pop() || route[0];
    if (m) return { k: Math.min(w / 380, h / 285), cx: SX[m.i], cy: SY[m.i] };
  }
  return fitBox(...ALL_IS, w, h);
}
// Show chapter s without touching the panels, the address or the animations.
function quietStep(s) {
  owner = ownersByStep[s + 1];
  contestedNow = contestedByStep[s + 1];
  cur = s;
  refreshKeys(curChapter());
  anim = null;
  rebuildTerritory();
}
// The camera for every frame. Front keeps its view when the next one would fit inside it
// without zooming in much, so small shifts between chapters don't jolt the picture.
function gifViews(camera, who, from, to, w, h) {
  const views = [];
  for (let s = from; s <= to; s++) views.push(gifCamera(camera, who, s, w, h, to));
  return camera === "front" ? steadyViews(views, w, h) : views;
}
const GIF_GLIDE = 5;      // in-between frames when the Front camera moves
const GIF_GLIDE_MS = 80;  // each
const sameView = (a, b) => a.k === b.k && a.cx === b.cx && a.cy === b.cy;
async function makeTimelapse({ from, to, camera, who, size, delay, onProgress, signal }) {
  await document.fonts?.ready;
  const { GIFEncoder, quantize, applyPalette } = await import("./lib/gifenc.esm.js");
  const [w, h] = GIF_SIZES[size] || GIF_SIZES.m;
  const saved = { W, H, dpr, view: { ...view }, base, bctx, cur };
  const views = gifViews(camera, who, from, to, w, h);
  // Frames draw on a canvas of their own, kept off the GPU in every browser (see CANVAS_OPTS:
  // Firefox on Android drops fills on a GPU canvas), since frames are read back for the GIF anyway.
  base = document.createElement("canvas");
  base.width = w;
  base.height = h;
  bctx = base.getContext("2d", { willReadFrequently: true });
  const out = document.createElement("canvas");
  out.width = w;
  out.height = h + CAPTION_H;
  const c = out.getContext("2d", { willReadFrequently: true });
  const gif = GIFEncoder();
  let prev = null; // the last frame's pixels
  const frame = (v, ms) => {
    Object.assign(view, v);
    const now = performance.now();
    exporting = true;
    drawBase(now);
    exporting = false;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.drawImage(base, 0, 0);
    drawMarkers(now, c);
    drawTrackers(now, c);
    c.setTransform(1, 0, 0, 1, 0, h);
    drawCaption(c, w);
    if (ms == null) return; // warm-up draw
    // Only the pixels that changed are stored, in colours picked for them; the rest are left
    // transparent over the frame before (dispose 1 keeps it), which compresses to almost nothing.
    const { data } = c.getImageData(0, 0, out.width, out.height);
    const d = frameDiff(prev, data);
    prev = data;
    const palette = d.changed ? quantize(d.pixels, 255) : [[0, 0, 0]];
    const index = d.changed ? applyPalette(d.pixels, palette) : new Uint8Array(0);
    const clear = palette.length; // one more entry, past the colours, for "unchanged"
    palette.push([0, 0, 0]);
    gif.writeFrame(scatterIndex(index, d.mask, clear), out.width, out.height, { palette, delay: ms, transparent: true, transparentIndex: clear, dispose: 1 });
  };
  frozen = true;
  W = w; H = h; dpr = 1;
  try {
    quietStep(from);
    frame(views[0]); // drawn once and thrown away, so the first real frame isn't the canvas's first draw
    for (let s = from, n = 0; s <= to; s++, n++) {
      if (signal?.aborted) return null;
      quietStep(s);
      // Front: glide to the new view over a few frames (with this chapter's map) instead of cutting.
      if (camera === "front" && n > 0 && !sameView(views[n - 1], views[n])) {
        const a = views[n - 1], b = views[n];
        for (let j = 1; j <= GIF_GLIDE; j++) {
          const t = j / (GIF_GLIDE + 1), e = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
          frame({ k: Math.exp(Math.log(a.k) + (Math.log(b.k) - Math.log(a.k)) * e), cx: a.cx + (b.cx - a.cx) * e, cy: a.cy + (b.cy - a.cy) * e }, GIF_GLIDE_MS);
        }
      }
      frame(views[n], s === to ? delay + GIF_HOLD : delay);
      onProgress?.(n + 1, to - from + 1);
      await new Promise((res) => setTimeout(res, 0)); // let the progress bar and Cancel through
    }
    gif.finish();
    return new Blob([gif.bytes()], { type: "image/gif" });
  } finally {
    exporting = false;
    ({ W, H, dpr, base, bctx } = saved);
    Object.assign(view, saved.view);
    frozen = false;
    setStep(saved.cur, { animate: false });
  }
}
window.makeTimelapse = makeTimelapse; // for tools and testing

const gifDlg = $("gif");
let gifJob = null; // AbortController while a GIF is being made
const stepLabel = (si) => (si < 0 ? "Start · before the invasion" : `${chShort(si)} · ${fmtDate(steps[si].date)}`);
function setGifCamera(cam) {
  for (const b of gifDlg.querySelectorAll("[data-cam]")) {
    const on = b.dataset.cam === cam;
    b.classList.toggle("on", on);
    b.setAttribute("aria-pressed", on);
  }
  gifDlg.dataset.cam = cam;
  $("gifWho").disabled = cam !== "follow";
  $("gifWhoRow").hidden = cam !== "follow";
}
function openTimelapse() {
  stopPlay();
  setPngMenu(false);
  const opts = [-1, ...steps.keys()].filter((si) => si <= limit).map((si) => `<option value="${si}">${esc(stepLabel(si))}</option>`).join("");
  $("gifFrom").innerHTML = opts;
  $("gifTo").innerHTML = opts;
  // Default: from the start of this wave (or ten chapters back) to here.
  const w = cur >= 0 ? waveAt(cur) : null;
  const to = Math.max(cur, 0), from = w && w.a < to ? w.a : Math.max(-1, to - 10);
  $("gifFrom").value = from;
  $("gifTo").value = Math.min(to, limit);
  $("gifWho").innerHTML = trackers.map((t) => `<option value="${esc(t.id)}">${esc(t.name)}${isShown(t.id) ? "" : " (hidden)"}</option>`).join("");
  $("gifWho").value = following || shownTrackers()[0]?.id || trackers[0]?.id || "";
  if (!trackers.length) gifDlg.querySelector('[data-cam="follow"]').hidden = true;
  setGifCamera(following ? "follow" : "front");
  $("gifStatus").textContent = "";
  $("gifBar").hidden = true;
  gifDlg.showModal();
}
gifDlg.addEventListener("click", (e) => { const b = e.target.closest("[data-cam]"); if (b) setGifCamera(b.dataset.cam); });
$("gifFrom").onchange = () => { if (+$("gifTo").value < +$("gifFrom").value) $("gifTo").value = $("gifFrom").value; };
$("gifTo").onchange = () => { if (+$("gifFrom").value > +$("gifTo").value) $("gifFrom").value = $("gifTo").value; };
$("gifClose").onclick = () => gifDlg.close();
gifDlg.addEventListener("close", () => gifJob?.abort());
$("gifGo").onclick = async () => {
  if (gifJob) return;
  const from = +$("gifFrom").value, to = +$("gifTo").value;
  const camera = gifDlg.dataset.cam, who = $("gifWho").value;
  const status = $("gifStatus"), bar = $("gifBar"), go = $("gifGo");
  gifJob = new AbortController();
  go.disabled = true;
  $("gifClose").textContent = "Cancel";
  bar.hidden = false;
  bar.value = 0;
  status.textContent = "Starting…";
  try {
    const blob = await makeTimelapse({
      from, to, camera, who, size: $("gifSize").value, delay: Math.round(PLAY_MS / +$("gifSpeed").value), signal: gifJob.signal,
      onProgress: (n, total) => { bar.value = n / total; status.textContent = `Drawing chapter ${n} of ${total}…`; },
    });
    if (!blob) return;
    const name = (si) => (si < 0 ? "start" : `ch${pad2(chNum(si))}`);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `invasion-${name(from)}-${name(to)}${camera === "follow" ? `-${who}` : camera === "front" ? "-front" : ""}.gif`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    status.textContent = `Saved ${a.download} (${(blob.size / 1048576).toFixed(1)} MB).`;
  } catch (err) {
    console.error(err);
    status.textContent = "Couldn't make the GIF. Try a smaller size or fewer chapters.";
  } finally {
    gifJob = null;
    go.disabled = false;
    $("gifClose").textContent = "Close";
    bar.hidden = true;
  }
};
$("gifBtn").onclick = openTimelapse;
$("gifBtn2").onclick = () => { setMenu(false); openTimelapse(); };
$("compareBtn").onclick = () => setCompare(comparing() ? null : compareDefault());
$("compareBtn2").onclick = () => { setMenu(false); setCompare(compareDefault()); };
$("compareClose").onclick = () => setCompare(null);
$("compareFrom").onchange = () => setCompare(+$("compareFrom").value);

// ---------- Copy a link to this chapter ----------
$("copyLink").onclick = async () => {
  const btn = $("copyLink"), url = location.href;
  let ok = false;
  try { await navigator.clipboard.writeText(url); ok = true; }
  catch {
    const t = document.createElement("textarea");
    t.value = url; t.style.position = "fixed"; t.style.opacity = "0";
    document.body.appendChild(t); t.select();
    try { ok = document.execCommand("copy"); } catch { ok = false; }
    t.remove();
    btn.focus({ preventScroll: true }); // the hidden text box took focus
  }
  btn.textContent = ok ? "Copied" : "Couldn't copy";
  clearTimeout(btn._t);
  btn._t = setTimeout(() => { btn.textContent = "Copy link"; }, 1600);
};

// ---------- Spoiler dialog ----------
const spoiler = $("spoiler");
let spoilerCtx = null; // { want, first, chosen }
function openSpoiler({ want = null, first = false } = {}) {
  stopPlay();
  const pick = $("spoilerSel");
  pick.innerHTML = `<option value="0">I haven't started yet</option>` + steps.map((st, si) => `<option value="${chNum(si)}">Chapter ${chNum(si)}</option>`).join("");
  const target = want ?? (readTo === null || readTo === "all" ? steps.length - 1 : limit);
  pick.value = target < 0 ? "0" : String(chNum(target));
  const lim = limit < 0 ? "the start" : steps[limit].label;
  $("spoilerMsg").textContent = first
    ? `${want != null ? `This link goes to ${steps[want].label}. ` : ""}The map can hide chapters you haven't read yet. Pick the last chapter you've read; you can change it later with the Spoiler guard button.`
    : want != null
      ? `${steps[want].label} is past where you've read (${lim}). Show it?`
      : "Pick the last chapter you've read. Later chapters stay hidden.";
  $("spoilerSet").textContent = !first && want != null ? `Show up to ${steps[want].label}` : "Show up to this chapter";
  spoilerCtx = { want, first, chosen: false };
  spoiler.showModal();
}
function finishSpoiler() {
  if (!spoilerCtx) return;
  const { want, first } = spoilerCtx;
  spoilerCtx = null;
  let target = want != null && want <= limit ? want : first ? limit : Math.min(cur, limit);
  setStep(target, { animate: false });
  updateTrack();
  // A first visit gets the short tutorial once the spoiler question is answered.
  if (first && !helpSeen()) openHelp();
}

// ---------- Help ----------
const HELP_KEY = "aywdis.helpSeen";
function helpSeen() { try { return localStorage.getItem(HELP_KEY) === "1"; } catch { return false; } }
function openHelp() {
  stopPlay();
  try { localStorage.setItem(HELP_KEY, "1"); } catch { /* shows again next visit */ }
  tourAt = 0;
  help.showModal();
  openManual();
}
// It opens on the manual's first page (on a phone, its list of topics). The last topic is the
// tour, which labels the real screen.
const help = $("help"), tour = $("tour"), manual = $("manual");
const PAGES = [...$("helpNav").querySelectorAll("[data-page]")].map((b) => b.dataset.page);
const phoneLayout = matchMedia("(max-width: 820px), (max-height: 500px)");
const TOPICS = PAGES.filter((id) => id !== "tour"); // the ones with a page of their own
let helpPage = PAGES[0], tourAt = 0;
function showHelp(page) {
  helpPage = page;
  const n = PAGES.indexOf(page), touring = page === "tour";
  help.classList.toggle("touring", touring);
  tour.hidden = !touring;
  manual.hidden = touring;
  if (touring) {
    if (!$("worldCard").hidden) $("wcClose").click(); // it covers parts the labels point at
    layTour();
    return holdFocus();
  }
  helpList(false);
  for (const id of TOPICS) $(`help-${id}`).hidden = id !== page;
  for (const b of $("helpNav").querySelectorAll("button")) {
    if (b.dataset.page === page) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
  }
  $("helpCount").textContent = `${n + 1} of ${PAGES.length}`;
  $("helpPrev").disabled = n === 0;
  $("helpBody").scrollTop = 0;
  holdFocus();
}
// A button that goes away takes the focus with it, and then the arrow keys would reach the map.
function holdFocus() {
  const el = document.activeElement;
  if (!el || el.offsetParent === null || el.disabled) $("helpHead").focus();
}
// Phones have no room for the list of topics beside a page, so there it takes the page's place.
function helpList(on) {
  manual.classList.toggle("list", on);
  $("helpAll").setAttribute("aria-expanded", on);
  holdFocus();
}
function turnPage(d) {
  if (manual.classList.contains("list") && !manual.hidden) return d > 0 && helpList(false);
  const page = PAGES[PAGES.indexOf(helpPage) + d];
  if (page) showHelp(page);
}

// What a label points at, as a box on the screen: the part of it that shows, or the tab left by a
// folded panel. Null when none of it shows.
const NUBS = { "#oob": "oobNub", "#sitrep": "sitrepNub", "#plotBody": "sitrepNub", "#nowWhere": "sitrepNub" };
function tourBox(sel) {
  if (!sel) return null;
  if (sel === "#map") { // between the bars (held sideways, a phone has one, at the bottom)
    const bar = document.querySelector(".topbar").getBoundingClientRect(), b = document.querySelector(".tape").getBoundingClientRect().top;
    return { x: 0, y: bar.top < b ? bar.bottom : 0, r: innerWidth, b };
  }
  const nub = NUBS[sel] && $(NUBS[sel]);
  const el = nub && !nub.hidden ? nub : document.querySelector(sel);
  const q = el.getBoundingClientRect(), p = (el.closest(".panel-body") || document.body).getBoundingClientRect();
  const box = { x: Math.max(q.left, p.left, 0), y: Math.max(q.top, p.top, 0), r: Math.min(q.right, p.right, innerWidth), b: Math.min(q.bottom, p.bottom, innerHeight) };
  return box.r - box.x < 8 || box.b - box.y < 24 ? null : box;
}
const LIT = 4; // clear space around a part that stays lit
const ringAround = (q) => `M${q.x - LIT} ${q.y - LIT}H${q.r + LIT}V${q.b + LIT}H${q.x - LIT}Z`;
// Dims the screen except for the boxes, and draws the lines.
function shadeTour(boxes, lines) {
  $("tourHoles").setAttribute("d", boxes.map(ringAround).join(""));
  $("tourLines").setAttribute("d", lines.join(""));
}
function layTour() {
  const phone = phoneLayout.matches, tags = [...$("tourTags").children];
  for (const li of tags) { li.hidden = phone && !li.dataset.phone; li.style.cssText = ""; }
  const shown = tags.filter((li) => !li.hidden);
  shown.forEach((li, n) => { li.querySelector("i").textContent = n + 1; });
  const at = shown.map((li) => tourBox(phone ? li.dataset.phone : li.dataset.at));
  $("tourCard").style.cssText = "";
  $("tourClose").hidden = false;
  tour.classList.add("all");
  if (phone || !labelAll(shown, at)) { tour.classList.remove("all"); stepTour(shown, at); }
}
// Every label at once, in two columns between the side panels. False when they don't fit, as with
// a side panel folded away (the map buttons move, or two labels share one small tab).
function labelAll(tags, at) {
  const oob = $("oob").getBoundingClientRect(), sit = $("sitrep").getBoundingClientRect();
  if (oob.right < 100 || !$("sitrepNub").hidden) return false;
  const [play, find, spoil, powers, plot, people, map, tools] = tags;
  const box = new Map(tags.map((li, n) => [li, at[n]])), put = new Map(), lines = [];
  const W = 232, GAP = 14, top = tourBox("#map").y, floor = box.get(play).y - LIT;
  const left = oob.right + 20, right = sit.left - 28 - W;
  if (right < left + W + GAP) return false;
  const height = (li, w) => { li.style.width = `${w}px`; return li.firstElementChild.offsetHeight; };
  const place = (li, x, y, w) => put.set(li, { x, y, r: x + w, b: y + height(li, w) });
  // Two under the top bar, and one just above the timeline.
  for (const [li, w] of [[find, 210], [spoil, 290]]) {
    const q = box.get(li), x = li === spoil ? q.x - 20 : Math.min((q.x + q.r - w) / 2, box.get(spoil).x - 20 - GAP - w);
    place(li, x, top + 12, w);
    lines.push(`M${(q.x + q.r) / 2} ${q.b + LIT}V${top + 12}`);
  }
  place(play, 20, floor - 14 - height(play, 290), 290);
  lines.push(`M160 ${floor - 14}V${floor}`);
  // The map buttons and the scale bar above them are one part.
  const bar = $("scaleBar").getBoundingClientRect(), btns = box.get(tools);
  box.set(tools, { x: Math.min(btns.x, bar.left), y: bar.top, r: btns.r, b: btns.b });
  // The columns, clear of the two labels above them.
  const column = (x, list) => {
    const above = [find, spoil].map((li) => put.get(li)).filter((p) => p.r > x - GAP && p.x < x + W + GAP);
    const boxes = list.map(([li, y]) => { const h = height(li, W); return { h, y: y(h) }; });
    const tops = stackBoxes(boxes, Math.max(top + 12, ...above.map((p) => p.b + GAP)), bar.top - 18, GAP);
    tops?.forEach((y, n) => place(list[n][0], x, y, W));
    return !!tops;
  };
  const level = (li, or) => (h) => { const q = box.get(li); return (q ? (q.y + q.b) / 2 : or) - h / 2; };
  if (!column(left, [[powers, () => top + 90], [map, () => top + 220], [tools, (h) => bar.top - 18 - h]])) return false;
  if (!column(right, [[plot, level(plot, top + 200)], [people, level(people, floor - 120)]])) return false;
  const all = [...put.values()];
  if (all.some((p, n) => p.r > innerWidth || all.slice(n + 1).some((q) => p.x < q.r && q.x < p.r && p.y < q.b && q.y < p.b))) return false;
  // A line from each label to its panel, where the two are level.
  for (const li of [powers, plot, people]) {
    const q = box.get(li), p = put.get(li), y = q && Math.max(q.y, Math.min(q.b, (p.y + p.b) / 2));
    if (q && y > p.y && y < p.b) lines.push(li === powers ? `M${q.r + LIT} ${y}H${p.x}` : `M${p.r} ${y}H${q.x - LIT}`);
  }
  lines.push(`M${left + 60} ${put.get(tools).b}V${bar.top - LIT}`);
  for (const [li, p] of put) { li.style.left = `${p.x}px`; li.style.top = `${p.y}px`; }
  const boxes = [...box.values()].filter(Boolean);
  shadeTour(boxes, [...boxes.map(ringAround), ...lines]);
  return true;
}
// One label at a time: a card near the part it's about, and numbers on all of them.
function stepTour(tags, at) {
  tourAt = Math.min(tourAt, tags.length - 1);
  tags.forEach((li, n) => { li.style.cssText = ""; li.classList.toggle("on", n === tourAt); });
  const area = tourBox("#map"), isMap = (n) => !tags[n].dataset.at; // the map itself has no box to outline
  const here = (!isMap(tourAt) && at[tourAt]) || area;
  shadeTour(isMap(tourAt) ? [here] : at.filter((q, n) => q && !isMap(n)), [ringAround(here)]);
  const last = tourAt === tags.length - 1, clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  $("tourCount").textContent = `${tourAt + 1} of ${tags.length}`;
  $("tourPrev").disabled = tourAt === 0;
  $("tourNext").textContent = last ? "Got it" : "Next ›";
  $("tourClose").hidden = last;
  $("tourPins").innerHTML = at.map((q, n) => (q && !isMap(n) ? `<i data-n="${n}" class="${n === tourAt ? "on" : ""}" style="left:${clamp(q.x - LIT, 15, innerWidth - 15)}px;top:${clamp(q.y - LIT, 15, innerHeight - 15)}px">${n + 1}</i>` : "")).join("");
  // Beside a tall part, above or below any other, and in the middle of the map.
  const card = $("tourCard"), w = card.offsetWidth, h = card.offsetHeight, GAP = 22;
  let x = (innerWidth - w) / 2, y = (here.y + here.b - h) / 2;
  if (here !== area) {
    if (here.b - here.y > innerHeight * .35 && Math.max(here.x, innerWidth - here.r) > w + GAP + 10) x = here.x > innerWidth - here.r ? here.x - GAP - w : here.r + GAP;
    else { x = (here.x + here.r - w) / 2; y = here.y + here.b < innerHeight ? here.b + GAP : here.y - GAP - h; }
  }
  card.style.left = `${clamp(x, 10, innerWidth - w - 10)}px`;
  card.style.top = `${clamp(y, 10, innerHeight - h - 10)}px`;
}
function tourGo(n) { tourAt = Math.max(0, n); layTour(); }
// The list of topics: a page with the list beside it, or on a phone the list itself.
function openManual() { showHelp(PAGES[0]); helpList(phoneLayout.matches); }
$("tourPrev").onclick = () => tourGo(tourAt - 1);
$("tourNext").onclick = () => {
  const count = [...$("tourTags").children].filter((li) => !li.hidden).length;
  if (tourAt < count - 1) tourGo(tourAt + 1); else help.close();
};
$("tourPins").onclick = (e) => { const i = e.target.closest("[data-n]"); if (i) tourGo(+i.dataset.n); };
$("tourTags").onclick = (e) => {
  const b = e.target.closest("[data-page]");
  if (!b) return;
  showHelp(b.dataset.page);
  document.querySelector(`#help-${b.dataset.page} h3`).focus();
};
$("tourManual").onclick = openManual;
$("tourClose").onclick = $("helpClose").onclick = () => help.close();
$("helpNav").onclick = (e) => { const b = e.target.closest("[data-page]"); if (b) showHelp(b.dataset.page); };
$("helpAll").onclick = () => helpList(true);
// Reset forgets everything saved except how far the reader has read and that Help has been seen,
// then loads the plain address. The first press asks; leaving the button takes the question back.
const KEEP_ON_RESET = [READ_KEY, HELP_KEY];
const askReset = (on) => { $("resetBtn").classList.toggle("sure", on); $("resetBtn").textContent = on ? "Press again to reset" : "Reset the map"; };
$("resetBtn").onblur = () => askReset(false);
$("resetBtn").onclick = () => {
  if (!$("resetBtn").classList.contains("sure")) { $("resetBtn").focus(); return askReset(true); } // Safari doesn't focus a pressed button
  try { for (const k of Object.keys(localStorage)) if (k.startsWith("aywdis.") && !KEEP_ON_RESET.includes(k)) localStorage.removeItem(k); } catch { /* nothing was saved */ }
  placeSaved = null; // or leaving the page would save the place again
  history.replaceState(null, "", location.pathname);
  location.reload();
};
$("helpPrev").onclick = () => turnPage(-1);
$("helpNext").onclick = () => turnPage(1);
help.addEventListener("keydown", (e) => {
  const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
  if (!d || e.ctrlKey || e.metaKey || e.altKey) return;
  e.preventDefault();
  // On the tour they step through the labels, where those show one at a time, and back out of it.
  const stepping = helpPage === "tour" && !tour.classList.contains("all");
  if (stepping && d > 0) { if (!$("tourClose").hidden) tourGo(tourAt + 1); }
  else if (stepping && tourAt > 0) tourGo(tourAt - 1);
  else turnPage(d);
});
const relayTour = () => { if (help.open && helpPage === "tour") layTour(); };
window.addEventListener("resize", relayTour);
// The bars and panels can change size just after Help opens (a first visit sets the chapter and
// the spoiler button as it does).
const tourWatch = new ResizeObserver(() => requestAnimationFrame(relayTour));
for (const el of [document.querySelector(".topbar"), document.querySelector(".tape"), $("oob"), $("sitrep")]) tourWatch.observe(el);
$("spoilerSet").onclick = () => { setReadTo($("spoilerSel").value); spoiler.close(); };
$("spoilerAll").onclick = () => { setReadTo("all"); spoiler.close(); };
spoiler.addEventListener("close", finishSpoiler);
function updateReadBtn() {
  const t = readTo === null || readTo === "all" ? "Spoiler guard (off)" : readTo === "0" ? "Spoiler guard (start)" : `Spoiler guard (Ch ${readTo})`;
  for (const id of ["readBtn", "readBtn2"]) { $(id).textContent = t; $(id).title = "Spoiler setting: how far you've read"; }
}
$("readBtn").onclick = () => openSpoiler();
$("readBtn2").onclick = () => { setMenu(false); openSpoiler(); };
// Log and plot clicks fly to the world.
$("feedList").addEventListener("click", (e) => {
  const b = e.target.closest("[data-i]");
  if (!b || b.dataset.i === "") return;
  showWorld(+b.dataset.i);
});
$("feedList").addEventListener("mouseover", (e) => {
  const tr = e.target.closest("tr[data-i]");
  if (tr && tr.dataset.i !== "") { hot = +tr.dataset.i; hotUntil = performance.now() + 1500; }
});
$("plotList").addEventListener("click", (e) => {
  const li = e.target.closest("li[data-i]");
  if (li) showWorld(+li.dataset.i);
});
for (const b of document.querySelectorAll("[data-scope], [data-sort]")) b.classList.toggle("on", b.dataset.scope === feedScope || b.dataset.sort === feedSort);
document.querySelectorAll(".seg button").forEach((b) => b.addEventListener("click", () => {
  if (b.dataset.scope) setPref("scope", feedScope = b.dataset.scope);
  if (b.dataset.sort) setPref("sort", feedSort = b.dataset.sort);
  b.parentElement.querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b));
  renderPanels();
}));
$("oobBody").addEventListener("click", (e) => {
  const b = e.target.closest("button.force");
  if (b) setFocus(focus === b.dataset.focus ? null : b.dataset.focus);
});
$("focusChip").onclick = () => setFocus(null);
$("oobBody").addEventListener("change", (e) => {
  if (e.target.id === "keysToggle") { setPref("keys", showKeys = e.target.checked); baseDirty = true; }
});
$("nowWhere").addEventListener("click", (e) => {
  if (e.target.closest(".track-fold")) {
    trackOpen = !trackOpen;
    try { localStorage.setItem(TRACK_OPEN_KEY, trackOpen ? "1" : "0"); } catch { /* keep for this visit */ }
    renderPanels();
    document.querySelector("#nowWhere .track-fold")?.focus();
    return;
  }
  if (e.target.closest(".track-more")) {
    trackMore = !trackMore;
    try { localStorage.setItem(TRACK_MORE_KEY, trackMore ? "1" : "0"); } catch { /* keep for this visit */ }
    renderPanels();
    document.querySelector("#nowWhere .track-more")?.focus();
    return;
  }
  const fb = e.target.closest("[data-follow]");
  if (fb) {
    const id = fb.dataset.follow;
    setFollow(following === id ? null : id);
    document.querySelector(`#nowWhere [data-follow="${CSS.escape(id)}"]`)?.focus();
    return;
  }
  const ta = e.target.closest("[data-trail-all]");
  if (ta) {
    setTrailMode("*", ta.dataset.trailAll);
    document.querySelector(`#nowWhere [data-trail-all="${ta.dataset.trailAll}"]`)?.focus();
    return;
  }
  const tt = e.target.closest("[data-trail]");
  if (tt) {
    const id = tt.dataset.trail;
    setTrailMode(id, TRAIL_CYCLE[trailOf(id)]);
    document.querySelector(`#nowWhere [data-trail="${CSS.escape(id)}"]`)?.focus();
    return;
  }
  const h = e.target.closest("[data-hist]");
  if (h) {
    const id = h.dataset.hist;
    openHist.has(id) ? openHist.delete(id) : openHist.add(id);
    if (openHist.has(id)) loadStars(); // to count the jumps
    renderPanels();
    document.querySelector(`#nowWhere [data-hist="${CSS.escape(id)}"]`)?.focus();
    return;
  }
  const hc = e.target.closest(".hist-ch[data-step]");
  if (hc) { stopPlay(); setStep(+hc.dataset.step); return; }
  const b = e.target.closest(".track-btn, .hist-world");
  if (b) focusWorld(+b.dataset.i);
});
$("nowWhere").addEventListener("change", (e) => {
  const id = e.target.dataset.t;
  if (!id) return;
  setTrackerShown(id, e.target.checked);
  // The list is redrawn: put keyboard focus back on the same box.
  document.querySelector(`#nowWhere input[data-t="${CSS.escape(id)}"]`)?.focus();
});

// Panels slide off their edge when hidden, leaving a small tab (nub) there to bring them back;
// the map's labels then use the space. What the reader folds is remembered, apart for wide windows and
// for small ones, where both open leave little map. Phones always start with the map clear.
const panelPref = (id) => (narrow() ? null : `${id}${W < 1200 ? "Small" : "Wide"}`);
function collapser(btnId, panelId, nubId) {
  const btn = $(btnId), panel = $(panelId), nub = $(nubId);
  const set = (shut, focus) => {
    panel.classList.toggle("collapsed", shut);
    nub.hidden = !shut;
    btn.setAttribute("aria-expanded", !shut);
    nub.setAttribute("aria-expanded", !shut);
    baseDirty = true;
    if (focus) (shut ? nub : btn).focus({ preventScroll: true });
  };
  const pick = (shut) => { set(shut, true); if (panelPref(panelId)) setPref(panelPref(panelId), shut); };
  btn.onclick = () => pick(!panel.classList.contains("collapsed"));
  nub.onclick = () => pick(false);
  panel.addEventListener("transitionend", (e) => {
    if (e.target === panel && e.propertyName === "transform") { refreshUiRects(); baseDirty = true; }
  });
  return set; // folds or opens it without remembering
}
const foldOob = collapser("oobCollapse", "oob", "oobNub");
const foldSitrep = collapser("sitrepCollapse", "sitrep", "sitrepNub");
function setLog(open) {
  $("logBody").hidden = !open;
  $("logToggle").setAttribute("aria-expanded", open);
}
$("logToggle").onclick = () => { setLog($("logBody").hidden); setPref("log", !$("logBody").hidden); baseDirty = true; };
// Phones: the order of battle opens from the Menu button as an overlay.
function setMenu(open) {
  $("oob").classList.toggle("open", open);
  $("oobToggle").setAttribute("aria-expanded", open);
  $("oobToggle").textContent = open ? "Close" : "Menu";
  baseDirty = true;
}
$("oobToggle").onclick = () => setMenu(!$("oob").classList.contains("open"));
$("aboutBtn").onclick = () => $("about").showModal();
$("aboutBtn2").onclick = () => { setMenu(false); $("about").showModal(); };
// The changelog opens from the About dialog.
$("changelogBtn").onclick = () => { $("about").close(); $("changelog").showModal(); };
$("helpBtn").onclick = () => openHelp();
$("helpBtn2").onclick = () => { setMenu(false); openHelp(); };
// Phones have no map buttons, so the menu carries the two framing ones.
$("frontBtn2").onclick = () => { setMenu(false); stopFollow(); flyTo(frame(...frontBounds())); };
$("allBtn2").onclick = () => { setMenu(false); stopFollow(); flyTo(frame(...ALL_IS)); };

window.addEventListener("keydown", (e) => {
  if (e.target.closest("input, textarea, select, dialog")) return;
  if (e.key === "Escape" && $("oob").classList.contains("open")) setMenu(false);
  else if (e.key === "Escape" && pinned >= 0) closeCard();
  else if (e.key === "Escape" && focus) setFocus(null);
  else if (e.key === "Escape" && comparing()) setCompare(null);
  else if (e.key === "Escape" && route.on) setRoute(false);
  else if (e.key === "/" && !narrow()) { e.preventDefault(); searchIn.focus(); }
  else if ((e.key === "ArrowRight" && e.shiftKey) || e.key === "PageDown") jumpWave(1);
  else if ((e.key === "ArrowLeft" && e.shiftKey) || e.key === "PageUp") jumpWave(-1);
  else if (e.key === "ArrowRight") stepNext();
  else if (e.key === "ArrowLeft") { stopPlay(); setStep(cur - 1); }
  else if (e.key === "Home") { stopPlay(); setStep(-1); }
  else if (e.key === "End") { stopPlay(); setStep(limit); }
  else if (e.key === " " && !e.target.closest("button")) { e.preventDefault(); togglePlay(); }
  else if (e.key === "+" || e.key === "=") zoomAt(1.4);
  else if (e.key === "-") zoomAt(1 / 1.4);
});

// Bars change height with the window (they wrap on phones); panels size from them.
function syncLayout() {
  const root = document.documentElement.style, bar = document.querySelector(".topbar");
  root.setProperty("--top-h", `${shortScreen() ? 0 : bar.offsetHeight}px`);
  // Room the timeline leaves for the bar on short screens (not while an open search stretches it).
  if (!$("search").classList.contains("open")) root.setProperty("--top-w", `${bar.offsetWidth}px`);
  root.setProperty("--tape-h", `${document.querySelector(".tape").offsetHeight}px`);
}
window.addEventListener("resize", () => { resize(); syncLayout(); fitWaveLabels(); refreshUiRects(); });
// The page itself never scrolls; everything is fixed to the screen. Phones can still nudge it
// (the keyboard opening for Find, a scroll running past the end of a panel), which leaves the
// bars off screen with no way to scroll back. Put it straight back.
const unscroll = () => { if (window.scrollX || window.scrollY) window.scrollTo(0, 0); };
window.addEventListener("scroll", unscroll, { passive: true });
window.visualViewport?.addEventListener("resize", unscroll);
document.addEventListener("focusout", () => setTimeout(unscroll, 100));
// Panels change size when they open, fold or get new content; keep label obstacles current.
const panelWatch = new ResizeObserver(() => { syncLayout(); refreshUiRects(); });
document.querySelectorAll(".ui").forEach((el) => panelWatch.observe(el));

// ---------- Start ----------
if (timeline.sample) {
  $("demoPill").hidden = false;
  $("aboutSample").textContent = timeline.note || "This is sample data.";
}
resize();
setLog(prefs.log ?? !narrow());
buildTrack();
syncLayout();
// Opening chapter: a #chapter link, else where the reader left off, else the last chapter they've read.
// First visits ask how far the reader has got, with the map at the start behind the question.
// A link to a chapter the map doesn't have (#999) opens like a plain link.
const hashStep = stepForHash(steps, location.hash) ?? -1; // -1: no link, or none we have
let place = null;
try { place = readPlace(steps, localStorage.getItem(PLACE_KEY)); } catch { /* none saved */ }
const leftAt = Math.min(limit, place?.step ?? limit); // the spoiler guard may have been turned down since
if (readTo === null) {
  setStep(-1, { animate: false });
  openSpoiler({ first: true, want: hashStep >= 0 ? hashStep : null });
} else if (hashStep > limit) {
  setStep(limit, { animate: false });
  openSpoiler({ want: hashStep });
} else setStep(hashStep < 0 ? leftAt : hashStep, { animate: false });
// A chapter link opened in a tab that already has the map.
window.addEventListener("hashchange", () => {
  const si = stepForHash(steps, location.hash);
  if (si === null || si < 0 || si === cur) return;
  stopPlay();
  if (si > limit) { setStep(limit); openSpoiler({ want: si }); } else setStep(si);
});
// Phones: the situation report starts folded so the map has room; its header stays to open it.
if (narrow()) foldSitrep(true);
else {
  foldSitrep(prefs[panelPref("sitrep")] ?? false);
  // Small laptops and tablets: with both panels open the map is a thin strip, so the order of battle starts folded.
  foldOob(prefs[panelPref("oob")] ?? W < 1200);
}
Object.assign(view, frame(...frontBounds()));
// Back where the reader left off (or the page reloaded there): the same camera. A link to another chapter shows its front.
if (readTo !== null && place && cur === place.step) {
  if (place.view) Object.assign(view, place.view);
  if (trackerById.has(place.follow) && isShown(place.follow)) setFollow(place.follow);
}
placeSaved = placeText();
refreshUiRects();
// Panels that start hidden shouldn't be seen sliding away; animate only from here on.
requestAnimationFrame(() => requestAnimationFrame(() => document.documentElement.classList.add("ready")));
// Web fonts arrive after the first draw: measure and draw names again then.
document.fonts?.ready.then(() => { widthCache.clear(); syncLayout(); fitWaveLabels(); refreshUiRects(); });
requestAnimationFrame((t) => {
  started = true;
  frameLoop(t);
  window.mapReady = true;
  $("loading")?.remove();
});
