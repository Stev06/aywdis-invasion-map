// Clan Invasion Timeline: map + wave timeline. No dependencies.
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
const HIDDEN = new Set(["UND", "ABN"]);
const IS_ORDER = ["FC", "DC", "FRR", "FWL", "CC", "CCS", "SIC", "CS"];

const R = 32;        // territory radius around a world on the edge of settled space, light years
const R_INNER = 75;  // radius for worlds surrounded by others, so empty pockets inside a realm get filled
const R_STORY = 20;  // radius for worlds the story adds that MegaMek doesn't have
const SEG = 40;      // circle segments
const HOLDING_GAP = 2.5;  // light years of empty space between the Clans' pre-invasion Periphery worlds and their neighbours...
const HOLDING_GAP_PX = 7; // ...but never more than this many screen pixels, so it stays narrow when zoomed in
const IS_RADIUS = 1000; // counts only worlds this close to Terra (skips Clan homeworlds)

// ---------- Load data ----------
// index.html shows a loading screen; window.showLoadError (also in index.html) swaps it for an error box.
// index.html preloads these; keep its list in step.
const DATA_FILES = ["data/systems.json", "data/factions.json", "data/timeline.json", "data/keystones.json", "data/chapter-links.json"];
const [systems, factions, timeline, keystones, chapterLinks] = await Promise.all(
  DATA_FILES.map((u) => fetch(u).then((r) => (r.ok ? r.json() : null)).catch(() => null))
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
const waves = [];
steps.forEach((st, si) => {
  const w = waves[waves.length - 1];
  if (st.wave && w && w.label === st.wave && w.b === si - 1) w.b = si;
  else if (st.wave) waves.push({ label: st.wave, a: si, b: si });
});
const waveAt = (si) => waves.find((w) => si >= w.a && si <= w.b) || null;
const chShort = (si) => (si < 0 ? "Start" : `Ch ${steps[si].chapter ?? si + 1}`);
const stepName = (si) => (si < 0 ? timeline.start?.label || "Before the invasion" : `${steps[si].label}${steps[si].wave ? ` · ${steps[si].wave}` : ""}`);
const N = systems.length;
// Data names can carry aliases, e.g. "Star's End (Novo Cressidas)"; show the short form.
const disp = (n) => n.replace(/\s*\(.*\)\s*$/, "");
const byName = new Map(systems.map((s, i) => [s.n, i]));
systems.forEach((s, i) => { const d = disp(s.n); if (!byName.has(d)) byName.set(d, i); });

// Important ("keystone") worlds
const TIER_ORDER = ["rare", "critical", "useful"];
const CAPITAL_ORDER = ["major", "minor", "regional"];
// An entry may hold only for some chapters ("from" / "until", both included), so a world's
// marker can change as the story goes on; keyOf holds the entries for the current chapter.
const keyAll = [];
for (const kw of keystones?.worlds || []) {
  const i = byName.get(kw.world);
  if (i === undefined) { console.warn("Unknown keystone world:", kw.world); continue; }
  keyAll.push([i, kw]);
}
let keyOf = new Map();
function refreshKeys(ch) {
  keyOf = new Map();
  for (const [i, kw] of keyAll) if ((kw.from ?? -Infinity) <= ch && ch <= (kw.until ?? Infinity)) keyOf.set(i, kw);
}
let showKeys = true;

// Tracked characters (KaTanya, Victor, ...). Each has an id, a name, an optional short
// label for the map and a colour. Older data with a single "tracker" still works.
const TRACKER_COLORS = ["#e3262b", "#3d9bff", "#ff8c1a", "#2fd38a", "#ff5fd2", "#b38cff", "#00d0e0", "#c8ff4d"];
const trackers = (timeline.trackers || (timeline.tracker ? [{ id: "main", ...timeline.tracker }] : [])).map((t, n) => ({
  id: t.id || `t${n}`, name: t.name, label: t.short || t.name, color: t.color || TRACKER_COLORS[n % TRACKER_COLORS.length],
}));
const trackerById = new Map(trackers.map((t) => [t.id, t]));
// A move or plot point names its character with "who" (moves) or "tracker" (plot); none means the first.
const whoOf = (v) => (typeof v === "string" ? trackerById.get(v) : null) || trackers[0];
// Each character's moves in order, with the chapter index they happen in (-1 = start).
const routes = new Map(trackers.map((t) => [t.id, []]));
{
  const add = (list, step) => (list || []).forEach((m) => {
    const i = byName.get(m.world);
    if (i === undefined) { console.warn("Unknown tracker world:", m.world); return; }
    routes.get(whoOf(m.who).id)?.push({ i, step, ...m });
  });
  add(timeline.start?.moves, -1);
  steps.forEach((st, k) => add(st.moves, k));
}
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
const hexRgb = (h) => [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16));
const legendGroup = (c) => (isClan(c) ? "clan" : IS_ORDER.includes(c) ? "is" : isPeriphery(c) ? "periphery" : "other");

// ---------- Timeline state ----------
const startOwner = systems.map((s) => s.o);
const ownersByStep = [startOwner]; // index 0 = before invasion; index s+1 = after step s
const contestedByStep = [new Map()]; // same indexing: world -> attacker, for worlds under attack that haven't fallen
const worldEvents = new Map();      // world index -> [{step, ev}]
steps.forEach((st, si) => {
  const o = ownersByStep[si].slice();
  const fight = new Map(contestedByStep[si]);
  for (const ev of st.events) {
    const i = byName.get(ev.world);
    if (i === undefined) { console.warn("Unknown world in timeline:", ev.world); continue; }
    ev.i = i;
    if (ev.type === "taken" || ev.type === "retaken") o[i] = ev.by;
    // "contested" marks a fight still going on; any later event on the world settles it.
    if (ev.type === "contested") fight.set(i, ev.by); else fight.delete(i);
    if (!worldEvents.has(i)) worldEvents.set(i, []);
    worldEvents.get(i).push({ step: si, ev });
  }
  // Quiet hand-overs (a treaty, a new state, a hidden base settled): owners change, but they
  // aren't fights, so they stay out of the contact log and only show in the world's history.
  for (const t of st.transfers || []) {
    const i = byName.get(t.world);
    if (i === undefined) { console.warn("Unknown world in timeline:", t.world); continue; }
    const ev = { type: "transfer", date: st.date, world: t.world, by: t.to, from: o[i], note: t.note, i };
    o[i] = t.to;
    fight.delete(i);
    if (!worldEvents.has(i)) worldEvents.set(i, []);
    worldEvents.get(i).push({ step: si, ev });
  }
  ownersByStep.push(o);
  contestedByStep.push(fight);
});

