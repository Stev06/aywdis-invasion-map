// Makes a SAMPLE timeline for the demo from canon (MegaMek) invasion history.
// The real site will use events and plot points read from the story instead.
// Usage: node tools/make-sample.mjs  ->  site/data/timeline.json
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, "$1")), "..");
const canon = JSON.parse(fs.readFileSync(path.join(ROOT, "site/data/canon-events.json"), "utf8"));
const keystones = JSON.parse(fs.readFileSync(path.join(ROOT, "site/data/keystones.json"), "utf8"));
const isClan = (c) => (canon.factions[c]?.tags || []).includes("CLAN");
const NAMES = { CDS: "Clan Diamond Shark", CS: "ComStar", IND: "independent" };
const fname = (c) => NAMES[c] || canon.factions[c]?.name || c;
const disp = (n) => n.replace(/\s*\(.*\)\s*$/, "");
const TRACKER = "KaTanya";
// Tracked characters. Moves name their character with "who"; KaTanya is the default.
const TRACKERS = [
  { id: "katanya", name: "KaTanya", color: "#e3262b" },
  { id: "victor", name: "Victor Steiner-Davion", short: "Victor", color: "#3d9bff" },
  { id: "natasha", name: "Natasha Kerensky", short: "Natasha", color: "#ff8c1a" },
];
const short = (id) => { const t = TRACKERS.find((x) => x.id === id); return t.short || t.name; };

// Made-up chapter layout: each wave spans a few chapters, with interlude chapters
// between waves and a long truce after Wave 5. Events fall in (from, to].
const segments = [
  { wave: "Wave 1", n: 4, from: "3050-02-28", to: "3050-03-31" },
  { wave: null, n: 1 },
  { wave: "Wave 2", n: 5, to: "3050-05-31" },
  { wave: null, n: 1 },
  { wave: "Wave 3", n: 5, to: "3050-07-31" },
  { wave: null, n: 1 },
  { wave: "Wave 4", n: 5, to: "3050-09-30" },
  { wave: null, n: 1 },
  { wave: "Wave 5", n: 4, to: "3050-10-31" },
  { wave: null, n: 5, to: "3051-10-31", truce: true },
  { wave: "Wave 6", n: 5, to: "3051-11-30" },
  { wave: null, n: 1 },
  { wave: "Wave 7", n: 4, to: "3051-12-31" },
  { wave: null, n: 1 },
  { wave: "Wave 8", n: 5, to: "3052-01-31" },
  { wave: null, n: 1 },
  { wave: "Wave 9", n: 5, to: "3052-03-31" },
  { wave: null, n: 1 },
  { wave: "Wave 10", n: 5, to: "3052-06-01" },
];

// A few canon battles where the attacker failed, so the demo shows "defended".
const defended = [
  { date: "3051-11-20", world: "Wolcott", by: "CSJ", holder: "DC" },
  { date: "3052-01-12", world: "Luthien", by: "CSJ", holder: "DC" },
  { date: "3052-01-12", world: "Luthien", by: "CNC", holder: "DC" },
  { date: "3052-05-01", world: "Tukayyid", by: "CW", holder: "FRR" },
  { date: "3052-05-01", world: "Tukayyid", by: "CJF", holder: "FRR" },
  { date: "3052-05-01", world: "Tukayyid", by: "CGB", holder: "FRR" },
];

// Placeholder route for the protagonist marker. Real moves come from the chapters.
const moves = [
  { date: "3050-05-02", world: "Coventry" },
  { date: "3050-06-20", world: "Twycross" },
  { date: "3050-10-11", world: "Outreach" },
  { date: "3051-11-04", world: "Radstadt" },
  { date: "3052-01-03", world: "New Samarkand" },
  { date: "3052-01-10", world: "Luthien" },
  { date: "3052-04-28", world: "Tukayyid" },
];

