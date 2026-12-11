// Builds the site's map data from MegaMek's mm-data (CC BY-NC-SA 4.0).
// Usage: node tools/build-data.mjs
// Reads  vendor/mm-data/data/universe/{planetary_systems/{canon_systems,connector_systems},factions}
// Writes site/data/systems.json, stars.json, factions.json, canon-events.json
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, "$1")), "..");
const SRC = path.join(ROOT, "vendor/mm-data/data/universe");
const OUT = path.join(ROOT, "site/data");
fs.mkdirSync(OUT, { recursive: true });

// The day before Operation Revival's first wave lands; the map starts here.
const START_DATE = "3050-02-28";
// Canon ownership changes in this window are kept for the demo timeline.
const CANON_END = "3052-06-01";
// Start owners where MegaMek's data is wrong. A SUCS snapshot dated 3049-12-31 marks
// Star's End independent, overriding the canon Wolf conquest of 3049-09-24.
const OWNER_FIXES = { "Star's End (Novo Cressidas)": "CW" };

const unquote = (s) => s.trim().replace(/^['"]|['"]$/g, "");

// Minimal line scanner for the subset of YAML these files use. It collects
// per-planet faction events: [{date, codes:[...]}].
function parseSystem(text) {
  const lines = text.split(/\r?\n/);
  const sys = { id: null, x: null, y: null, primary: null, planets: [] };
  let planet = null;
  let inPrimarySlot = false;
  let event = null; // current planet event {date, codes}
  let inFaction = false;
  let factionIndent = 0;
  let inPlanetName = false;

  for (const raw of lines) {
    if (!raw.trim() || raw.trimStart().startsWith("#")) continue;
    const indent = raw.length - raw.trimStart().length;
    const line = raw.trim();

    if (indent === 0) {
      inPrimarySlot = false;
      planet = indent === 0 && line === "planet:" ? "pending" : null;
      if (line.startsWith("id:")) sys.id = unquote(line.slice(3));
      else if (line.startsWith("xcood:")) sys.x = parseFloat(line.slice(6));
      else if (line.startsWith("ycood:")) sys.y = parseFloat(line.slice(6));
      else if (line.startsWith("primarySlot:")) {
        const v = line.slice(12).trim();
        if (v) sys.primary = parseInt(v, 10);
        else inPrimarySlot = true;
      }
      continue;
    }
    if (inPrimarySlot && indent === 2 && line.startsWith("value:")) {
      sys.primary = parseInt(line.slice(6), 10);
      continue;
    }
    if (planet === null) continue;

    // New planet entry
    if (indent === 2 && line.startsWith("- ")) {
      planet = { name: null, sysPos: null, events: [] };
      sys.planets.push(planet);
      event = null;
      inFaction = false;
      const rest = line.slice(2);
      if (rest.startsWith("name:")) {
        const v = rest.slice(5).trim();
        if (v) planet.name = unquote(v);
        else inPlanetName = true;
      }
      continue;
    }
    if (planet === "pending") continue;

    if (inPlanetName && indent === 6 && line.startsWith("value:")) {
      planet.name = unquote(line.slice(6));
      inPlanetName = false;
      continue;
    }
    if (indent <= 4) inPlanetName = false;
    if (indent === 4 && line.startsWith("sysPos:")) {
      planet.sysPos = parseInt(line.slice(7), 10);
      continue;
    }
    // Planet event list entries: "      - date: 'YYYY-MM-DD'"
    if (indent === 6 && line.startsWith("- date:")) {
      event = { date: unquote(line.slice(7)), codes: null };
      planet.events.push(event);
      inFaction = false;
      continue;
    }
    if (!event) continue;
    if (indent === 8) {
      inFaction = line.startsWith("faction:");
      factionIndent = indent;
      if (inFaction) {
        const v = line.slice(8).trim();
        if (v) event.codes = [unquote(v)];
      }
      continue;
    }
    if (inFaction && indent > factionIndent) {
      if (line.startsWith("source:")) event.source = unquote(line.slice(7));
      else if (line.startsWith("value:")) {
        const v = line.slice(6).trim();
        if (v && v !== "[]") event.codes = [unquote(v)];
        else event.codes = event.codes || [];
      } else if (line.startsWith("- ") && event.codes) {
        event.codes.push(unquote(line.slice(2)));
      }
    }
  }
  return sys;
}

function ownerOn(history, date) {
  let owner = null;
  for (const h of history) {
    if (h.date <= date) owner = h.codes;
    else break;
  }
  return owner;
}

const dir = path.join(SRC, "planetary_systems/canon_systems");
const systems = [];
const canonEvents = [];
for (const f of fs.readdirSync(dir)) {
  if (!f.endsWith(".yml")) continue;
  const sys = parseSystem(fs.readFileSync(path.join(dir, f), "utf8"));
  if (sys.id == null || sys.x == null || sys.y == null) continue;
  const withFaction = sys.planets.filter((p) => p.events.some((e) => e.codes));
  const primary =
    withFaction.find((p) => p.sysPos === sys.primary) || withFaction[0];
  const history = primary
    ? primary.events.filter((e) => e.codes).sort((a, b) => (a.date < b.date ? -1 : 1))
    : [];
  const start = ownerOn(history, START_DATE);
  const startCode = OWNER_FIXES[sys.id] || (start && start.length ? start[0] : "UND");
  systems.push({ n: sys.id, x: +sys.x.toFixed(2), y: +sys.y.toFixed(2), o: startCode });

  // MegaMek mixes dated canon events with quarterly SUCS snapshots that can
  // disagree; inside the demo window trust canon entries when a system has any.
  let windowEvents = history.filter((h) => h.date > START_DATE && h.date <= CANON_END);
  if (windowEvents.some((h) => h.source === "canon"))
    windowEvents = windowEvents.filter((h) => h.source !== "SUCS");
  let prev = startCode;
  for (const h of windowEvents) {
    if (h.codes.length !== 1) continue; // contested: wait for the outcome
    const code = h.codes[0];
    if (code !== prev) {
      canonEvents.push({ date: h.date, world: sys.id, from: prev, to: code });
      prev = code;
    }
  }
}

systems.sort((a, b) => a.n.localeCompare(b.n));
canonEvents.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.world.localeCompare(b.world)));