// ---------- Geometry: each world's territory = circle clipped by bisectors ----------
const SX = new Float64Array(N), SY = new Float64Array(N);
systems.forEach((s, i) => { SX[i] = s.x; SY[i] = s.y; });
const G = 2 * R_INNER;
const grid = new Map();
const gkey = (gx, gy) => gx * 100003 + gy;
for (let i = 0; i < N; i++) {
  const k = gkey(Math.floor(SX[i] / G), Math.floor(SY[i] / G));
  if (!grid.has(k)) grid.set(k, []);
  grid.get(k).push(i);
}
function near(x, y, fn) {
  const gx = Math.floor(x / G), gy = Math.floor(y / G);
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
    const list = grid.get(gkey(gx + a, gy + b));
    if (list) for (const j of list) fn(j);
  }
}
function clip(px, py, pt, nx, ny, c, tagNew) {
  const ox = [], oy = [], ot = [], n = px.length;
  for (let k = 0; k < n; k++) {
    const k2 = (k + 1) % n;
    const x1 = px[k], y1 = py[k], x2 = px[k2], y2 = py[k2];
    const d1 = nx * x1 + ny * y1 - c, d2 = nx * x2 + ny * y2 - c;
    if (d1 <= 0) {
      ox.push(x1); oy.push(y1); ot.push(pt[k]);
      if (d2 > 0) { const t = d1 / (d1 - d2); ox.push(x1 + (x2 - x1) * t); oy.push(y1 + (y2 - y1) * t); ot.push(tagNew); }
    } else if (d2 <= 0) {
      const t = d1 / (d1 - d2); ox.push(x1 + (x2 - x1) * t); oy.push(y1 + (y2 - y1) * t); ot.push(pt[k]);
    }
  }
  return [ox, oy, ot];
}
// Worlds that are never owned (abandoned/undiscovered) get no territory, so they don't punch holes.
const active = new Uint8Array(N);
for (let i = 0; i < N; i++) active[i] = ownersByStep.some((o) => !HIDDEN.has(o[i])) ? 1 : 0;
// A world counts as "inner" when it has neighbours within 100 ly on every side
// (no empty arc wider than 100 degrees). Inner worlds get the larger radius.
const RAD = new Float64Array(N);
for (let i = 0; i < N; i++) {
  if (!active[i]) continue;
  const angles = [];
  near(SX[i], SY[i], (j) => {
    if (j === i || !active[j] || startOwner[j] === "UND") return; // story-added worlds don't count
    const dx = SX[j] - SX[i], dy = SY[j] - SY[i];
    if (dx * dx + dy * dy < 100 * 100) angles.push(Math.atan2(dy, dx));
  });
  angles.sort((a, b) => a - b);
  let gap = angles.length ? 2 * Math.PI - (angles[angles.length - 1] - angles[0]) : 2 * Math.PI;
  for (let k = 1; k < angles.length; k++) gap = Math.max(gap, angles[k] - angles[k - 1]);
  RAD[i] = gap < (100 * Math.PI) / 180 ? R_INNER : R;
  // Worlds the story adds (Zertarum) are placed by guess, so they keep a small area of their own.
  if (startOwner[i] === "UND") RAD[i] = R_STORY;
}
// Worlds a Clan already held when the map starts: the Periphery pockets taken before the
// invasion. Their territory stops short of other worlds' so they read as separate holdings,
// not part of the Inner Sphere realms (or of the Clans' later conquests).
const holding = new Uint8Array(N);
// A world the story brings in later (hidden at the start) counts too if a Clan is its first owner,
// like Zertarum, so no border is drawn between it and the pocket around it.
const firstOwner = (i) => ownersByStep.find((o) => !HIDDEN.has(o[i]))?.[i];
for (let i = 0; i < N; i++) holding[i] = isClan(startOwner[i]) || (HIDDEN.has(startOwner[i]) && isClan(firstOwner(i))) ? 1 : 0;
// Clan space: Clan worlds more than 560 ly from Terra (the homeworlds and the stations on the
// way). They are drawn, but left out of the worlds-held counts and of the All view.
const clanSpace = new Uint8Array(N);
for (let i = 0; i < N; i++) clanSpace[i] = holding[i] && SX[i] ** 2 + SY[i] ** 2 > 560 ** 2 ? 1 : 0;
const cells = new Array(N);
const cellPath = new Array(N);
for (let i = 0; i < N; i++) {
  if (!active[i]) { cells[i] = { px: [], py: [], pt: [] }; cellPath[i] = new Path2D(); continue; }
  let px = [], py = [], pt = [];
  for (let s = 0; s < SEG; s++) {
    const a = (s / SEG) * Math.PI * 2;
    px.push(SX[i] + RAD[i] * Math.cos(a)); py.push(SY[i] + RAD[i] * Math.sin(a)); pt.push(-1);
  }
  near(SX[i], SY[i], (j) => {
    if (j === i || px.length === 0 || !active[j]) return;
    const dx = SX[j] - SX[i], dy = SY[j] - SY[i];
    const d2 = dx * dx + dy * dy;
    if (d2 >= (RAD[i] + RAD[j]) ** 2) return;
    if (d2 === 0) { if (j < i) px = py = pt = []; return; }
    const mx = (SX[i] + SX[j]) / 2, my = (SY[i] + SY[j]) / 2;
    [px, py, pt] = clip(px, py, pt, dx, dy, dx * mx + dy * my, j);
  });
  // An edge on the bisector only counts as shared if the neighbour's own circle reaches it.
  for (let k = 0; k < pt.length; k++) {
    const j = pt[k];
    if (j < 0) continue;
    const k2 = (k + 1) % px.length;
    const mx = (px[k] + px[k2]) / 2, my = (py[k] + py[k2]) / 2;
    if ((mx - SX[j]) ** 2 + (my - SY[j]) ** 2 > (RAD[j] + 0.5) ** 2) pt[k] = -1;
  }
  cells[i] = { px, py, pt };
  const p = new Path2D();
  for (let k = 0; k < px.length; k++) (k ? p.lineTo : p.moveTo).call(p, px[k], -py[k]);
  if (px.length) p.closePath();
  cellPath[i] = p;
}

