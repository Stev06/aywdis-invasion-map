// The map's data and geometry, with no DOM: app.js draws from it, and tests/ check it under Node.
// Everything here is a plain function of its arguments.

// Each power's colour. Neighbours have to stay apart for colour-blind readers too, which
// tests/colors.test.mjs checks for every pair that shares a border in the story.
export const COLORS = {
  FC: "#f5c518", LA: "#f5c518", FS: "#f5c518",
  DC: "#e3262b", FWL: "#9b45b2", CC: "#1f8a3c", CCS: "#8fae2e", SIC: "#b5e0b8", FRR: "#55dcfa", CS: "#c3cad6",
  CW: "#e4a7a9", CJF: "#6ff598", CGB: "#1597e5", CSJ: "#ebebeb", CNC: "#f7ff8a", CSV: "#2f9385",
  CHH: "#22dcc2", CSR: "#a7c9f5", CSA: "#b52ce8", CDS: "#2e6f8e", CCO: "#8b5a2b", CIH: "#2f2fe8",
  CB: "#c98a5c", CBS: "#c9605d", CFM: "#d9773a", CCC: "#5d70e0",
};
export const PERIPHERY_COLOR = "#949688";
export const MINOR_COLOR = "#59606f";

// Owners that aren't drawn: undiscovered (a world the story adds later) and abandoned.
export const HIDDEN = new Set(["UND", "ABN"]);

// Data names can carry aliases, e.g. "Star's End (Novo Cressidas)"; show the short form.
export const disp = (n) => n.replace(/\s*\(.*\)\s*$/, "");

// Name -> index, under the full name and the short form (the full name wins a clash).
export function nameIndex(systems) {
  const byName = new Map(systems.map((s, i) => [s.n, i]));
  systems.forEach((s, i) => { const d = disp(s.n); if (!byName.has(d)) byName.set(d, i); });
  return byName;
}

// Runs of chapters with the same wave, as {label, a, b} (first and last step index).
export function buildWaves(steps) {
  const waves = [];
  steps.forEach((st, si) => {
    const w = waves[waves.length - 1];
    if (st.wave && w && w.label === st.wave && w.b === si - 1) w.b = si;
    else if (st.wave) waves.push({ label: st.wave, a: si, b: si });
  });
  return waves;
}

// Who holds each world after each chapter, which fights are still going on, and each world's history.
// ownersByStep[0] is the start; ownersByStep[s + 1] is after step s. Same for contestedByStep
// (world -> attacker). Sets ev.i on each event it can place. Unknown worlds are passed to warn.
export function computeTimeline(startOwner, steps, byName, warn = () => {}) {
  const ownersByStep = [startOwner];
  const contestedByStep = [new Map()];
  const worldEvents = new Map(); // world index -> [{step, ev}]
  const log = (i, si, ev) => { if (!worldEvents.has(i)) worldEvents.set(i, []); worldEvents.get(i).push({ step: si, ev }); };
  steps.forEach((st, si) => {
    const o = ownersByStep[si].slice();
    const fight = new Map(contestedByStep[si]);
    for (const ev of st.events || []) {
      const i = byName.get(ev.world);
      if (i === undefined) { warn(`Unknown world in timeline: ${ev.world}`); continue; }
      ev.i = i;
      if (ev.type === "taken" || ev.type === "retaken") o[i] = ev.by;
      // "contested" marks a fight still going on; any later event on the world settles it.
      if (ev.type === "contested") fight.set(i, ev.by); else fight.delete(i);
      log(i, si, ev);
    }
    // Quiet hand-overs (a treaty, a new state, a hidden base settled): owners change, but they
    // aren't fights, so they stay out of the contact log and only show in the world's history.
    for (const t of st.transfers || []) {
      const i = byName.get(t.world);
      if (i === undefined) { warn(`Unknown world in timeline: ${t.world}`); continue; }
      const ev = { type: "transfer", date: st.date, world: t.world, by: t.to, from: o[i], note: t.note, i };
      o[i] = t.to;
      fight.delete(i);
      log(i, si, ev);
    }
    ownersByStep.push(o);
    contestedByStep.push(fight);
  });
  return { ownersByStep, contestedByStep, worldEvents };
}

// Plot points tied to a world (those with a "world"), by world index: [{step, text, tracker}] in story
// order. The world card shows them in its history beside the changes of hands.
export function worldStory(steps, byName) {
  const story = new Map();
  steps.forEach((st, si) => (st.plot || []).forEach((p) => {
    if (!p || typeof p !== "object" || !p.world) return;
    const i = byName.get(p.world) ?? byName.get(disp(p.world));
    if (i === undefined) return;
    if (!story.has(i)) story.set(i, []);
    story.get(i).push({ step: si, text: p.text, tracker: p.tracker });
  }));
  return story;
}
// A world's history up to step cur: its events ({step, ev}) and story lines ({step, text}) in step order,
// the events of a step before its story lines. Later steps are left out (spoilers).
export function worldHistoryAt(events = [], story = [], cur) {
  const out = [...events.filter((h) => h.step <= cur), ...story.filter((s) => s.step <= cur)];
  return out.map((h, n) => [h, n]).sort(([a, n], [b, m]) => a.step - b.step || ("ev" in b) - ("ev" in a) || n - m).map(([h]) => h);
}