// Faction names and MegaMek colours, for any code the map uses.
const used = new Set(systems.map((s) => s.o));
canonEvents.forEach((e) => { used.add(e.from); used.add(e.to); });
// Clans the story brings into the Inner Sphere that hold no world in MegaMek's 3050 data.
["CSR", "CIH", "CFM", "CCC"].forEach((c) => used.add(c));
const factions = {};
for (const code of used) {
  const file = path.join(SRC, "factions", `${code}.yml`);
  if (!fs.existsSync(file)) { factions[code] = { name: code }; continue; }
  const t = fs.readFileSync(file, "utf8");
  const name = (t.match(/^name:\s*(.+)$/m) || [])[1];
  const r = (t.match(/^\s+red:\s*(\d+)/m) || [])[1];
  const g = (t.match(/^\s+green:\s*(\d+)/m) || [])[1];
  const b = (t.match(/^\s+blue:\s*(\d+)/m) || [])[1];
  const tagBlock = (t.match(/^tags:\s*\n((?:\s+-\s*.+\n?)+)/m) || [])[1] || "";
  const tags = [...tagBlock.matchAll(/-\s*(\S+)/g)].map((m) => m[1]);
  factions[code] = { name: name ? unquote(name) : code, tags };
  if (r) factions[code].mm = `rgb(${r},${g},${b})`;
}

// Keep the Inner Sphere, the near Periphery states, independents near them, and
// every Clan-held world: the pockets beyond the Rasalhague border, the stations
// on the way out, and the Clan homeworlds. The Deep Periphery is dropped.
const IS_POWERS = new Set(["FC", "DC", "FWL", "CC", "FRR", "SIC", "CS"]);
const NEAR_PERIPHERY = new Set(["MOC", "TC", "OA", "MH", "RIM", "CIR", "TD", "IP", "LL", "ARC"]);
const inEvents = new Set(canonEvents.map((e) => e.world));
const dist = (s) => Math.hypot(s.x, s.y);
const keep = (s) => {
  if (inEvents.has(s.n) || IS_POWERS.has(s.o) || NEAR_PERIPHERY.has(s.o)) return true;
  if ((factions[s.o]?.tags || []).includes("CLAN")) return true;
  if (s.o === "IND") return dist(s) < 650;
  return false;
};
const mapSystems = systems.filter(keep);
// Worlds the story adds that MegaMek doesn't have. They start "UND" (hidden) and the
// timeline hands them over when the story brings them in. The position is a guess.
const STORY_SYSTEMS = [
  // Clan Diamond Shark's hidden base (ch40, settled ch51). The story gives no position; people
  // move there from Erewhon, so it sits just beyond Erewhon, inside the Sharks' area on the
  // post-REVIVAL map (which doesn't show it).
  { n: "Zertarum", x: -199, y: 450, o: "UND" },
];
for (const s of STORY_SYSTEMS) if (!mapSystems.some((m) => m.n === s.n)) mapSystems.push(s);
mapSystems.sort((a, b) => a.n.localeCompare(b.n));
// Every other star a ship can jump to, for the Route planner: canon systems the map leaves out
// (empty, abandoned or too far off) and MegaMek's connector systems, the uninhabited stars it
// adds so jump routes join up across deep space. [name, x, y] each.
const onMap = new Set(mapSystems.map((s) => s.n));
const stars = systems.filter((s) => !onMap.has(s.n));
const connectors = path.join(SRC, "planetary_systems/connector_systems");
for (const f of fs.readdirSync(connectors)) {
  if (!f.endsWith(".yml")) continue;
  const sys = parseSystem(fs.readFileSync(path.join(connectors, f), "utf8"));
  if (sys.id == null || sys.x == null || sys.y == null) continue;
  stars.push({ n: sys.id, x: +sys.x.toFixed(2), y: +sys.y.toFixed(2) });
}
stars.sort((a, b) => a.n.localeCompare(b.n));
fs.writeFileSync(path.join(OUT, "stars.json"), JSON.stringify(stars.map((s) => [s.n, s.x, s.y])));
// States the story creates.
factions.CCS = { name: "Capellan Confederation (Sun-Tzu)", tags: ["MAJOR", "IS", "STORY"], mm: "rgb(111,143,31)" };
fs.writeFileSync(path.join(OUT, "systems.json"), JSON.stringify(mapSystems));
fs.writeFileSync(path.join(OUT, "factions.json"), JSON.stringify(factions));
fs.writeFileSync(path.join(OUT, "canon-events.json"), JSON.stringify({ start: START_DATE, factions, events: canonEvents }, null, 1));

const counts = {};
systems.forEach((s) => (counts[s.o] = (counts[s.o] || 0) + 1));
console.log(`${systems.length} systems (${mapSystems.length} on the map), ${canonEvents.length} canon changes ${START_DATE}..${CANON_END}`);
console.log(Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 25).map(([k, v]) => `${k}:${v}`).join(" "));
