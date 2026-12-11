// Checks site/data/timeline.json for mistakes before publishing.
// Usage: node tools/check-data.mjs   (exit code 1 if there are errors)
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, "$1")), "..");
const read = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, "site/data", f), "utf8"));

const errors = [];
const warnings = [];
const err = (where, msg) => errors.push(`${where}: ${msg}`);
const warn = (where, msg) => warnings.push(`${where}: ${msg}`);

let systems, factions, keystones, tl;
try {
  systems = read("systems.json");
  factions = read("factions.json");
  keystones = read("keystones.json");
  tl = read("timeline.json");
} catch (e) {
  console.error(`Could not read the data files: ${e.message}`);
  process.exit(1);
}

const owner = new Map(systems.map((s) => [s.n, s.o]));
const worldNames = new Set(owner.keys());
const TYPES = new Set(["taken", "retaken", "defended", "contested", "raided"]);
const isDate = (d) => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) && !isNaN(Date.parse(d));

// Suggest a close name when a world isn't found (case, spacing, parentheses).
const norm = (s) => s.toLowerCase().replace(/\s*\(.*\)\s*$/, "").replace(/[^a-z0-9]/g, "");
const byNorm = new Map();
for (const n of worldNames) (byNorm.get(norm(n)) || byNorm.set(norm(n), []).get(norm(n))).push(n);
function checkWorld(where, w) {
  if (typeof w !== "string" || !w) return err(where, "missing world name"), false;
  if (worldNames.has(w)) return true;
  const near = byNorm.get(norm(w));
  err(where, `unknown world "${w}"${near ? ` (did you mean ${near.map((n) => `"${n}"`).join(" or ")}?)` : ""}`);
  return false;
}
function checkFaction(where, c, field) {
  if (!c) return err(where, `missing "${field}"`), false;
  if (!factions[c]) return err(where, `unknown faction "${c}" in "${field}"`), false;
  return true;
}
function checkLinks(where, links) {
  if (links == null) return;
  if (typeof links !== "object") return err(where, `"links" should be an object like {"ao3": "https://..."}`);
  for (const [k, v] of Object.entries(links))
    if (typeof v !== "string" || !/^https:\/\//.test(v)) err(where, `link "${k}" should be an https:// address`);
}

// Keystones
// An entry can be limited to some chapters with "from" and/or "until" (chapter numbers,
// both included); a world can then have several entries, but only one per chapter.
const keySpans = new Map();
for (const k of keystones.worlds || []) {
  const where = `keystones.json ${k.world}`;
  checkWorld(where, k.world);
  for (const f of ["from", "until"]) if (k[f] != null && !Number.isInteger(k[f])) err(where, `"${f}" should be a chapter number`);
  const a = k.from ?? -Infinity, b = k.until ?? Infinity;
  if (a > b) err(where, `"from" (${k.from}) is after "until" (${k.until})`);
  for (const [a2, b2] of keySpans.get(k.world) || []) if (a <= b2 && a2 <= b) err(where, "has two entries for the same chapter");
  (keySpans.get(k.world) || keySpans.set(k.world, []).get(k.world)).push([a, b]);
}

// Top level
if (!Array.isArray(tl.steps) || !tl.steps.length) err("timeline.json", "no chapters in \"steps\"");
if (!tl.start || !isDate(tl.start.date)) err("start", "needs a date like 3050-02-28");
checkLinks("timeline.json", tl.links);
if (tl.corridors != null && !Array.isArray(tl.corridors)) err("timeline.json", '"corridors" should be a list');
(tl.corridors || []).forEach((c, n) => {
  const where = `corridor ${n + 1}`;
  checkFaction(where, c.by, "by");
  if (!Array.isArray(c.worlds) || c.worlds.length < 2) return err(where, '"worlds" should list at least two worlds, in order');
  c.worlds.forEach((w) => checkWorld(where, w));
});

let lastDate = tl.start?.date || "0000-00-00";
let lastChapter = 0;
const contested = new Map(); // world -> attacker
const waveSeen = new Map(); // wave name -> last step index
let prevWave = null;

// Tracked characters: "trackers" list (or the older single "tracker").
const trackerIds = new Set();
const trackerList = tl.trackers || (tl.tracker ? [{ id: "main", ...tl.tracker }] : []);
if (tl.trackers && !Array.isArray(tl.trackers)) err("timeline.json", `"trackers" should be a list`);
trackerList.forEach((t, n) => {
  const where = `tracker ${n + 1}${t.name ? ` (${t.name})` : ""}`;
  if (!t.name) err(where, `needs a "name"`);
  const id = t.id || `t${n}`;
  if (trackerIds.has(id)) err(where, `id "${id}" is used twice`);
  trackerIds.add(id);
  if (t.color && !/^#[0-9a-f]{6}$/i.test(t.color)) err(where, `colour "${t.color}" should look like #3d9bff`);
});
const checkWho = (where, id, field) => {
  if (id == null || id === true) return;
  if (!trackerIds.has(id)) err(where, `"${field}": "${id}" isn't one of the trackers (${[...trackerIds].join(", ") || "none"})`);
};

function checkMoves(where, moves) {
  if (moves == null) return;
  if (!Array.isArray(moves)) return err(where, `"moves" should be a list`);
  moves.forEach((m, j) => {
    checkWorld(`${where} move ${j + 1}`, m.world);
    checkWho(`${where} move ${j + 1}`, m.who, "who");
    if (m.date && !isDate(m.date)) err(`${where} move ${j + 1}`, `bad date "${m.date}"`);
  });
}
function checkPlot(where, plot) {
  if (plot == null) return;
  if (!Array.isArray(plot)) return err(where, `"plot" should be a list`);
  plot.forEach((p, j) => {
    if (typeof p === "string") return;
    if (!p || typeof p.text !== "string") return err(`${where} plot ${j + 1}`, `needs "text"`);
    if (p.world) checkWorld(`${where} plot ${j + 1}`, p.world);
    checkWho(`${where} plot ${j + 1}`, p.tracker, "tracker");
  });
}

checkMoves("start", tl.start?.moves);
checkPlot("start", tl.start?.plot);

(tl.steps || []).forEach((st, i) => {
  const where = `Chapter ${st.chapter ?? `#${i + 1}`}`;
  if (!Number.isInteger(st.chapter)) err(where, `"chapter" should be a whole number`);
  else if (st.chapter <= lastChapter) err(where, `chapter number should be larger than the one before (${lastChapter})`);
  else if (lastChapter && st.chapter !== lastChapter + 1) warn(where, `skips from chapter ${lastChapter}`);
  if (Number.isInteger(st.chapter)) lastChapter = st.chapter;

  if (!isDate(st.date)) err(where, `bad or missing date "${st.date}" (use 3050-04-12)`);
  else {
    if (st.date < lastDate) err(where, `date ${st.date} is before the chapter before (${lastDate})`);
    lastDate = st.date;
  }

  // Waves must be one unbroken run of chapters.
  if (st.wave) {
    if (waveSeen.has(st.wave) && prevWave !== st.wave) err(where, `"${st.wave}" starts again after other chapters; a wave should be one run of chapters`);
    waveSeen.set(st.wave, i);
  }
  if (st.wave && st.interlude) warn(where, `has both "wave" and "interlude"; the wave is shown`);
  prevWave = st.wave || null;

  checkPlot(where, st.plot);
  checkMoves(where, st.moves);
  checkLinks(where, st.links);

  if (!Array.isArray(st.events)) return err(where, `"events" should be a list (it can be empty)`);
  let evDate = "0000-00-00";
  st.events.forEach((e, j) => {
    const w = `${where} event ${j + 1}${e.world ? ` (${e.world})` : ""}`;
    if (!TYPES.has(e.type)) return err(w, `type "${e.type}" should be one of ${[...TYPES].join(", ")}`);
    if (!isDate(e.date)) err(w, `bad date "${e.date}"`);
    else {
      if (e.date < evDate) warn(w, `events are not in date order inside the chapter`);
      if (e.date > st.date) warn(w, `event date ${e.date} is after the chapter date ${st.date}`);
      evDate = e.date;
    }
    if (!checkWorld(w, e.world)) return;
    const okBy = checkFaction(w, e.by, "by");
    const okFrom = checkFaction(w, e.from, "from");
    if (!okBy || !okFrom) return;
    const cur = owner.get(e.world);
    if (e.type === "taken" || e.type === "retaken") {
      if (cur !== e.from) err(w, `"from" is ${e.from} but the world belongs to ${cur} at this point`);
      if (e.by === cur) err(w, `${e.by} already holds it`);
      const clan = (factions[e.by].tags || []).includes("CLAN");
      const fromClan = (factions[e.from].tags || []).includes("CLAN");
      // An Inner Sphere power taking a world from another one is "taken"; from a Clan it is "retaken".
      if (e.type === "taken" && !clan && fromClan) warn(w, `"taken" by ${e.by} from a Clan (use "retaken"?)`);
      if (e.type === "retaken" && clan) warn(w, `"retaken" by ${e.by}, which is a Clan (use "taken"?)`);
      owner.set(e.world, e.by);
      contested.delete(e.world);
    } else if (e.type === "defended") {
      if (cur !== e.from) err(w, `"from" (the defender) is ${e.from} but the world belongs to ${cur}`);
      contested.delete(e.world);
    } else if (e.type === "raided") {
      if (cur !== e.from) err(w, `"from" (the defender) is ${e.from} but the world belongs to ${cur}`);
      if (e.by === cur) err(w, `${e.by} can't raid its own world`);
      if (contested.has(e.world)) err(w, `${e.world} is already contested, and a raid would end that fight`);
    } else if (e.type === "contested") {
      if (cur !== e.from) err(w, `"from" (the defender) is ${e.from} but the world belongs to ${cur}`);
      if (e.by === cur) err(w, `${e.by} can't contest its own world`);
      contested.set(e.world, e.by);
    }
  });

  // Quiet hand-overs (treaties, new states, a hidden base settled): they change who holds a
  // world without being a fight, so the contact log leaves them out.
  if (st.transfers != null && !Array.isArray(st.transfers)) return err(where, `"transfers" should be a list`);
  (st.transfers || []).forEach((t, j) => {
    const w = `${where} transfer ${j + 1}${t.world ? ` (${t.world})` : ""}`;
    if (!checkWorld(w, t.world) || !checkFaction(w, t.to, "to")) return;
    if (owner.get(t.world) === t.to) err(w, `${t.to} already holds it`);
    owner.set(t.world, t.to);
    contested.delete(t.world);
  });
});

for (const [w, by] of contested) warn(`end`, `${w} is still contested by ${by} at the last chapter`);

for (const w of warnings) console.log(`warning  ${w}`);
for (const e of errors) console.log(`ERROR    ${e}`);
console.log(`\n${tl.steps?.length || 0} chapters checked: ${errors.length} error${errors.length === 1 ? "" : "s"}, ${warnings.length} warning${warnings.length === 1 ? "" : "s"}.`);
process.exit(errors.length ? 1 : 0);