// Important-world entries as [index, entry]. An entry may hold only for some chapters
// ("from" / "until", both included), so a world's marker can change as the story goes on.
export function keystoneEntries(worlds, byName, warn = () => {}) {
  const out = [];
  for (const kw of worlds || []) {
    const i = byName.get(kw.world);
    if (i === undefined) { warn(`Unknown keystone world: ${kw.world}`); continue; }
    out.push([i, kw]);
  }
  return out;
}
// The entries that hold at chapter ch, by world index.
export function keysAt(entries, ch) {
  const m = new Map();
  for (const [i, kw] of entries) if ((kw.from ?? -Infinity) <= ch && ch <= (kw.until ?? Infinity)) m.set(i, kw);
  return m;
}

// A step's chapter number; steps without one count from 1.
export const chapterNum = (steps, si) => steps[si].chapter ?? si + 1;
// The chapter on screen at step cur; before the first step it is the chapter before it.
export const chapterAt = (steps, cur) => (cur < 0 ? (steps[0]?.chapter ?? 1) - 1 : chapterNum(steps, cur));
// The last step the reader may see: readTo is null (not asked yet), "all", or a chapter number as text.
export function limitIndex(steps, readTo) {
  if (readTo === null || readTo === "all") return steps.length - 1;
  const n = Number(readTo);
  if (!Number.isFinite(n)) return -1; // something we didn't write: show nothing past the start
  let last = -1;
  steps.forEach((st, si) => { if (chapterNum(steps, si) <= n) last = si; });
  return last;
}
// The step a "#42" link asks for: its index, -1 if no step has that chapter, null without a number.
export function stepForHash(steps, hash) {
  const n = parseInt(String(hash).replace(/^#/, ""), 10);
  if (!Number.isFinite(n)) return null;
  return steps.findIndex((st, si) => chapterNum(steps, si) === n);
}

// Where the reader left the map, from the text saved in the browser: { step, view, follow }.
// step is -1 for before the invasion, or null if that chapter isn't on the map any more; view is
// null unless it's a usable camera. Null when nothing usable was saved.
export function readPlace(steps, text) {
  let p;
  try { p = JSON.parse(text); } catch { return null; }
  if (!p || typeof p !== "object" || !Number.isFinite(p.ch)) return null;
  const at = p.ch === 0 ? -1 : steps.findIndex((st, si) => chapterNum(steps, si) === p.ch);
  const v = p.view, ok = v && [v.cx, v.cy, v.k].every(Number.isFinite) && v.k > 0;
  return {
    step: p.ch !== 0 && at < 0 ? null : at,
    view: ok ? { cx: v.cx, cy: v.cy, k: Math.max(0.15, Math.min(30, v.k)) } : null,
    follow: typeof p.follow === "string" ? p.follow : null,
  };
}

// Tracked characters (KaTanya, Victor, ...): [{id, name, label, color}], and each one's moves in
// order with the step they happen in (-1 = start): routes, id -> [{i, step, ...move}]. Older data
// with a single "tracker" still works. A move or plot point names its character with "who" (moves)
// or "tracker" (plot); none, or an id nobody has, means the first.
export function buildTrackers(timeline, byName, colors, warn = () => {}) {
  const list = timeline.trackers || (timeline.tracker ? [{ id: "main", ...timeline.tracker }] : []);
  const trackers = list.map((t, n) => ({ id: t.id || `t${n}`, name: t.name, label: t.short || t.name, color: t.color || colors[n % colors.length] }));
  const byId = new Map(trackers.map((t) => [t.id, t]));
  const whoOf = (v) => (typeof v === "string" ? byId.get(v) : null) || trackers[0];
  const routes = new Map(trackers.map((t) => [t.id, []]));
  const add = (moves, step) => (moves || []).forEach((m) => {
    const i = byName.get(m.world);
    if (i === undefined) { warn(`Unknown tracker world: ${m.world}`); return; }
    routes.get(whoOf(m.who)?.id)?.push({ i, step, ...m });
  });
  add(timeline.start?.moves, -1);
  (timeline.steps || []).forEach((st, k) => add(st.moves, k));
  return { trackers, byId, whoOf, routes };
}

// GIF camera: keep the previous view when the next would fit inside it without zooming in by
// 1.6 times or more, so small shifts between chapters don't jolt the picture. Views are {k, cx, cy}
// for a w by h picture; returns a new list.
export function steadyViews(views, w, h) {
  const out = views.slice();
  for (let n = 1; n < out.length; n++) {
    const a = out[n - 1], b = out[n];
    const hw = w / 2 / b.k, hh = h / 2 / b.k, aw = w / 2 / a.k, ah = h / 2 / a.k;
    const inside = b.cx - hw >= a.cx - aw && b.cx + hw <= a.cx + aw && b.cy - hh >= a.cy - ah && b.cy + hh <= a.cy + ah;
    if (inside && b.k / a.k < 1.6) out[n] = a;
  }
  return out;
}

// ---------- Geometry: each world's territory = circle clipped by bisectors ----------

// Clip polygon (px, py) to the half-plane nx*x + ny*y <= c. pt[k] tags edge k (the neighbour it
// faces, -1 for none); new edges on the cut line get tagNew.
export function clip(px, py, pt, nx, ny, c, tagNew) {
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

// A grid for "worlds near (x, y)": calls fn(j) for every world in the 3x3 block of cells of size g.
export function makeNear(SX, SY, g) {
  const grid = new Map();
  const key = (gx, gy) => gx * 100003 + gy;
  for (let i = 0; i < SX.length; i++) {
    const k = key(Math.floor(SX[i] / g), Math.floor(SY[i] / g));
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(i);
  }
  return (x, y, fn) => {
    const gx = Math.floor(x / g), gy = Math.floor(y / g);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const list = grid.get(key(gx + a, gy + b));
      if (list) for (const j of list) fn(j);
    }
  };
}

export const GEOMETRY = {
  R: 32,        // territory radius around a world on the edge of settled space, light years
  R_INNER: 75,  // radius for worlds surrounded by others, so empty pockets inside a realm get filled
  R_STORY: 20,  // radius for worlds the story adds that MegaMek doesn't have
  SEG: 40,      // circle segments
  CLAN_SPACE: 560, // Clan worlds held at the start beyond this far from Terra are "Clan space"
};

// Territory cells and the old Clan border. positions: [{x, y}]; isClan(code) -> bool.
// Returns, by world index: active (ever drawn), RAD, holding (a Clan pocket world at the start),
// clanSpace, cells ({px, py, pt}: polygon in map coordinates, pt = neighbour across each edge or -1),
// storyHost (for a world the story adds: the neighbour whose colour it takes while hidden, else -1);
// and holdingSegs, the edges between pocket worlds and the rest ([x1, y1, x2, y2], y flipped for the canvas).
export function buildGeometry(positions, startOwner, ownersByStep, isClan, opts = {}) {
  const { R, R_INNER, R_STORY, SEG, CLAN_SPACE } = { ...GEOMETRY, ...opts };
  const N = positions.length;
  const SX = new Float64Array(N), SY = new Float64Array(N);
  positions.forEach((s, i) => { SX[i] = s.x; SY[i] = s.y; });
  const near = makeNear(SX, SY, 2 * R_INNER);
  // Worlds that are never owned (abandoned/undiscovered) get no territory, so they don't punch holes.
  const active = new Uint8Array(N);
  for (let i = 0; i < N; i++) active[i] = ownersByStep.some((o) => !HIDDEN.has(o[i])) ? 1 : 0;
  const isStory = (i) => startOwner[i] === "UND";
  // A world counts as "inner" when it has neighbours within 100 ly on every side
  // (no empty arc wider than 100 degrees). Inner worlds get the larger radius.
  const RAD = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    if (!active[i]) continue;
    const angles = [];
    near(SX[i], SY[i], (j) => {
      if (j === i || !active[j] || isStory(j)) return; // story-added worlds don't count
      const dx = SX[j] - SX[i], dy = SY[j] - SY[i];
      if (dx * dx + dy * dy < 100 * 100) angles.push(Math.atan2(dy, dx));
    });
    angles.sort((a, b) => a - b);
    let gap = angles.length ? 2 * Math.PI - (angles[angles.length - 1] - angles[0]) : 2 * Math.PI;
    for (let k = 1; k < angles.length; k++) gap = Math.max(gap, angles[k] - angles[k - 1]);
    RAD[i] = gap < (100 * Math.PI) / 180 ? R_INNER : R;
    // Worlds the story adds (Zertarum) are placed by guess, so they keep a small area of their own.
    if (isStory(i)) RAD[i] = R_STORY;
  }
  // Worlds a Clan already held when the map starts: the Periphery pockets taken before the invasion.
  // A world the story brings in later counts too if a Clan is its first owner (Zertarum).
  const firstOwner = (i) => ownersByStep.find((o) => !HIDDEN.has(o[i]))?.[i];
  const holding = new Uint8Array(N);
  for (let i = 0; i < N; i++) holding[i] = isClan(startOwner[i]) || (HIDDEN.has(startOwner[i]) && isClan(firstOwner(i))) ? 1 : 0;
  // Clan space: the homeworlds and the stations on the way. Drawn, but left out of counts and of All.
  const clanSpace = new Uint8Array(N);
  for (let i = 0; i < N; i++) clanSpace[i] = holding[i] && SX[i] ** 2 + SY[i] ** 2 > CLAN_SPACE ** 2 ? 1 : 0;

  const cells = new Array(N);
  for (let i = 0; i < N; i++) {
    if (!active[i]) { cells[i] = { px: [], py: [], pt: [] }; continue; }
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
      if (d2 === 0) { if (j < i) px = py = pt = []; return; } // two worlds on one spot: the first keeps it
      const mx = (SX[i] + SX[j]) / 2, my = (SY[i] + SY[j]) / 2;
      [px, py, pt] = clip(px, py, pt, dx, dy, dx * mx + dy * my, j);
    });
    cells[i] = { px, py, pt };
  }
  sharedEdges(cells);

  // The old border: edges between a pocket world and one that wasn't Clan-held at the start.
  const holdingSegs = [];
  for (let i = 0; i < N; i++) {
    if (!holding[i]) continue;
    const { px, py, pt } = cells[i];
    for (let k = 0; k < px.length; k++) {
      const j = pt[k];
      if (j < 0 || holding[j]) continue;
      const k2 = (k + 1) % px.length;
      holdingSegs.push([px[k], -py[k], px[k2], -py[k2]]);
    }
  }

  // A world the story adds starts hidden; until it appears, its area takes the colour of the
  // nearest world it borders (Zertarum: Erewhon), so the map looks the same as without it.
  const storyHost = new Int32Array(N).fill(-1);
  for (let i = 0; i < N; i++) {
    if (!active[i] || !isStory(i)) continue;
    let best = Infinity;
    for (const j of new Set(cells[i].pt)) {
      if (j < 0) continue;
      const d = Math.hypot(SX[j] - SX[i], SY[j] - SY[i]);
      if (d < best) { best = d; storyHost[i] = j; }
    }
  }
  return { SX, SY, near, active, RAD, holding, clanSpace, cells, holdingSegs, storyHost };
}