// The old border: where a pocket meets a world that wasn't Clan-held at the start, a narrow gap
// of even width is painted on the pocket's side (holdingPath keeps the paint inside the pockets),
// and a dashed line runs along the edge. Inside a pocket nothing is cut, so it stays solid.
const holdingPath = new Path2D();
const holdingSegs = [];
for (let i = 0; i < N; i++) {
  if (!holding[i]) continue;
  holdingPath.addPath(cellPath[i]);
  const { px, py, pt } = cells[i];
  for (let k = 0; k < px.length; k++) {
    const j = pt[k];
    if (j < 0 || holding[j]) continue;
    const k2 = (k + 1) % px.length;
    holdingSegs.push([px[k], -py[k], px[k2], -py[k2]]);
  }
}
// Join the edges end to end into long lines, so the dashes run on without restarting at every corner.
const holdingEdge = chainSegments(holdingSegs);
function chainSegments(segs) {
  const key = (x, y) => `${Math.round(x * 100)},${Math.round(y * 100)}`;
  const ends = new Map(); // point -> segment indexes touching it
  segs.forEach(([x1, y1, x2, y2], s) => {
    for (const p of [key(x1, y1), key(x2, y2)]) { if (!ends.has(p)) ends.set(p, []); ends.get(p).push(s); }
  });
  const used = new Uint8Array(segs.length);
  const path = new Path2D();
  const walk = (x, y, line) => {
    for (;;) {
      const next = (ends.get(key(x, y)) || []).find((s) => !used[s]);
      if (next === undefined) return;
      used[next] = 1;
      const [a, b, c, d] = segs[next];
      [x, y] = key(a, b) === key(x, y) ? [c, d] : [a, b];
      line.push([x, y]);
    }
  };
  // Start at loose ends first, so open lines are walked from one end.
  const order = [...segs.keys()].sort((s, t) => {
    const loose = (q) => (ends.get(key(segs[q][0], segs[q][1])).length === 1 || ends.get(key(segs[q][2], segs[q][3])).length === 1 ? 0 : 1);
    return loose(s) - loose(t);
  });
  for (const s of order) {
    if (used[s]) continue;
    used[s] = 1;
    let [x1, y1, x2, y2] = segs[s];
    if (ends.get(key(x1, y1)).length !== 1 && ends.get(key(x2, y2)).length === 1) [x1, y1, x2, y2] = [x2, y2, x1, y1];
    const line = [[x1, y1], [x2, y2]];
    walk(x2, y2, line);
    const back = [];
    walk(x1, y1, back);
    const pts = [...back.reverse(), ...line];
    path.moveTo(pts[0][0], pts[0][1]);
    for (let n = 1; n < pts.length; n++) path.lineTo(pts[n][0], pts[n][1]);
  }
  return path;
}
// A world the story adds starts hidden; until it appears, its area takes the colour of the
// nearest world it borders (Zertarum: Erewhon), so the map looks the same as without it.
const storyHost = new Int32Array(N).fill(-1);
for (let i = 0; i < N; i++) {
  if (!active[i] || startOwner[i] !== "UND") continue;
  let best = Infinity;
  for (const j of new Set(cells[i].pt)) {
    if (j < 0) continue;
    const d = Math.hypot(SX[j] - SX[i], SY[j] - SY[i]);
    if (d < best) { best = d; storyHost[i] = j; }
  }
}
// Who a world's area is drawn for: its owner, or while a story world is hidden, its host's owner.
const areaOwner = (i, o = owner) => (HIDDEN.has(o[i]) && storyHost[i] >= 0 ? o[storyHost[i]] : o[i]);
let cur = -1;          // -1 = before invasion
let owner = startOwner;
// The chapter on screen; before the first step it is the chapter before it.
const curChapter = () => (cur < 0 ? (steps[0]?.chapter ?? 1) - 1 : steps[cur].chapter ?? cur + 1);
refreshKeys(curChapter());
let contestedNow = contestedByStep[0];

// ---------- Spoiler guard: readers pick how far they've read; later chapters stay locked ----------
const READ_KEY = "aywdis.readTo";
const chNum = (si) => steps[si].chapter ?? si + 1;
function loadReadTo() {
  try { return localStorage.getItem(READ_KEY); } catch { return null; }
}
let readTo = loadReadTo(); // null = not asked yet, "all", or a chapter number as text
// Index of the last chapter the reader may see.
function limitIdx() {
  if (readTo === null || readTo === "all") return steps.length - 1;
  const n = Number(readTo);
  let last = -1;
  steps.forEach((st, si) => { if (chNum(si) <= n) last = si; });
  return last;
}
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
let factionPaths = new Map(); // code -> Path2D
// Corridors (timeline.json "corridors"): a Clan's worlds joined by a ribbon of its colour, where
// its territory runs as a narrow line through someone else's. A link shows while it holds both ends.
const CORRIDOR_W = 11; // light years
const corridors = (timeline.corridors || []).map((c) => {
  const idx = (c.worlds || []).map((w) => byName.get(w) ?? byName.get(disp(w))).filter((i) => i !== undefined);
  return { by: c.by, idx, legs: idx.slice(1).map((b, k) => detour(idx[k], b, new Set(idx))) };
});
// The points a ribbon passes through from world a to world b: bent outward around any other
// world closer than its half-width plus 2 ly, so other worlds' dots stay outside the ribbon.
function detour(a, b, own) {
  const clear = CORRIDOR_W / 2 + 2;
  const leg = (ax, ay, bx, by, depth) => {
    const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
    let hit = -1, best = clear, hu = 0;
    if (depth < 6 && L2 > 1) near((ax + bx) / 2, (ay + by) / 2, (j) => {
      if (own.has(j) || !active[j]) return;
      const u = ((SX[j] - ax) * dx + (SY[j] - ay) * dy) / L2;
      if (u <= 0.05 || u >= 0.95) return;
      const d = Math.hypot(ax + u * dx - SX[j], ay + u * dy - SY[j]);
      if (d < best) { best = d; hit = j; hu = u; }
    });
    if (hit < 0) return [[bx, by]];
    // Step sideways from the world, on the side the line already passes.
    const L = Math.sqrt(L2);
    let nx = -dy / L, ny = dx / L;
    const qx = ax + hu * dx, qy = ay + hu * dy;
    if ((qx - SX[hit]) * nx + (qy - SY[hit]) * ny < 0) { nx = -nx; ny = -ny; }
    const wx = SX[hit] + nx * clear, wy = SY[hit] + ny * clear;
    return [...leg(ax, ay, wx, wy, depth + 1), ...leg(wx, wy, bx, by, depth + 1)];
  };
  return leg(SX[a], SY[a], SX[b], SY[b], 0);
}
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
  factionPaths = new Map();
  for (let i = 0; i < N; i++) {
    const c = areaOwner(i);
    if (HIDDEN.has(c) || (skip && skip.has(i))) continue;
    if (!factionPaths.has(c)) factionPaths.set(c, new Path2D());
    factionPaths.get(c).addPath(cellPath[i]);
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
}