const addDays = (d, days) => new Date(Date.parse(d) + days * 864e5).toISOString().slice(0, 10);
const allEvents = canon.events
  .filter((e) => isClan(e.to) || isClan(e.from))
  .map((e) => ({ date: e.date, world: e.world, type: isClan(e.to) ? "taken" : "retaken", by: e.to, from: e.from }));
for (const d of defended) allEvents.push({ date: d.date, world: d.world, type: "defended", by: d.by, from: d.holder });
// Fighting that lasts a while: the world shows as contested until it falls or holds.
const contested = [
  { date: "3052-01-02", world: "Luthien", by: "CSJ", holder: "DC" },
  { date: "3052-04-12", world: "Tukayyid", by: "CW", holder: "FRR" },
];
for (const name of ["Twycross", "Radstadt", "Rasalhague"]) {
  const e = allEvents.find((x) => x.world === name && x.type === "taken");
  if (e) contested.push({ date: addDays(e.date, -14), world: name, by: e.by, holder: e.from });
}
for (const d of contested) allEvents.push({ date: d.date, world: d.world, type: "contested", by: d.by, from: d.holder });
allEvents.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.world.localeCompare(b.world)));

// Split a list of dated events into n chapters of about equal size, never
// splitting one date across two chapters.
function split(events, n) {
  const out = Array.from({ length: n }, () => []);
  let c = 0;
  events.forEach((e, k) => {
    const want = Math.min(n - 1, Math.floor((k * n) / events.length));
    if (want > c && e.date !== events[k - 1]?.date) c = want;
    out[c].push(e);
  });
  return out;
}

// Important worlds are named first in the made-up plot points.
const rank = new Map(keystones.worlds.map((w) => [w.world, w.capital === "major" ? 0 : w.capital ? 1 : { rare: 2, critical: 3, useful: 4 }[w.tier] ?? 5]));
const byImportance = (list) => [...list].sort((a, b) => (rank.get(a.world) ?? 9) - (rank.get(b.world) ?? 9));
function listWorlds(list) {
  const names = [...new Set(byImportance(list).map((e) => disp(e.world)))];
  if (names.length <= 3) return names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0];
  return `${names.slice(0, 2).join(", ")} and ${names.length - 2} other worlds`;
}

const steps = [];
let prevTo = segments[0].from;
let chapter = 0;
for (const seg of segments) {
  const to = seg.to || prevTo;
  const segEvents = allEvents.filter((e) => e.date > prevTo && e.date <= to);
  const chunks = split(segEvents, seg.n);
  chunks.forEach((events, j) => {
    chapter++;
    const evenDate = seg.to ? addDays(prevTo, Math.round(((Date.parse(to) - Date.parse(prevTo)) / 864e5) * ((j + 1) / seg.n))) : to;
    const date = events.length ? events.at(-1).date : evenDate;
    const plot = [];
    if (seg.wave && j === 0) plot.push(`${seg.wave} begins.`);
    if (seg.truce && j === 0) plot.push("The Clans halt their advance. A long pause settles over the front.");
    const clans = new Map();
    for (const e of events.filter((e) => e.type === "taken")) (clans.get(e.by) || clans.set(e.by, []).get(e.by)).push(e);
    for (const [c, list] of [...clans].sort((a, b) => b[1].length - a[1].length))
      plot.push(list.length === 1
        ? { text: `${fname(c)} takes ${disp(list[0].world)} from ${fname(list[0].from)}.`, world: list[0].world }
        : `${fname(c)} takes ${listWorlds(list)}.`);
    for (const e of events.filter((e) => e.type === "contested"))
      plot.push({ text: `${fname(e.by)} lands on ${disp(e.world)}. ${fname(e.from)} fights on.`, world: e.world });
    for (const e of events.filter((e) => e.type === "retaken"))
      plot.push({ text: `${fname(e.by)} retakes ${disp(e.world)} from ${fname(e.from)}.`, world: e.world });
    const held = new Map();
    for (const e of events.filter((e) => e.type === "defended")) (held.get(e.world) || held.set(e.world, []).get(e.world)).push(e);
    for (const [w, list] of held)
      plot.push({ text: `${fname(list[0].from)} holds ${disp(w)} against ${listNames(list.map((e) => fname(e.by)))}.`, world: w });
    if (!seg.wave && !events.length && !seg.truce) plot.push("A pause between waves. No worlds change hands.");
    steps.push({ chapter, wave: seg.wave, ...(seg.truce ? { interlude: "Truce" } : {}), date, plot, events });
  });
  prevTo = to;
}
// Keep dates in order: a chapter with no events sits between its neighbours.
steps.forEach((st, k) => {
  if (st.events.length) return;
  const lo = steps[k - 1]?.date || st.date;
  const hi = steps.slice(k + 1).find((x) => x.events.length)?.events[0].date || st.date;
  st.date = st.date < lo ? lo : st.date > hi ? hi : st.date;
});
function listNames(a) { return a.length > 1 ? `${a.slice(0, -1).join(", ")} and ${a.at(-1)}` : a[0]; }