// The cut along the bisector of worlds i and j is tagged j in i's cell, but j's own area can stop short
// of it (a smaller circle, or a third world cutting in), and then i faces empty space or that third
// world there. Keep the tag only on the stretch j's cell also has (tagged i); the rest becomes an outer
// edge (-1). Both sides then agree, so borders are drawn where owners differ and never inside a realm.
// Changes cells in place, adding corners where an edge is split.
export function sharedEdges(cells) {
  const out = cells.map(({ px, py, pt }, i) => {
    const ox = [], oy = [], ot = [];
    for (let k = 0; k < px.length; k++) {
      const j = pt[k], k2 = (k + 1) % px.length;
      ox.push(px[k]); oy.push(py[k]);
      if (j < 0) { ot.push(-1); continue; }
      const ax = px[k], ay = py[k], dx = px[k2] - ax, dy = py[k2] - ay, L2 = dx * dx + dy * dy;
      if (!(L2 > 0)) { ot.push(-1); continue; }
      // Where along this edge (0..1) j's matching edges lie.
      const spans = [];
      const c = cells[j];
      for (let m = 0; m < c.px.length; m++) {
        if (c.pt[m] !== i) continue;
        const m2 = (m + 1) % c.px.length;
        let t1 = ((c.px[m] - ax) * dx + (c.py[m] - ay) * dy) / L2, t2 = ((c.px[m2] - ax) * dx + (c.py[m2] - ay) * dy) / L2;
        if (t1 > t2) [t1, t2] = [t2, t1];
        t1 = Math.max(0, t1); t2 = Math.min(1, t2);
        if (t2 > t1) spans.push([t1, t2]);
      }
      spans.sort((a, b) => a[0] - b[0]);
      const eps = 0.01 / Math.sqrt(L2); // pieces shorter than 0.01 ly are rounding
      const pieces = []; // [start, tag], the first starting at 0
      let pos = 0;
      for (const [a, b] of spans) {
        if (b <= pos + eps) continue;
        if (a > pos + eps) pieces.push([pos, -1], [a, j]);
        else if (pieces[pieces.length - 1]?.[1] !== j) pieces.push([pos, j]);
        pos = b;
      }
      if (1 - pos > eps) pieces.push([pos, -1]);
      if (!pieces.length) pieces.push([0, spans.length ? j : -1]); // an edge shorter than 0.01 ly
      ot.push(pieces[0][1]);
      for (const [t, tag] of pieces.slice(1)) { ox.push(ax + dx * t); oy.push(ay + dy * t); ot.push(tag); }
    }
    return { px: ox, py: oy, pt: ot };
  });
  out.forEach((c, i) => { cells[i] = c; });
  return cells;
}