// ---------- Canvas & view ----------
const canvas = $("map");
const ctx = canvas.getContext("2d");
let base = document.createElement("canvas"); // swapped for a private canvas while a timelapse draws
let bctx = base.getContext("2d");
let W = 0, H = 0, dpr = 1;
const view = { cx: 0, cy: 300, k: 2 };
let baseDirty = true;

function resize() {
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  W = window.innerWidth; H = window.innerHeight;
  for (const c of [canvas, base]) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
  baseDirty = true;
}
const toScreen = (x, y) => [(x - view.cx) * view.k + W / 2, (view.cy - y) * view.k + H / 2];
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
function frame(x0, y0, x1, y1) {
  const a = visibleArea();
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
function frontBounds(s = cur) {
  s = Math.max(0, Math.min(steps.length - 1, s));
  const pts = [];
  const take = (k) => steps[k].events.forEach((e) => { if (e.i !== undefined && SX[e.i] ** 2 + SY[e.i] ** 2 < 700 ** 2) pts.push(e.i); });
  const w = waveAt(s), from = w ? w.a : s;
  for (let k = from; k <= s; k++) take(k);
  for (let k = from - 1; k >= 0 && pts.length < 4; k--) take(k);
  return boxAround(pts) || [-200, 100, 250, 520];
}
// Inner Sphere worlds hit in chapters a..b.
function hitsIn(a, b) {
  const pts = [];
  for (let k = Math.max(0, a); k <= b; k++) steps[k].events.forEach((e) => { if (e.i !== undefined && SX[e.i] ** 2 + SY[e.i] ** 2 < 700 ** 2) pts.push(e.i); });
  return pts;
}
function boxAround(pts) {
  if (!pts.length) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const i of pts) { x0 = Math.min(x0, SX[i]); x1 = Math.max(x1, SX[i]); y0 = Math.min(y0, SY[i]); y1 = Math.max(y1, SY[i]); }
  // Not closer than about 260 by 180 light years, so a single world keeps its surroundings.
  const grow = (a, b, min) => { const d = Math.max(0, min - (b - a)) / 2; return [a - d, b + d]; };
  [x0, x1] = grow(x0 - 40, x1 + 40, 260);
  [y0, y1] = grow(y0 - 40, y1 + 40, 180);
  return [x0, y0, x1, y1];
}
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
  bctx.fillStyle = "#080b10";
  bctx.fillRect(0, 0, base.width, base.height);
  bctx.setTransform(dpr * k, 0, 0, dpr * k, dpr * (W / 2 - view.cx * k), dpr * (H / 2 + view.cy * k));

  // Range rings around Terra
  bctx.strokeStyle = "rgba(255,255,255,0.07)";
  bctx.lineWidth = 1 / k;
  for (const r of [250, 500]) { bctx.beginPath(); bctx.arc(0, 0, r, 0, Math.PI * 2); bctx.stroke(); }

  // Territories
  bctx.globalAlpha = 0.9;
  for (const [c, p] of factionPaths) { bctx.fillStyle = fcolor(c); bctx.fill(p); }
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
  bctx.strokeStyle = "#080b10"; // the map background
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
      const outside = new Path2D();
      outside.rect(-5000, -5000, 10000, 10000);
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
  c.font = `700 10px ${MAP_FONT}`;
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
    const g = c.getContext("2d");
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
const LABEL_FROM = { tracker: 0.5, major: 0.5, event: 1.0, minor: 0.8, regional: 1.0, rare: 1.25, critical: 1.4, useful: 1.55, other: 1.7 };
const labelFont = (k) => Math.round(Math.max(11, Math.min(15, 10 + k * 0.6)) * mapScale());

// Where each shown character is now, with the box of their name tag. Tags that would
// overlap (two characters on one world, or close by) are stacked upwards.
function trackerSpots() {
  const spots = [];
  for (const t of shownTrackers()) {
    const path = trackerPath(cur, t.id);
    if (!path.length) continue;
    const i = path[path.length - 1].i;
    const [x, y] = toScreen(SX[i], SY[i]);
    const w = textWidth(bctx, TRACKER_FONT, t.label) + 22;
    let top = y - 31;
    const hits = (b) => spots.some((o) => b[0] < o.pill[2] && b[2] > o.pill[0] && b[1] < o.pill[3] && b[3] > o.pill[1]);
    for (let n = 0; n < 6 && hits([x - w / 2, top, x + w / 2, top + 18]); n++) top -= 21;
    spots.push({ t, i, x, y, pill: [x - w / 2, top, x + w / 2, top + 18] });
  }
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
  const radius = (i) => (at.has(i) || i === pinned ? Math.max(14, markR.get(i) || 0) : evNow.has(i) ? Math.max(11, markR.get(i) || 0) : markR.get(i) || dotR + 1);
  // Names don't hide under the panels; they flip to the open side instead.
  if (!exporting) for (const b of uiRects) add(b);
  const marked = (i) => at.has(i) || i === pinned || evNow.has(i) || markR.has(i);
  for (const [i, x, y] of vis) { const m = radius(i); add([x - m, y - m, x + m, y + m], marked(i) ? hard : soft); }
  for (const sp of spots) add(sp.pill);

  // Who gets a name, most important first.
  const kindOf = (i) => {
    if (at.has(i)) return "tracker";
    const kw = showKeys ? keyOf.get(i) : null;
    if (kw?.capital === "major") return "major";
    if (evNow.has(i)) return "event";
    if (kw) return kw.capital || kw.tier || "other";
    return "other";
  };
  const rank = { tracker: -1, major: 0, event: 1, minor: 2, regional: 3, rare: 4, critical: 5, useful: 6, other: 7 };
  const list = [];
  const quick = !exporting && busy();
  for (const v of vis) {
    const kind = kindOf(v[0]);
    if (k < LABEL_FROM[kind]) continue;
    if (kind === "other" && vis.length > 1500 && !exporting) continue;
    if (quick && rank[kind] > 3) continue;
    list.push([rank[kind], kind, ...v]);
  }
  list.sort((a, b) => a[0] - b[0]);

  const fs = labelFont(k);
  bctx.textBaseline = "middle";
  bctx.textAlign = "left";
  bctx.lineJoin = "round";
  for (const [rk, kind, i, x, y] of list) {
    const big = rk <= 3;
    const size = kind === "major" ? fs + 2 : big ? fs + 1 : fs;
    const font = `${big || kind === "rare" ? 700 : 600} ${size}px ${MAP_FONT}`;
    const label = disp(systems[i].n);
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
      bctx.fillStyle = kind === "major" || big && kind !== "event" ? "#ffe9a8" : kind === "event" || kind === "tracker" ? "#ffffff" : rk <= 6 ? "#f3f0e4" : "rgba(255,255,255,0.86)";
      bctx.fillText(label, lx, ty);
      break;
    }
  }
}