// Each move goes in the first chapter dated on or after it.
// Made-up routes for two more characters, so the demo shows several trackers.
// Some stops share a world and date with KaTanya's to show stacked name tags.
moves.forEach((m) => (m.who = "katanya"));
moves.push(
  { who: "victor", date: "3050-06-20", world: "Twycross" },
  { who: "victor", date: "3051-11-10", world: "Kessel" },
  { who: "victor", date: "3052-01-20", world: "Alyina" },
  { who: "victor", date: "3052-03-10", world: "Morges" },
  { who: "natasha", date: "3050-10-11", world: "Outreach" },
  { who: "natasha", date: "3052-01-10", world: "Luthien" },
  { who: "natasha", date: "3052-05-10", world: "Wotan" },
);
moves.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
for (const m of moves) {
  const st = steps.find((s) => s.date >= m.date) || steps.at(-1);
  (st.moves ||= []).push({ ...(m.who !== "katanya" ? { who: m.who } : {}), date: m.date, world: m.world, note: "Sample location" });
  st.plot.push({ text: `${short(m.who)} arrives on ${disp(m.world)}.`, world: m.world, tracker: m.who });
}

const out = {
  sample: true,
  note: `Sample data: canon BattleTech invasion history from MegaMek, spread over made-up chapters and waves, with plot points written from those events and made-up routes for the tracked characters. Not the story's events.`,
  trackers: TRACKERS,
  // Where to read the story. A chapter can carry its own "links" to point at that chapter.
  links: {
    ao3: "https://archiveofourown.org/works/62278963",
    sb: "https://forums.spacebattles.com/threads/a-young-womans-defense-of-the-inner-sphere.1210145/",
  },
  start: {
    label: "Before the invasion",
    date: canon.start,
    moves: [
      { date: "3050-02-20", world: "Tharkad", note: "Sample location" },
      { who: "victor", date: "3050-02-20", world: "New Avalon", note: "Sample location" },
    ],
    plot: ["The Clans are massing beyond the Periphery. The Inner Sphere does not yet know they are coming."],
  },
  steps,
};

const target = path.join(ROOT, "site/data/timeline.json");
if (fs.existsSync(target) && JSON.parse(fs.readFileSync(target, "utf8")).sample === false && !process.argv.includes("--force")) {
  console.error("timeline.json holds the real story data; not overwriting it (add --force to replace it with the sample).");
  process.exit(1);
}
fs.writeFileSync(target, JSON.stringify(out, null, 1));
for (const s of out.steps) {
  const c = {};
  s.events.forEach((e) => (c[e.type] = (c[e.type] || 0) + 1));
  console.log(`Ch ${String(s.chapter).padStart(2)}`, (s.wave || "-").padEnd(8), s.date, JSON.stringify(c), s.moves ? "move" : "");
}