// Who a world's area is drawn for under owners o: its owner, or while a story world is hidden, its host's.
export const areaOwnerOf = (storyHost, o, i) => (HIDDEN.has(o[i]) && storyHost[i] >= 0 ? o[storyHost[i]] : o[i]);

// Join segments [x1, y1, x2, y2] that meet end to end into polylines (arrays of [x, y]), so a
// dashed stroke runs on without restarting at every corner. Open lines are walked from one end.
export function chainLines(segs) {
  const key = (x, y) => `${Math.round(x * 100)},${Math.round(y * 100)}`;
  const ends = new Map(); // point -> segment indexes touching it
  segs.forEach(([x1, y1, x2, y2], s) => {
    for (const p of [key(x1, y1), key(x2, y2)]) { if (!ends.has(p)) ends.set(p, []); ends.get(p).push(s); }
  });
  const used = new Uint8Array(segs.length);
  const walk = (x, y, line) => {
    for (;;) {
      const here = key(x, y);
      const next = (ends.get(here) || []).find((s) => !used[s]);
      if (next === undefined) return;
      used[next] = 1;
      const [a, b, c, d] = segs[next];
      [x, y] = key(a, b) === here ? [c, d] : [a, b];
      line.push([x, y]);
    }
  };
  const loose = (q) => ends.get(key(segs[q][0], segs[q][1])).length === 1 || ends.get(key(segs[q][2], segs[q][3])).length === 1;
  const order = [...segs.keys()].sort((s, t) => (loose(s) ? 0 : 1) - (loose(t) ? 0 : 1));
  const lines = [];
  for (const s of order) {
    if (used[s]) continue;
    used[s] = 1;
    let [x1, y1, x2, y2] = segs[s];
    if (ends.get(key(x1, y1)).length !== 1 && ends.get(key(x2, y2)).length === 1) [x1, y1, x2, y2] = [x2, y2, x1, y1];
    const line = [[x1, y1], [x2, y2]];
    walk(x2, y2, line);
    const back = [];
    walk(x1, y1, back);
    lines.push([...back.reverse(), ...line]);
  }
  return lines;
}