let hot = -1, hotUntil = 0, hover = -1, pinned = -1;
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
  const seen = new Set();
  for (const ev of st.events) {
    if (ev.i === undefined) continue;
    const [x, y] = toScreen(SX[ev.i], SY[ev.i]);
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
    } else if (ev.type === "contested") {
      drawSwords(c, x, y, 6.5, fcolor(ev.by));
    }
    seen.add(ev.i);
  }
}
// Two crossed blades: fighting has started but the world hasn't fallen.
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
    const g = cv.getContext("2d");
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
    // Name tag, with a stalk down to the world when it had to be stacked higher.
    const [x0, y0, x1] = pill, w = x1 - x0;
    if (y0 < y - 31) {
      c.beginPath(); c.moveTo(x, y - 8); c.lineTo(x, y0 + 18);
      c.strokeStyle = "rgba(255,255,255,0.45)"; c.lineWidth = 1; c.stroke();
    }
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

let wasBusy = false, lastFrame = 0;
let frozen = false; // a timelapse is drawing into the shared canvases
function frameLoop(now) {
  if (frozen) { requestAnimationFrame(frameLoop); return; }
  // With nobody touching the map only the trail dashes and marker pulses move: draw those about
  // 30 times a second to save battery. Dragging, zooming, flights, chapter changes and Play get every frame.
  if (!(flight || anim || baseDirty || wasBusy || playTimer || busy()) && now - lastFrame < 30) {
    requestAnimationFrame(frameLoop);
    return;
  }
  lastFrame = now;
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
  if (baseDirty || anim) { drawBase(now); baseDirty = false; }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(base, 0, 0);
  drawMarkers(now);
  drawTrackers(now);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (pinned >= 0) { jumpRing(ctx, pinned); ring(ctx, pinned, "#f5c518", 12); }
  if (hot >= 0 && now < hotUntil) ring(ctx, hot, "#ffffff", 11 + (still ? 0 : 2 * Math.sin(now / 150)));
  if (hover >= 0) ring(ctx, hover, "#ffffff", 8);
  requestAnimationFrame(frameLoop);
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
    anim = { t0: performance.now(), dur: 900, cells: changed };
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
}

// ---------- Panels ----------
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
// Dates are spelled out: "29 September 3050".
function fmtDate(d) {
  if (!d) return "";
  const [y, m, day] = d.split("-").map(Number);
  return `${day} ${MONTHS[m - 1]} ${y}`;
}
const fmtDay = (d) => fmtDate(d).replace(/ \d+$/, "");
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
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
  return ev.type === "taken" || ev.type === "transfer" ? iconRing(ev.by) : ev.type === "retaken" ? ICON_X : ev.type === "contested" ? iconSwords(ev.by) : ICON_SHIELD;
}
function evText(ev) {
  if (ev.type === "transfer") {
    const how = HIDDEN.has(ev.from) ? `Settled by ${esc(fname(ev.by))}` : `Passed to ${esc(fname(ev.by))} from ${esc(fname(ev.from))}`;
    return how + (ev.note ? ` · ${esc(ev.note)}` : "");
  }
  if (ev.type === "taken") return `Taken by ${esc(fname(ev.by))} from ${esc(fname(ev.from))}`;
  if (ev.type === "retaken") return `Retaken by ${esc(fname(ev.by))} from ${esc(fname(ev.from))}`;
  if (ev.type === "contested") return `${esc(fname(ev.by))} attacks; ${esc(fname(ev.from))} fights on`;
  return `${esc(fname(ev.by))} attack held off by ${esc(fname(ev.from))}`;
}
// Short faction names for the contact log: "WOLF ← FC".
const SHORT = { CCS: "Sun-Tzu", CJF: "Falcon", CGB: "Bear", CSJ: "Jaguar", CSV: "Viper", CDS: "Shark", CHH: "Horses", CSR: "Raven", CCO: "Coyote", CIH: "Ice Hellion", CGS: "Goliath" };
const short = (c) => (SHORT[c] || (isClan(c) ? fname(c).replace(/^Clan\s+/, "") : c)).toUpperCase();
function evShort(ev) {
  if (ev.type === "taken") return `${short(ev.by)} ← ${short(ev.from)}`;
  if (ev.type === "retaken") return `${short(ev.by)} retakes`.toUpperCase();
  if (ev.type === "contested") return `${short(ev.by)} vs ${short(ev.from)}`.toUpperCase();
  return `${short(ev.from)} holds`.toUpperCase();
}
const evColor = (ev) => fcolor(ev.type === "defended" ? ev.from : ev.by);
const evClan = (ev) => (ev.type === "retaken" ? ev.from : ev.by); // for the by-clan grouping
const pad2 = (n) => String(n).padStart(2, "0");

let feedScope = "step";
let feedSort = "date";