// Each cell's bounding box in canvas coordinates (y flipped), [x0, y0, x1, y1] per world; empty cells get NaN.
export function cellBounds(cells) {
  const b = new Float64Array(cells.length * 4).fill(NaN);
  cells.forEach(({ px, py }, i) => {
    if (!px.length) return;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let k = 0; k < px.length; k++) { x0 = Math.min(x0, px[k]); x1 = Math.max(x1, px[k]); y0 = Math.min(y0, -py[k]); y1 = Math.max(y1, -py[k]); }
    b.set([x0, y0, x1, y1], i * 4);
  });
  return b;
}
// Split worlds into batches of at most size, each from one part of the map (tiles of tile ly,
// in rows), so each batch can be filled as one small path and skipped when it is off screen.
export function batchCells(idx, SX, SY, size = 64, tile = 120) {
  const t = (i) => [Math.floor(SY[i] / tile), Math.floor(SX[i] / tile)];
  const sorted = [...idx].sort((a, b) => { const [ra, ca] = t(a), [rb, cb] = t(b); return ra - rb || ca - cb || a - b; });
  const out = [];
  for (let n = 0; n < sorted.length; n += size) out.push(sorted.slice(n, n + size));
  return out;
}
// The box around a batch of cells, from cellBounds.
export function unionBounds(b, idx) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const i of idx) {
    if (Number.isNaN(b[i * 4])) continue;
    x0 = Math.min(x0, b[i * 4]); y0 = Math.min(y0, b[i * 4 + 1]); x1 = Math.max(x1, b[i * 4 + 2]); y1 = Math.max(y1, b[i * 4 + 3]);
  }
  return [x0, y0, x1, y1];
}
// Whether box a ([x0, y0, x1, y1]) meets box b.
export const boxesMeet = (a, b) => a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];

// Worlds held per faction (inside the Inner Sphere area, outside Clan space), for the order of battle.
// Its Clan rows use clanCounts instead.
export function heldCounts(own, SX, SY, clanSpace, radius) {
  const held = new Map();
  for (let i = 0; i < own.length; i++) {
    const c = own[i];
    if (HIDDEN.has(c) || clanSpace[i] || SX[i] * SX[i] + SY[i] * SY[i] > radius * radius) continue;
    held.set(c, (held.get(c) || 0) + 1);
  }
  return held;
}

// The first step (index into ownersByStep) at which each Clan holds a world it didn't have before the
// invasion. holding marks the worlds the Clans started with (from buildGeometry).
export function clanArrivals(ownersByStep, isClan, holding) {
  const first = new Map();
  ownersByStep.forEach((own, s) => own.forEach((c, i) => { if (!holding[i] && !first.has(c) && isClan(c)) first.set(c, s); }));
  return first;
}
// The Clans' worlds after step s: [clan, taken in the invasion and still held, all it holds
// (homeworlds and the Periphery ones too)], most taken first. A Clan is listed from its first
// conquest on, even once it has lost them all.
export function clanCounts(ownersByStep, s, arrivals, holding) {
  const rows = new Map();
  for (const [c, at] of arrivals) if (at <= s) rows.set(c, [c, 0, 0]);
  ownersByStep[s].forEach((c, i) => {
    const r = rows.get(c);
    if (r) { r[2]++; if (!holding[i]) r[1]++; }
  });
  return [...rows.values()].sort((a, b) => b[1] - a[1] || b[2] - a[2]);
}

// A box around worlds pts, at least about 260 by 180 light years so a single world keeps its surroundings.
export function boxAround(pts, SX, SY) {
  if (!pts.length) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const i of pts) { x0 = Math.min(x0, SX[i]); x1 = Math.max(x1, SX[i]); y0 = Math.min(y0, SY[i]); y1 = Math.max(y1, SY[i]); }
  const grow = (a, b, min) => { const d = Math.max(0, min - (b - a)) / 2; return [a - d, b + d]; };
  [x0, x1] = grow(x0 - 40, x1 + 40, 260);
  [y0, y1] = grow(y0 - 40, y1 + 40, 180);
  return [x0, y0, x1, y1];
}
// The view that fits box (x0, y0)-(x1, y1) into w by h pixels.
export function fitBox(x0, y0, x1, y1, w, h) {
  const k = Math.min(w / (x1 - x0), h / (y1 - y0));
  return { k, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
}

// ---------- Text and colour ----------
export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
// "3052-06-15" -> "15 June 3052"; "" for no date.
export function fmtDate(d) {
  if (!d) return "";
  const [y, m, day] = d.split("-").map(Number);
  if (!y || !m || !day || !MONTHS[m - 1]) return d;
  return `${day} ${MONTHS[m - 1]} ${y}`;
}
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
// For search: lower case, no accents, letters, digits and spaces only.
export const normS = (t) => t.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9 ]/g, "");
// Search: worlds whose short name starts with q come first, then any whose name contains it.
// entries: [index, normalised short name, normalised full name]; skip(i) leaves a world out;
// rank(i) orders within each group (lower first), then the name.
export function matchWorlds(q, entries, names, { skip = () => false, rank = () => 0, max = 8 } = {}) {
  q = normS(q).trim();
  if (!q) return [];
  const pre = [], sub = [];
  for (const [i, a, b] of entries) if (!skip(i)) (a.startsWith(q) ? pre : b.includes(q) ? sub : null)?.push(i);
  const order = (x, y) => rank(x) - rank(y) || names[x].localeCompare(names[y]);
  return [...pre.sort(order), ...sub.sort(order)].slice(0, max);
}
export const hexRgb = (h) => [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16));
// The solid colour hex gives when painted at alpha over bg, as "rgb(r,g,b)".
export const blendOver = (hex, alpha, bg) => {
  const a = hexRgb(hex), b = hexRgb(bg);
  return `rgb(${a.map((v, n) => Math.round(v * alpha + b[n] * (1 - alpha))).join(",")})`;
};

// ---------- Timeline, front and playback ----------
// The wave step si belongs to, or null.
export const waveOf = (waves, si) => waves.find((w) => si >= w.a && si <= w.b) || null;

// Worlds within `radius` ly of Terra (the Inner Sphere, not the Clan homeworlds) hit in steps a..b.
export function hitsIn(steps, a, b, SX, SY, radius = 700) {
  const pts = [];
  for (let k = Math.max(0, a); k <= b; k++) for (const e of steps[k].events || []) if (e.i !== undefined && SX[e.i] ** 2 + SY[e.i] ** 2 < radius ** 2) pts.push(e.i);
  return pts;
}

// The worlds that frame "the front" at step s: those hit so far in its wave (or in that chapter
// alone, between waves), topped up from earlier chapters until there are at least 4.
export function frontWorlds(steps, waves, s, SX, SY, radius = 700) {
  s = Math.max(0, Math.min(steps.length - 1, s));
  const w = waveOf(waves, s), from = w ? w.a : s;
  const pts = hitsIn(steps, from, s, SX, SY, radius);
  for (let k = from - 1; k >= 0 && pts.length < 4; k--) pts.push(...hitsIn(steps, k, k, SX, SY, radius));
  return pts;
}

// The steps a timelapse frames together with step s, so its camera holds still for a whole wave
// or a named band between waves: [a, b], never past `to` (the GIF's last chapter), or null for
// a chapter that is in neither (it gets its own front).
export function gifFrontRange(steps, waves, s, to) {
  const w = waveOf(waves, s);
  if (w) return [w.a, Math.min(w.b, to)];
  const band = steps[s]?.interlude;
  if (!band) return null;
  let a = s, b = s;
  while (a > 0 && steps[a - 1].interlude === band && !steps[a - 1].wave) a--;
  while (b < to && steps[b + 1].interlude === band && !steps[b + 1].wave) b++;
  return [a, b];
}

// « and »: the start of the next wave (or the reader's limit), or of the previous one (or the start, -1).
export function waveJump(waves, cur, limit, dir) {
  const marks = [-1, ...waves.map((w) => w.a)];
  return dir > 0 ? marks.find((m) => m > cur) ?? limit : [...marks].reverse().find((m) => m < cur) ?? -1;
}

// The Play button: a press starts playback, presses while playing go up to maxSpeed, and the
// press after that pauses. State is { playing, speed }.
export function playPress({ playing, speed }, maxSpeed = 3) {
  if (!playing) return { playing: true, speed: 1 };
  return speed < maxSpeed ? { playing: true, speed: speed + 1 } : { playing: false, speed: 1 };
}
// The button's text, tooltip and screen-reader label for that state.
export function playLabels({ playing, speed }, maxSpeed = 3) {
  if (!playing) return { text: "Play", title: "Play (space)", aria: "Play" };
  const more = speed < maxSpeed;
  return {
    text: `${speed}×`,
    title: more ? `Playing at ${speed}× · tap for ${speed + 1}× (space pauses)` : `Playing at ${speed}× · tap to pause`,
    aria: `Playing at ${speed} times speed. ${more ? "Play faster" : "Pause"}`,
  };
}

// A wave band's label for a band px wide: the full name ("Wave 7") if it fits, else the short
// one ("W7"), else just the number, else nothing. Bands between waves have no short name.
export function waveLabel(full, short, px) {
  if (px > full.length * 7.5 + 10) return full;
  if (short && px > 24) return short;
  if (short && px > 9) return short.replace(/^W/, "");
  return "";
}

// ---------- Name tags and the contact log ----------
// Characters' name tags: each sits above its diamond, or just below if that's taken, or stacks
// further up (with a stalk drawn down to the world) until it covers no other tag or diamond.
// spots: [{ x, y, w }] in screen pixels (w = the tag's width); returns each tag's box [x0, y0, x1, y1].
export const TAG = { h: 18, above: 31, below: 13, step: 21, diamond: 8 };
export function placeTags(spots) {
  const boxes = spots.map(({ x, y }) => [x - TAG.diamond, y - TAG.diamond, x + TAG.diamond, y + TAG.diamond]);
  const meets = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
  return spots.map(({ x, y, w }) => {
    const free = (top) => !boxes.some((b) => meets([x - w / 2, top, x + w / 2, top + TAG.h], b));
    let top = y - TAG.above;
    if (!free(top) && free(y + TAG.below)) top = y + TAG.below;
    else for (let n = 0; n < spots.length && !free(top); n++) top -= TAG.step;
    const box = [x - w / 2, top, x + w / 2, top + TAG.h];
    boxes.push(box);
    return box;
  });
}

// The contact log's heading: "Contact log · 3 this chapter", "· 41 in Wave 8", "· none so far".
export function feedHeading(scope, count, waveName) {
  const where = scope === "step" ? "this chapter" : scope === "wave" ? `in ${waveName}` : "so far";
  return `Contact log · ${count || "none"} ${where}`;
}