// Worlds each faction holds (inside the Inner Sphere area), for the order of battle.
function heldCounts(own) {
  const held = new Map();
  for (let i = 0; i < N; i++) {
    const c = own[i];
    if (HIDDEN.has(c) || clanSpace[i] || SX[i] * SX[i] + SY[i] * SY[i] > IS_RADIUS * IS_RADIUS) continue;
    held.set(c, (held.get(c) || 0) + 1);
  }
  return held;
}
function groupHeld(held) {
  const g = { is: [], clan: [], periphery: 0, other: 0 };
  for (const [c, n] of held) {
    const k = legendGroup(c);
    if (k === "is" || k === "clan") g[k].push([c, n]);
    else g[k] += n;
  }
  return g;
}
const startHeld = heldCounts(startOwner);
const startGroups = groupHeld(startHeld);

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
      <span class="track-btn" title="${esc(t.name)} hasn't appeared yet">${iconDiamond(t.color)}<b title="${esc(t.name)}">${esc(t.label)}</b><span class="k">not yet</span></span>
      ${followBtn(t)}${trailBtn(t)}<span class="track-gap" aria-hidden="true"></span>
    </div>`;
    }
    const last = path[path.length - 1], on = isShown(t.id), world = disp(systems[last.i].n);
    const open = openHist.has(t.id), hid = `hist-${esc(t.id)}`;
    // Every place so far, newest first; the place links fly there, the chapter links jump to that chapter.
    const hist = open ? `<ol class="track-hist" id="${hid}">${path.slice().reverse().map((m) => {
      const w = disp(systems[m.i].n);
      const ch = m.step < 0 ? `<span class="hist-ch">Start</span>` : `<button type="button" class="hist-ch" data-step="${m.step}" title="Go to ${esc(stepName(m.step))}">${esc(chShort(m.step))}</button>`;
      return `<li>${ch}<button type="button" class="hist-world" data-i="${m.i}" title="Show ${esc(w)} on the map">${esc(w)}</button>${m.note ? `<span class="hist-note">${esc(m.note)}</span>` : ""}</li>`;
    }).join("")}</ol>` : "";
    return `<div class="track-row${on ? "" : " off"}">
      <input type="checkbox" data-t="${esc(t.id)}" ${on ? "checked" : ""} aria-label="Show ${esc(t.name)} on the map" style="accent-color:${t.color}">
      <button type="button" class="track-btn" data-i="${last.i}" title="Show ${esc(world)} on the map${last.note ? ` · ${esc(last.note)}` : ""} · ${fmtDate(last.date)}">${iconDiamond(t.color)}<b title="${esc(t.name)}">${esc(t.label)}</b><span class="k">@</span><b>${esc(world)}</b></button>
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
  const TYPE_ORDER = { taken: 0, contested: 1, defended: 2, retaken: 3 };
  const byDate = (evs) => {
    const dayAt = new Map(), n = new Map(), key = (ev) => `${ev.date}|${evClan(ev) ?? ""}`;
    evs.forEach((ev, k) => { if (!dayAt.has(ev.date)) dayAt.set(ev.date, k); n.set(key(ev), (n.get(key(ev)) || 0) + 1); });
    return [...evs].sort((a, b) => dayAt.get(a.date) - dayAt.get(b.date) || n.get(key(b)) - n.get(key(a))
      || String(evClan(a) ?? "").localeCompare(String(evClan(b) ?? "")) || (TYPE_ORDER[a.type] ?? 9) - (TYPE_ORDER[b.type] ?? 9)
      || disp(a.world).localeCompare(disp(b.world)));
  };
  let html = "";
  if (feedSort === "clan") {
    const groups = new Map();
    for (const r of rows) (groups.get(evClan(r[0])) || groups.set(evClan(r[0]), []).get(evClan(r[0]))).push(r);
    for (const [c, list] of [...groups].sort((a, b) => b[1].length - a[1].length)) {
      const n = { taken: 0, retaken: 0, defended: 0, contested: 0 };
      list.forEach(([ev]) => n[ev.type]++);
      const parts = [n.taken && `${n.taken} taken`, n.contested && `${n.contested} attacked`, n.retaken && `${n.retaken} lost`, n.defended && `${n.defended} repulsed`].filter(Boolean).join(" · ");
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
  $("feedTitle").textContent = `Contact log · ${scope === "step" ? "chapter" : scope === "wave" ? w.label : "all"} · ${rows.length}`;
  $("feedList").innerHTML = html || `<tr class="empty"><td colspan="3">No worlds changed hands${scope === "step" ? " this chapter" : " yet"}.</td></tr>`;

  // Order of battle
  const g = groupHeld(heldCounts(owner));
  g.is.sort((a, b) => IS_ORDER.indexOf(a[0]) - IS_ORDER.indexOf(b[0]));
  g.clan.sort((a, b) => b[1] - a[1]);
  const force = (label, color, n, was, max) => {
    const d = n - was;
    return `<div class="force"><span>${esc(label)}</span><span class="n">${n}</span><span class="d ${d > 0 ? "up" : d < 0 ? "down" : ""}" title="Change since the invasion began">${d > 0 ? `+${d}` : d < 0 ? `−${-d}` : ""}</span><div class="bar"><i style="width:${Math.max(2, (n / max) * 100)}%;background:${color}"></i></div></div>`;
  };
  const isMax = Math.max(1, ...g.is.map((x) => x[1]));
  const clanMax = Math.max(1, ...g.clan.map((x) => x[1]));
  let ob = `<h3>Inner Sphere · worlds held</h3>` + g.is.map(([c, n]) => force(fname(c), fcolor(c), n, startHeld.get(c) || 0, isMax)).join("");
  ob += `<h3>Clans · worlds held</h3>` + (g.clan.length ? g.clan.map(([c, n]) => force(fname(c), fcolor(c), n, startHeld.get(c) || 0, clanMax)).join("") : `<div class="keyrow">None yet</div>`);
  const otherMax = Math.max(g.periphery, g.other, 1);
  ob += `<h3>Other</h3>` + force("Periphery states", PERIPHERY_COLOR, g.periphery, startGroups.periphery, otherMax) + force("Minor & independent", MINOR_COLOR, g.other, startGroups.other, otherMax);
  ob += `<h3>Markers · this chapter</h3>
    <div class="keyrow">${iconRing("CW")}Taken by a Clan</div>
    <div class="keyrow">${ICON_EARLIER}Taken earlier this wave</div>
    <div class="keyrow">${iconSwords("CW")}Attack begins</div>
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
  $("oobBody").innerHTML = ob;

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
    b.textContent = wpx > full.length * 7.5 + 10 ? full : sh && wpx > 24 ? sh : sh && wpx > 9 ? sh.replace(/^W/, "") : "";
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
  const marks = [-1, ...waves.map((w) => w.a)];
  const next = dir > 0 ? marks.find((m) => m > cur) ?? limit : [...marks].reverse().find((m) => m < cur) ?? -1;
  stopPlay();
  setStep(next);
}

// ---------- Interaction ----------
let playTimer = null;
// The chapter chips at the top are a live region; during playback they stay quiet so
// screen readers aren't read every chapter every 1.7 seconds.
const statusBar = document.querySelector(".status");
function stopPlay() {
  clearInterval(playTimer); playTimer = null; $("playBtn").textContent = "Play";
  statusBar.setAttribute("aria-live", "polite");
}
function togglePlay() {
  if (playTimer) return stopPlay();
  if (cur >= limit) setStep(-1, { animate: false });
  statusBar.setAttribute("aria-live", "off");
  $("playBtn").textContent = "Pause";
  const tick = () => { if (cur >= limit) return stopPlay(); setStep(cur + 1); };
  tick();
  playTimer = setInterval(tick, 1700);
}
// At the reader's limit, "next" offers to unlock the next chapter instead of doing nothing.
function stepNext() {
  stopPlay();
  if (cur >= limit && limit < steps.length - 1) return openSpoiler({ want: cur + 1 });
  setStep(cur + 1);
}
$("prevBtn").onclick = () => { stopPlay(); setStep(cur - 1); };
$("nextBtn").onclick = stepNext;
$("playBtn").onclick = togglePlay;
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
      if (i >= 0) { openCard(i); tip.hidden = true; } else { closeCard(); if (e.pointerType !== "mouse") hideTip(); }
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
    <div class="hint">Click for the full history</div>`;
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

// ---------- World card: pinned details for one world ----------
const worldHistory = (i) => (worldEvents.get(i) || []).filter((h) => h.step <= cur);
function openCard(i) {
  pinned = i;
  $("worldCard").hidden = false;
  document.body.classList.add("card-open"); // phones: the card takes the sitrep's place
  baseDirty = true;
  renderCard();
}
function closeCard() {
  if (pinned < 0) return;
  pinned = -1;
  $("worldCard").hidden = true;
  document.body.classList.remove("card-open");
  baseDirty = true;
}
function renderCard() {
  if (pinned < 0) return;
  const i = pinned, kw = keyOf.get(i), fight = contestedNow.get(i);
  const hist = worldHistory(i);
  $("wcName").textContent = disp(systems[i].n);
  let h = `<div class="wc-row">${swatch(owner[i])}<span>Held by <b>${esc(fname(owner[i]))}</b></span></div>`;
  if (fight) h += `<div class="wc-row alert">${iconSwords(fight)}<span>Under attack by <b>${esc(fname(fight))}</b></span></div>`;
  if (kw) h += `<div class="wc-row key">${KEY_ICON(kw)}<span>${esc(keyText(kw))}${kw.note ? ` · ${esc(kw.note)}` : ""}</span></div>`;
  h += visitLines(i, "wc-row key");
  h += `<h3>History to ${cur < 0 ? "the start" : esc(steps[cur].label)}</h3><ol class="wc-hist">`;
  h += `<li><span class="when">Start · ${fmtDate(timeline.start?.date)}</span><span class="what">${swatch(startOwner[i])}Held by ${esc(fname(startOwner[i]))}</span></li>`;
  h += hist.map(({ step, ev }) => `<li><button type="button" class="when" data-s="${step}" title="Go to ${esc(steps[step].label)}">${esc(steps[step].label)} · ${fmtDate(ev.date)}</button><span class="what">${evIcon(ev)}${evText(ev)}</span></li>`).join("");
  h += `</ol>`;
  if (!hist.length) h += `<p class="wc-none">No fighting here so far.</p>`;
  h += `<button type="button" class="mini-btn" id="wcGo">Show on map</button>`;
  $("wcBody").innerHTML = h;
}
$("wcClose").onclick = closeCard;
$("wcBody").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  if (b.id === "wcGo") focusWorld(pinned);
  else if (b.dataset.s !== undefined) { stopPlay(); setStep(+b.dataset.s); }
});

// ---------- Find a world ----------
const normS = (t) => t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9 ]/g, "");
const searchable = [];
for (let i = 0; i < N; i++) if (active[i]) searchable.push([i, normS(disp(systems[i].n)), normS(systems[i].n)]);
const keyRank = (i) => { const kw = keyOf.get(i); return !kw ? 9 : kw.capital === "major" ? 0 : kw.capital ? 1 : 2; };
function searchWorlds(q) {
  q = normS(q).trim();
  if (!q) return [];
  const pre = [], sub = [];
  // Worlds nobody holds yet (Zertarum before the story finds it) stay out, so search can't spoil them.
  for (const [i, a, b] of searchable) if (!HIDDEN.has(owner[i])) (a.startsWith(q) ? pre : b.includes(q) ? sub : null)?.push(i);
  const order = (x, y) => keyRank(x) - keyRank(y) || systems[x].n.localeCompare(systems[y].n);
  return [...pre.sort(order), ...sub.sort(order)].slice(0, 8);
}
const searchIn = $("searchIn"), searchList = $("searchList");
let results = [], sel = -1;
function renderResults() {
  searchList.hidden = !searchIn.value.trim();
  searchIn.setAttribute("aria-expanded", !searchList.hidden);
  searchList.innerHTML = results.length
    ? results.map((i, n) => {
        const kw = keyOf.get(i);
        return `<li role="option" id="sr${n}" data-i="${i}" aria-selected="${n === sel}">${kw ? KEY_ICON(kw) : `<span class="kspace"></span>`}<span class="nm">${esc(disp(systems[i].n))}</span><span class="ow">${swatch(owner[i])}${esc(short(owner[i]))}</span></li>`;
      }).join("")
    : `<li class="none">No world called that</li>`;
  if (sel >= 0) searchIn.setAttribute("aria-activedescendant", `sr${sel}`); else searchIn.removeAttribute("aria-activedescendant");
}
function closeSearch() {
  searchList.hidden = true;
  searchIn.setAttribute("aria-expanded", false);
}
function pickResult(i) {
  searchIn.value = "";
  closeSearch();
  searchIn.blur();
  setSearchOpen(false);
  showWorld(i);
}
searchIn.addEventListener("input", () => { results = searchWorlds(searchIn.value); sel = results.length ? 0 : -1; renderResults(); });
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
  const li = e.target.closest("li[data-i]");
  if (li) { e.preventDefault(); pickResult(+li.dataset.i); }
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
    const c = out.getContext("2d");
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
// Fit a world box into a w × h picture.
function fitBox(x0, y0, x1, y1, w, h) {
  const k = Math.min(w / (x1 - x0), h / (y1 - y0));
  return { k, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
}
// Front for a timelapse: one frame for a whole wave (or a named band between waves), so the
// camera holds still while the wave plays out instead of re-framing every chapter. Chapters
// past the end of the GIF are left out, so it can't hint at fighting the reader hasn't reached.
function gifFrontBox(s, to) {
  if (s < 0) return frontBounds(0);
  const w = waveAt(s);
  if (w) return boxAround(hitsIn(w.a, Math.min(w.b, to))) || frontBounds(s);
  const band = steps[s].interlude;
  if (band) {
    let a = s, b = s;
    while (a > 0 && steps[a - 1].interlude === band && !steps[a - 1].wave) a--;
    while (b < to && steps[b + 1].interlude === band && !steps[b + 1].wave) b++;
    return boxAround(hitsIn(a, b)) || frontBounds(s);
  }
  return frontBounds(s);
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
  if (camera === "front") for (let n = 1; n < views.length; n++) {
    const a = views[n - 1], b = views[n];
    const hw = w / 2 / b.k, hh = h / 2 / b.k, aw = w / 2 / a.k, ah = h / 2 / a.k;
    const inside = b.cx - hw >= a.cx - aw && b.cx + hw <= a.cx + aw && b.cy - hh >= a.cy - ah && b.cy + hh <= a.cy + ah;
    if (inside && b.k / a.k < 1.6) views[n] = a;
  }
  return views;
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
  // Frames draw on a canvas of their own. willReadFrequently keeps it off the GPU: Firefox on
  // Android sometimes dropped the largest territory (the Federated Commonwealth) from the first
  // frame drawn on a fresh accelerated canvas. The live map's canvas is left alone.
  base = document.createElement("canvas");
  base.width = w;
  base.height = h;
  bctx = base.getContext("2d", { willReadFrequently: true });
  const out = document.createElement("canvas");
  out.width = w;
  out.height = h + CAPTION_H;
  const c = out.getContext("2d", { willReadFrequently: true });
  const gif = GIFEncoder();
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
    const { data } = c.getImageData(0, 0, out.width, out.height);
    const palette = quantize(data, 256);
    gif.writeFrame(applyPalette(data, palette), out.width, out.height, { palette, delay: ms });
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
      from, to, camera, who, size: $("gifSize").value, delay: +$("gifSpeed").value, signal: gifJob.signal,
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
  $("help").showModal();
}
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
document.querySelectorAll(".seg button").forEach((b) => b.addEventListener("click", () => {
  if (b.dataset.scope) feedScope = b.dataset.scope;
  if (b.dataset.sort) feedSort = b.dataset.sort;
  b.parentElement.querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b));
  renderPanels();
}));
$("oobBody").addEventListener("change", (e) => {
  if (e.target.id === "keysToggle") { showKeys = e.target.checked; baseDirty = true; }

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
  if (e.target.dataset.t) setTrackerShown(e.target.dataset.t, e.target.checked);
});