// The contact log's date order: days keep their order; on one day the Clan with most worlds
// comes first, then by Clan, its takes before the worlds won back from it, then by world name.
// clanOf(ev) gives the Clan an event belongs to; nameOf(ev) the world's name.
const TYPE_ORDER = { taken: 0, contested: 1, raided: 2, defended: 3, retaken: 4 };
export function sortByDay(evs, clanOf, nameOf) {
  const dayAt = new Map(), n = new Map(), key = (ev) => `${ev.date}|${clanOf(ev) ?? ""}`;
  evs.forEach((ev, k) => { if (!dayAt.has(ev.date)) dayAt.set(ev.date, k); n.set(key(ev), (n.get(key(ev)) || 0) + 1); });
  return [...evs].sort((a, b) => dayAt.get(a.date) - dayAt.get(b.date) || n.get(key(b)) - n.get(key(a))
    || String(clanOf(a) ?? "").localeCompare(String(clanOf(b) ?? "")) || (TYPE_ORDER[a.type] ?? 9) - (TYPE_ORDER[b.type] ?? 9)
    || nameOf(a).localeCompare(nameOf(b)));
}
// One Clan's line in the by-Clan view: "3 taken · 1 attacked · 1 raided · 2 lost · 1 repulsed" (zeros left out).
export function clanTally(evs) {
  const n = { taken: 0, retaken: 0, defended: 0, contested: 0, raided: 0 };
  for (const ev of evs) if (ev.type in n) n[ev.type]++;
  return [n.taken && `${n.taken} taken`, n.contested && `${n.contested} attacked`, n.raided && `${n.raided} raided`, n.retaken && `${n.retaken} lost`, n.defended && `${n.defended} repulsed`].filter(Boolean).join(" · ");
}

// Order of battle: Inner Sphere and Clan powers listed one by one, Periphery and the rest as totals.
// held: [[owner, count]]; groupOf(owner) gives "is", "clan", "periphery" or "other".
export function groupHeld(held, groupOf) {
  const g = { is: [], clan: [], periphery: 0, other: 0 };
  for (const [c, n] of held) {
    const k = groupOf(c);
    if (k === "is" || k === "clan") g[k].push([c, n]);
    else g[k] += n;
  }
  return g;
}