// Panels slide off their edge when hidden, leaving a small tab (nub) there to bring them back;
// the map's labels then use the space.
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
  btn.onclick = (e) => set(!panel.classList.contains("collapsed"), !!e);
  nub.onclick = () => set(false, true);
  panel.addEventListener("transitionend", (e) => {
    if (e.target === panel && e.propertyName === "transform") { refreshUiRects(); baseDirty = true; }
  });
}
collapser("oobCollapse", "oob", "oobNub");
collapser("sitrepCollapse", "sitrep", "sitrepNub");
function setLog(open) {
  $("logBody").hidden = !open;
  $("logToggle").setAttribute("aria-expanded", open);
}
$("logToggle").onclick = () => { setLog($("logBody").hidden); baseDirty = true; };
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
if (narrow()) setLog(false);
buildTrack();
syncLayout();
// Opening chapter: a #chapter link, else the last chapter the reader has read.
// First visits ask how far the reader has got, with the map at the start behind the question.
const fromHash = parseInt(location.hash.slice(1), 10);
const hashStep = Number.isFinite(fromHash) ? steps.findIndex((st, si) => chNum(si) === fromHash) : -2;
if (readTo === null) {
  setStep(-1, { animate: false });
  openSpoiler({ first: true, want: hashStep >= 0 ? hashStep : null });
} else if (hashStep > limit) {
  setStep(limit, { animate: false });
  openSpoiler({ want: hashStep });
} else setStep(hashStep === -2 ? limit : hashStep, { animate: false });
// A chapter link opened in a tab that already has the map.
window.addEventListener("hashchange", () => {
  const n = parseInt(location.hash.slice(1), 10);
  const si = steps.findIndex((st, k) => chNum(k) === n);
  if (si < 0 || si === cur) return;
  stopPlay();
  if (si > limit) { setStep(limit); openSpoiler({ want: si }); } else setStep(si);
});
// Phones: the situation report starts folded so the map has room; its header stays to open it.
if (narrow()) $("sitrepCollapse").onclick();
// Small laptops and tablets: with both panels open the map is a thin strip, so the order of battle starts folded.
else if (W < 1200) $("oobCollapse").onclick();
Object.assign(view, frame(...frontBounds()));
refreshUiRects();
// Panels that start hidden shouldn't be seen sliding away; animate only from here on.
requestAnimationFrame(() => requestAnimationFrame(() => document.documentElement.classList.add("ready")));
// Web fonts arrive after the first draw: measure and draw names again then.
document.fonts?.ready.then(() => { widthCache.clear(); syncLayout(); fitWaveLabels(); refreshUiRects(); });
requestAnimationFrame((t) => {
  frameLoop(t);
  window.mapReady = true;
  $("loading")?.remove();
});