// ---------- Corridor ribbons ----------
// The points a ribbon passes through from world a to world b, bent outward around any other
// world closer than its half-width plus 2 ly, so other worlds' dots stay outside the ribbon.
// geo: { SX, SY, active, near } (near from makeNear); own: the corridor's own worlds, never avoided.
export function detour(a, b, own, width, { SX, SY, active, near }) {
  const clear = width / 2 + 2;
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

// ---------- Scale bar ----------
// The scale bar's length: the longest of these distances (ly) that fits in maxPx at pxPerLy screen
// pixels a light year. From 30 ly up they're whole jumps, so the label can say how many.
export const SCALE_STEPS = [1, 2, 5, 10, 20, 30, 60, 90, 150, 300, 600, 900, 1500, 3000];
export function scaleBar(pxPerLy, maxPx = 120) {
  let ly = SCALE_STEPS[0];
  for (const s of SCALE_STEPS) if (s * pxPerLy <= maxPx) ly = s;
  const jumps = ly % 30 === 0 ? ly / 30 : 0;
  return { ly, px: ly * pxPerLy, label: `${ly} ly${jumps ? ` · ${jumps} jump${jumps === 1 ? "" : "s"}` : ""}` };
}

// ---------- Faction highlight ----------
// Whether land held by c stays lit while the reader has picked `focus` in the order of battle:
// a faction's code, or a whole group ("periphery", "other") as legendGroup names them.
export const inFocus = (c, focus, groupOf) => !!focus && (c === focus || groupOf(c) === focus);

// ---------- Compare two chapters ----------
// Worlds whose holder differs between two owner arrays (ownersByStep entries), leaving out worlds
// hidden from the map at either end.
export function changedHands(fromOwn, toOwn) {
  const out = [];
  for (let i = 0; i < toOwn.length; i++) {
    const a = fromOwn[i], b = toOwn[i];
    if (a !== b && !HIDDEN.has(a) && !HIDDEN.has(b)) out.push(i);
  }
  return out;
}
// How many of those worlds each new holder gained: [[code, n]], most first, then by code.
export function gainsBy(idx, toOwn) {
  const n = new Map();
  for (const i of idx) n.set(toOwn[i], (n.get(toOwn[i]) || 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
}

// ---------- A character's journey ----------
// Their moves in order, each with how far it was from the stop before. measure(a, b) gives a move's
// {ly, jumps}; jumps is null when they can't be counted (yet), and then so is the total.
// Plus the totals and how many different worlds they've been to.
// path: moves with a world index i, as buildTrackers makes them.
export function journeyLegs(path, measure) {
  let ly = 0, jumps = 0;
  const legs = path.map((m, n) => {
    const p = path[n - 1];
    const d = p && p.i !== m.i ? measure(p.i, m.i) : { ly: 0, jumps: 0 };
    ly += d.ly;
    jumps = jumps === null || d.jumps === null ? null : jumps + d.jumps;
    return { ...m, ly: Math.round(d.ly), jumps: d.jumps };
  });
  return { legs, ly: Math.round(ly), jumps, worlds: new Set(path.map((m) => m.i)).size };
}

// Help's labels: a column of boxes, each as near as it can be to where it wants to sit.
// boxes: [{y: the top it wants, h: height}], top to bottom. Gives their tops, kept between min and
// max and at least gap apart, or null when they don't fit.
export function stackBoxes(boxes, min, max, gap) {
  const tops = [];
  let edge = min;
  for (const b of boxes) { tops.push(Math.max(b.y, edge)); edge = tops.at(-1) + b.h + gap; }
  edge = max;
  for (let n = boxes.length - 1; n >= 0; n--) { tops[n] = Math.min(tops[n], edge - boxes[n].h); edge = tops[n] - gap; }
  return tops.some((y) => y < min) ? null : tops;
}

// Search: tracked characters. entries: [id, normalised short name, normalised full name (words
// split on spaces)]. first: ids whose short name, or any word of the full name, starts with q;
// rest: ids whose names only contain it. Each keeps the entries' order.
export function matchCharacters(q, entries) {
  q = normS(q).replace(/\s+/g, " ").trim();
  const first = [], rest = [];
  if (!q) return { first, rest };
  for (const [id, a, b] of entries) {
    if (a.startsWith(q) || b.startsWith(q) || b.split(" ").some((w) => w.startsWith(q))) first.push(id);
    else if (a.includes(q) || b.includes(q)) rest.push(id);
  }
  return { first, rest };
}

// Timelapse GIFs: each frame stores only the pixels that changed since the last one; the rest are
// transparent, so the frame before shows through. prev and cur are RGBA arrays of the same size
// (prev null for the first frame). mask: 1 for each changed pixel; pixels: those pixels, packed.
export function frameDiff(prev, cur) {
  const n = cur.length >> 2, mask = new Uint8Array(n);
  let changed = 0;
  for (let p = 0, i = 0; p < n; p++, i += 4) {
    if (!prev || prev[i] !== cur[i] || prev[i + 1] !== cur[i + 1] || prev[i + 2] !== cur[i + 2] || prev[i + 3] !== cur[i + 3]) {
      mask[p] = 1;
      changed++;
    }
  }
  const pixels = new Uint8ClampedArray(changed * 4);
  for (let p = 0, i = 0, o = 0; p < n; p++, i += 4) {
    if (mask[p]) { pixels[o++] = cur[i]; pixels[o++] = cur[i + 1]; pixels[o++] = cur[i + 2]; pixels[o++] = cur[i + 3]; }
  }
  return { mask, changed, pixels };
}

// The frame's colour indices: the changed pixels' indices (in order) where the mask is 1,
// the transparent index everywhere else.
export function scatterIndex(index, mask, transparent) {
  const out = new Uint8Array(mask.length).fill(transparent);
  for (let p = 0, k = 0; p < mask.length; p++) if (mask[p]) out[p] = index[k++];
  return out;
}

// ---------- Jump routes ----------
// Ships jump from star to star, at most 30 light years at a time, so a route has to find a star to
// stop at for every jump. X, Y: the position of every star.
// net.from(i) lists the stars one jump from star i, found through a grid of jump-sized squares.
export function jumpNet(X, Y, range = 30) {
  const squares = new Map(), key = (a, b) => a * 100003 + b;
  const sq = (v) => Math.floor(v / range);
  for (let i = 0; i < X.length; i++) {
    const k = key(sq(X[i]), sq(Y[i]));
    if (!squares.has(k)) squares.set(k, []);
    squares.get(k).push(i);
  }
  const dist = (i, j) => Math.hypot(X[i] - X[j], Y[i] - Y[j]);
  const known = new Map(); // worked out once per star
  const from = (i) => {
    if (known.has(i)) return known.get(i);
    const out = [], a = sq(X[i]), b = sq(Y[i]);
    for (let da = -1; da <= 1; da++) for (let db = -1; db <= 1; db++) {
      for (const j of squares.get(key(a + da, b + db)) || []) if (j !== i && dist(i, j) <= range) out.push(j);
    }
    known.set(i, out);
    return out;
  };
  return { from, dist };
}
// The best route from a to b: the fewest jumps, then the fewest stops at costly(i) stars, then the
// fewest light years. closed(i) stars can't be passed through (but can be a or b).
// Works outwards one jump at a time, keeping each star's best way in from the jump before.
// {path, jumps, ly}, or null if no stars join the two.
const COSTLY = 1e5; // more than any route's light years
export function jumpPath(net, a, b, { closed = () => false, costly = () => false } = {}) {
  if (a === b) return { path: [a], jumps: 0, ly: 0 };
  const best = new Map([[a, { prev: -1, cost: 0, ly: 0 }]]);
  let ring = [a];
  while (ring.length && !best.has(b)) {
    const next = new Map();
    for (const i of ring) {
      const at = best.get(i);
      for (const j of net.from(i)) {
        if (best.has(j) || (j !== b && closed(j))) continue;
        const d = net.dist(i, j), cost = at.cost + d + (j !== b && costly(j) ? COSTLY : 0);
        if (!next.has(j) || cost < next.get(j).cost) next.set(j, { prev: i, cost, ly: at.ly + d });
      }
    }
    for (const [j, way] of next) best.set(j, way);
    ring = [...next.keys()];
  }
  if (!best.has(b)) return null;
  const path = [];
  for (let i = b; i >= 0; i = best.get(i).prev) path.push(i);
  path.reverse();
  return { path, jumps: path.length - 1, ly: best.get(b).ly };
}
// A trip through several stops: one leg between each pair, and the totals over the legs that work.
// direct: light years in straight lines from stop to stop. A leg with no way through has path null.
export function planRoute(net, stops, opts) {
  const legs = stops.slice(1).map((to, n) => {
    const from = stops[n];
    return { from, to, direct: net.dist(from, to), ...(jumpPath(net, from, to, opts) || { path: null, jumps: 0, ly: 0 }) };
  });
  const sum = (k) => legs.reduce((t, l) => t + l[k], 0);
  return { legs, jumps: sum("jumps"), ly: sum("ly"), direct: sum("direct"), broken: legs.some((l) => !l.path) };
}
