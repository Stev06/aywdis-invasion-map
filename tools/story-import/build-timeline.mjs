// One-off import of the story into site/data/timeline.json.
//   node tools/story-import/build-timeline.mjs --force
// Sources:
//   - wave-map-readings.json: each world's owner read off the thread's Wave 1-15 maps (references/1.png ... 15.png),
//     as [faction, % of the sampled ring in that colour, dark pixels inside the world dot (retaken X / defended shield)].
//   - scenes.json: every scene's place/date header, whether Katherine narrates it ("pov"), and who is named in it.
//   - references/A_Young_Womans_Defense.html: the AO3 download, used to find the chapter that mentions a world.
//   - The lists below (plot points, character moves, extra events), written from reading the chapters.
// Running it again overwrites timeline.json, so once the timeline is edited by hand, edit timeline.json instead.
// It has been edited by hand since (new characters, corrections, everything after Wave 15), so the script
// refuses to replace an existing timeline.json unless run with --force.
import fs from "node:fs";
import path from "node:path";

const HERE = path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, "$1"));
const ROOT = path.resolve(HERE, "../..");
if (fs.existsSync(path.join(ROOT, "site/data/timeline.json")) && !process.argv.includes("--force")) {
  console.error("site/data/timeline.json has been edited by hand since this import; not overwriting it.\nEdit timeline.json instead, or add --force to throw those edits away and import again.");
  process.exit(1);
}
const readJSON = (p) => JSON.parse(fs.readFileSync(p, "utf8"));
const systems = readJSON(path.join(ROOT, "site/data/systems.json"));
const factions = readJSON(path.join(ROOT, "site/data/factions.json"));
const scenes = readJSON(path.join(HERE, "scenes.json"));
const readings = readJSON(path.join(HERE, "wave-map-readings.json"));

// ---------- Chapter text (for finding where a world is mentioned) ----------
const html = fs.readFileSync(path.join(ROOT, "references/A_Young_Womans_Defense.html"), "utf8");
const chapterText = html.split('<h2 class="heading">').slice(1).map((p) =>
  p.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#39;|&rsquo;/g, "'").replace(/\s+/g, " "));
const mentions = (ch, world) => {
  const name = world.replace(/\s*\(.*\)$/, "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return (chapterText[ch - 1].match(new RegExp(`\\b${name}\\b`, "g")) || []).length;
};

// ---------- World names ----------
const owner0 = new Map(systems.map((s) => [s.n, s.o]));
const byShort = new Map();
for (const s of systems) { byShort.set(s.n.toLowerCase(), s.n); const k = s.n.replace(/\s*\(.*\)$/, "").toLowerCase(); if (!byShort.has(k)) byShort.set(k, s.n); }
const PREFER = { orkney: "Orkney (LC)", camlann: "Camlann (LC)", sakhalin: "Sakhalin (LC)", winfield: "Winfield (Treeline 2863-)", trell: "Trell I", suk: "Suk II", "blaire atholl": "Blair Atholl", meachan: "Meacham", sol: "Terra", shaula: "Shaula (Perrot 3025-)", corridan: "Corridan IV" };
const W = (name) => { const k = name.toLowerCase(); const n = PREFER[k] || byShort.get(k); if (!n) throw new Error(`Unknown world ${name}`); return n; };
const worldOfPlace = (place) => {
  const parts = place.split(" / ")[0].split(",").map((x) => x.trim().replace(/\s+(System|Orbit)$/i, "").toLowerCase());
  for (let k = parts.length - 1; k >= 0; k--) {
    const p = parts[k];
    if (PREFER[p]) return PREFER[p];
    if (byShort.has(p)) return byShort.get(p);
  }
  return null;
};

// ---------- Chapters, dates, waves ----------
const FIRST = 10, LAST = 103; // the invasion reaches Icar in chapter 10
const DATE_FIX = { "45|3051-03-09": "3052-03-09", "45|3051-03-14": "3052-03-14", "68|3052-02-22": "3053-02-22", "100|3054-04-10": "3054-04-10" };
for (const s of scenes) s.date = DATE_FIX[`${s.ch}|${s.date}`] || s.date;
const chapterDate = {};
let run = "3050-03-20";
for (let c = FIRST; c <= LAST; c++) {
  const ds = scenes.filter((s) => s.ch === c).map((s) => s.date).sort();
  if (ds.length && ds.at(-1) > run) run = ds.at(-1);
  chapterDate[c] = run;
}

// Which chapters each wave covers (the band on the timeline). Chapters between bands are interludes.
const WAVES = [
  [1, 10, 12], [2, 13, 15], [3, 16, 19], [4, 20, 21], [5, 22, 23], [6, 26, 30], [7, 31, 37], [8, 38, 40],
  [9, 41, 44], [10, 45, 50], [11, 51, 55], [12, 56, 63], [13, 64, 67], [14, 68, 73], [15, 74, 78],
];
const INTERLUDES = [["Outreach summit", 24, 25], ["After REVIVAL", 79, 88], ["Race for Terra", 89, 103]];
// The chapter in which each wave's attacks start: worlds the story doesn't place more precisely fall here.
const LAUNCH = { 1: 10, 2: 13, 3: 16, 4: 20, 5: 22, 6: 27, 7: 35, 8: 38, 9: 41, 10: 45, 11: 51, 12: 56, 13: 64, 14: 68, 15: 74 };
const waveOf = (c) => WAVES.find(([, a, b]) => c >= a && c <= b)?.[0];

// ---------- Territory changes read from the wave maps ----------
const proj = (s, w) => [(w <= 6 ? 1650 : 2478) + 7.58 * s.x, 3522 - 7.58 * s.y];
const underLegend = (s, w) => { const [x, y] = proj(s, w); return w <= 6 ? x > 3196 && y > 2051 : w <= 14 ? x > 5080 && y > 2300 : x > 5085 && y > 3037; };
const sysByName = new Map(systems.map((s) => [s.n, s]));
const SKIP = new Set(["Valentina", "Terra", "Haddings", "Dark Nebula", "Star's End (Novo Cressidas)", "Fairfax", "Morrill"]);
const MAP_FACTIONS = new Set(["FC", "DC", "FRR", "CW", "CJF", "CGB", "CSJ", "CSV", "CNC", "CDS", "CSR", "CSA", "CCO", "CHH"]);

const waveChanges = []; // {wave, world, from, to}
{
  const cur = new Map(owner0);
  for (let w = 1; w <= 15; w++) {
    for (const [world, [f, share]] of Object.entries(readings[w])) {
      const s = sysByName.get(world);
      if (!MAP_FACTIONS.has(f) || SKIP.has(world) || share < 60 || underLegend(s, w)) continue;
      if (world === "Wheel" && f === "FC") continue; // the dot sits on the FRR/FC border; the story has it Rasalhague's until the Nova Cats take it
      const was = cur.get(world);
      if (!MAP_FACTIONS.has(was) || was === f) continue;
      waveChanges.push({ wave: w, world, from: was, to: f });
      cur.set(world, f);
    }
  }
}

// Where a world's scene header first appears in a chapter range (for event dates and placement).
const headerHit = (world, a, b) => scenes.find((s) => s.ch >= a && s.ch <= b && worldOfPlace(s.place) === world);

// Pick the chapter for each wave change: a chapter in the wave's window with a scene set on that world,
// else the first one from the wave's launch on that names it twice, else the launch chapter.
const CHAPTER_OVERRIDE = {
  "2|Wotan": 15, "2|Twycross": 15, "4|Twycross": 20, "4|Beta VII": 21, "5|Twycross": 22, "5|Zoetermeer": 22,
  "5|Thannhausen": 23, "6|Thannhausen": 29, "6|Alyina": 29, "6|Denizli": 30, "7|Butler": 31,
  "10|Twycross": 49, "12|Fort Loudon": 63, "13|Graceland": 65, "13|Pesht": 67, "14|Biota": 69, "15|Fort Loudon": 75,
};
const SKIP_CHANGE = new Set(["7|Butler", "10|Twycross", "12|Fort Loudon", "14|Biota", "15|Fort Loudon"]); // written by hand below
const events = []; // {chapter, date, world, type, by, from}
const isClan = (c) => (factions[c]?.tags || []).includes("CLAN") || c === "CSR";
for (const ch of waveChanges) {
  const key = `${ch.wave}|${ch.world}`;
  if (SKIP_CHANGE.has(key)) continue;
  const [, a] = WAVES[ch.wave - 1];
  const end = (WAVES[ch.wave] ? WAVES[ch.wave][1] : LAST + 1) - 1;
  let c = CHAPTER_OVERRIDE[key];
  let date;
  if (!c) {
    const hit = headerHit(ch.world, a, end);
    if (hit) { c = hit.ch; date = hit.date; }
    else { for (let k = LAUNCH[ch.wave]; k <= end && !c; k++) if (mentions(k, ch.world) >= 2) c = k; }
    if (!c) c = LAUNCH[ch.wave];
  }
  date ||= headerHit(ch.world, c, c)?.date || chapterDate[c];
  events.push({ chapter: c, date, world: ch.world, type: isClan(ch.to) ? "taken" : "retaken", by: ch.to, from: ch.from });
}

// Events read from the story itself, and the defended/contested markers.
const E = (chapter, date, world, type, by, from) => events.push({ chapter, date, world: W(world), type, by, from });
E(17, "3050-08-09", "Blackjack", "contested", "CJF", "FC");
E(18, "3050-08-11", "Blackjack", "defended", "CJF", "FC");
E(21, "3050-09-26", "Wolcott", "defended", "CSJ", "DC");
E(31, "3051-04-15", "Butler", "retaken", "FC", "CJF");
E(32, "3051-04-17", "Butler", "contested", "CDS", "FC");
// The Jade Falcons hand two of their Periphery worlds to the Diamond Sharks (ch 32; "Diamond Shark OZ" by ch 51).
E(32, "3051-04-17", "Erewhon", "taken", "CDS", "CJF");
E(32, "3051-04-17", "Lackhove", "taken", "CDS", "CJF");
E(34, "3051-04-28", "Butler", "defended", "CJF", "FC");
E(37, "3051-07-07", "Wheel", "defended", "CSV", "FRR");
E(41, "3051-12-08", "Loxley", "contested", "CSR", "FC");
E(43, "3051-12-12", "Loxley", "defended", "CSR", "FC");
E(44, "3052-01-25", "Chandler", "defended", "CSJ", "DC");
E(44, "3052-01-25", "Darius", "defended", "CSJ", "DC");
E(45, "3052-03-09", "Arkab", "defended", "CSJ", "DC");
E(48, "3052-04-23", "Twycross", "contested", "FC", "CJF");
E(49, "3052-04-26", "Twycross", "retaken", "FC", "CJF");
E(50, "3052-05-16", "Numki", "defended", "CSJ", "DC");
E(50, "3052-05-16", "Ueda", "defended", "CNC", "FRR");
E(61, "3052-11-14", "Fort Loudon", "contested", "FC", "CSV");
E(63, "3052-11-27", "Fort Loudon", "retaken", "FC", "CSV");
E(63, "3052-11-27", "Gunzburg", "defended", "CNC", "CSV");
E(68, "3053-02-22", "Biota", "contested", "FC", "CSV");
E(69, "3053-03-01", "Biota", "retaken", "FC", "CSV");
E(74, "3053-05-31", "Fort Loudon", "contested", "CNC", "FC");
E(75, "3053-06-06", "Fort Loudon", "taken", "CNC", "FC");
E(80, "3053-08-01", "Cerillos", "taken", "CIH", "FWL");
E(81, "3053-08-10", "Griffith", "defended", "CIH", "FWL");
E(82, "3053-08-27", "Agematsu", "taken", "CSA", "DC");
E(82, "3053-08-27", "Oshika", "taken", "CSA", "DC");
E(84, "3053-09-27", "Galisteo", "taken", "CIH", "FWL");
E(84, "3053-09-27", "Epsilon", "taken", "CIH", "FWL");
E(84, "3053-09-27", "Nockatunga", "taken", "CIH", "FWL");
E(84, "3053-09-27", "Eaglesham", "taken", "CW", "FC");
// The Star Adders' drive on Terra. Ch 82 has their Khan fighting for Togura and
// planning Valmiera, Annapolis and Saaremaa next, ch 89 has them reaching Terra, and the post-REVIVAL map (1 Jan 3054) shows the
// whole corridor as theirs. The story doesn't date the worlds in between: they are spread over
// chapters 84-88 in order along the line to Terra.
for (const w of ["Togura", "Valmiera", "Annapolis", "Saaremaa"]) E(84, "3053-10-28", w, "taken", "CSA", "DC");
for (const w of ["Hagiwawa", "Kitalpha", "Waddesdon"]) E(86, "3053-11-18", w, "taken", "CSA", "DC");
for (const w of ["Piedmont", "Yance I (Agador)", "Al Na'ir", "Deneb Algedi", "Saffel"]) E(88, "3053-12-11", w, "taken", "CSA", "DC");
// Checked against the post-REVIVAL map (1 Jan 3054). Where the story says when a world
// changed hands the event sits in that chapter; where only the map shows it, it sits in ch 93,
// the last chapter before the map's date.
// Liao and ComStar take the worlds near Sarna and Terra (ch 37-39 plan and attack, ch 46 lists them as fallen).
for (const w of ["Keid", "New Home", "Bryant", "Campertown", "Tsinghai", "Sarmaxa"]) E(46, "3052-03-19", w, "taken", "CC", "FC");
// Marduk, Tripoli and Harrow's Sun break from the Combine (ch 44, 46); Paris is shown with them on the map.
for (const w of ["Marduk", "Tripoli", "Harrow's Sun"]) E(44, "3052-01-25", w, "taken", "FC", "DC");
// The Combine's "ronin" take Dobson (ch 54); the map also shows Le Blanc as Combine.
E(54, "3052-07-23", "Dobson", "taken", "DC", "FC");
// The Ice Hellions swallow the Circinus Federation (ch 51 plan, ch 72 news). Circinus itself was
// added by hand later: its dot on the post-REVIVAL map is hidden under its label.
for (const w of ["Andiron", "Baltazar III", "Clayborne II", "Diedre's Den", "Circinus"]) E(72, "3053-05-03", w, "taken", "CIH", "CIR");
// Clan Burrock conquers the Outworlds Alliance (attack in ch 72, "Outworlds Alliance, Clan Burrock OZ" in ch 77).
const OA = ["Alegro","Alpheratz","Baliggora","Banori","Brasha","Calish","Cerberus","Coraines","Crestoblus","Dante","Dindatari","Dneiper","Dormandaine","Ferris (OA)","Jordan Wais","Kinkaid II","Loparri","Lushann","Milligan's World","Mishkadrill","Mitchella","Morthac","Praxton","Prinis Prime","Quantraine","Quatre Belle","Quiberas","Raldamax","Ramora","Risin","Rudolpho","Rushaven","Sevon","Tellman IV","Trimaldix","Valasha"];
for (const w of OA) E(77, "3053-07-17", w, "taken", "CB", "OA");
// KaTanya breaks the Steel Vipers' hold on Cusset (ch 79) and Shaula (ch 80).
E(79, "3053-07-24", "Cusset", "retaken", "FC", "CSV");
E(80, "3053-08-04", "Shaula", "retaken", "FC", "CSV");
// The ilKhan's Ghost Bears: on Kaus Media by ch 80, through Lambrecht by ch 86, still fighting for
// Dyev in ch 86 with Asta next; the map has all four as Bear.
E(80, "3053-08-04", "Kaus Media", "taken", "CGB", "DC");
E(86, "3053-11-18", "Lambrecht", "taken", "CGB", "FC");
E(88, "3053-12-11", "Dyev", "taken", "CGB", "FC");
E(88, "3053-12-11", "Asta", "taken", "CGB", "DC");
// Burrock takes Hazelhurst and Bastrop (ch 82), then Kilbourne, Sterlington and Pattison (listed in ch 91).
for (const w of ["Hazelhurst", "Bastrop"]) E(82, "3053-08-31", w, "taken", "CB", "FC");
for (const w of ["Kilbourne", "Sterlington", "Pattison"]) E(91, "3053-12-17", w, "taken", "CB", "FC");
// The November Trials of Possession (planned in ch 84, under way in ch 86).
E(86, "3053-11-18", "Courchevel", "taken", "CGB", "CSJ");
E(86, "3053-11-18", "Dawn", "taken", "CNC", "CGB");
E(86, "3053-11-18", "Memmingen", "taken", "CNC", "CW");
// Ulric's Wolves are at Corridan in ch 86; ch 98 treats Yed Posterior, Baxter and Corridan IV as theirs.
for (const w of ["Corridan IV", "Baxter", "Yed Posterior"]) E(86, "3053-11-18", w, "taken", "CW", "FC");
// Konstance is a Wolf OZ by ch 92.
E(92, "3053-12-19", "Konstance", "taken", "CW", "DC");
// Shown only on the map.
for (const w of ["Laurent", "Maestu"]) E(93, "3053-12-25", w, "retaken", "FC", "CSV");
E(93, "3053-12-25", "Paris", "taken", "FC", "DC");
E(93, "3053-12-25", "Le Blanc", "taken", "DC", "FC");
for (const w of ["Awano", "Kajikazawa"]) E(93, "3053-12-25", w, "taken", "CSJ", "DC");
for (const w of ["Kagoshima", "Unity"]) E(93, "3053-12-25", w, "taken", "CHH", "DC");
E(93, "3053-12-25", "Alula Borealis", "taken", "CIH", "FWL");
E(89, "3053-12-14", "Terra", "contested", "CSA", "CS");
E(91, "3053-12-15", "Loxley", "defended", "CSR", "FC");
E(97, "3054-03-14", "Dell", "retaken", "FC", "CW");
E(98, "3054-03-18", "Vulcan", "retaken", "FC", "CW");
E(98, "3054-03-18", "Svarstaad", "retaken", "FC", "CW");
E(98, "3054-03-18", "Vantaa", "retaken", "FC", "CW");
E(99, "3054-03-29", "Skokie", "retaken", "FC", "CW");
E(100, "3054-04-14", "Tamar", "contested", "FC", "CW");
E(101, "3054-04-18", "Tamar", "defended", "FC", "CW");

// ---------- Characters ----------
const TRACKERS = [
  { id: "katanya", name: "KaTanya", color: "#e3262b" },
  { id: "victor", name: "Victor Steiner-Davion", short: "Victor", color: "#3d9bff" },
  { id: "phelan", name: "Phelan Kell (Phelan Ward)", short: "Phelan", color: "#2fd38a" },
  { id: "natasha", name: "Natasha Kerensky", short: "Natasha", color: "#ff8c1a" },
  { id: "ragnar", name: "Ragnar Magnusson", short: "Ragnar", color: "#b38cff" },
  { id: "kai", name: "Kai Allard-Liao", short: "Kai", color: "#00d0e0" },
  { id: "ulric", name: "Ulric Kerensky", short: "Ulric", color: "#ff5fd2" },
  { id: "hanse", name: "Hanse Davion", short: "Hanse", color: "#c8ff4d" },
];
// [chapter, date, world, note]; chapter 0 = before the invasion (start)
const MOVES = {
  katanya: [
    [0, "3049-08-13", "Icar", "Posted to the 12th Star Guards"],
    [12, "3050-03-29", "Winfield", "Off Icar with the evacuating AFFC units"],
    [13, "3050-05-02", "Wotan", "Joins the defence of Kirkeøy"],
    [16, "3050-06-25", "Blackjack", "Sent to hold Blackjack"],
    [21, "3050-09-16", "Beta VII", "Counter-attack"],
    [21, "3050-09-26", "Goat Path"],
    [23, "3050-11-16", "Blackjack"],
    [24, "3050-12-20", "Tharkad", "On the way to Outreach"],
    [24, "3051-01-03", "Outreach", "Inner Sphere summit"],
    [28, "3051-02-27", "Mkuranga", "Heading back to Blackjack"],
    [29, "3051-03-18", "Alyina"],
    [30, "3051-04-07", "Denizli"],
    [31, "3051-04-15", "Butler"],
    [35, "3051-05-25", "Blackjack"],
    [47, "3052-04-11", "Apolakkia"],
    [48, "3052-04-23", "Twycross"],
    [52, "3052-06-26", "Winfield"],
    [54, "3052-07-22", "Apollo"],
    [55, "3052-08-10", "Trell"],
    [57, "3052-09-15", "Blair Atholl"],
    [57, "3052-09-30", "La Grave"],
    [59, "3052-10-22", "Orkney"],
    [60, "3052-11-12", "Rasalgethi"],
    [63, "3052-11-27", "Fort Loudon"],
    [64, "3052-12-18", "Pandora"],
    [65, "3052-12-25", "Graceland"],
    [66, "3053-01-20", "Dukambia", "Meets her father"],
    [68, "3053-02-22", "Biota"],
    [69, "3053-03-09", "Rastaban"],
    [70, "3053-03-20", "Suk"],
    [71, "3053-04-19", "Kelenfold"],
    [72, "3053-05-02", "Blue Diamond"],
    [73, "3053-05-11", "Fatima"],
    [74, "3053-06-06", "Fort Loudon"],
    [76, "3053-07-04", "La Grave"],
    [78, "3053-07-17", "Biota", "WarShip battle"],
    [80, "3053-07-25", "Shaula"],
    [82, "3053-08-31", "Graceland"],
    [84, "3053-10-28", "Tharkad", "Homecoming"],
    [86, "3053-11-15", "Saravan"],
    [87, "3053-11-20", "Tapihue"],
    [88, "3053-12-11", "Loxley", "Trial against the Snow Ravens"],
    [94, "3054-01-15", "Coventry", "Marshal of the Donegal March"],
  ],
  victor: [
    [0, "3049-11-03", "Trell", "12th Donegal Guards"],
    [13, "3050-05-08", "Baker 3"],
    [16, "3050-06-15", "Sudeten"],
    [20, "3050-09-02", "Twycross"],
    [24, "3050-12-29", "Outreach"],
    [35, "3051-05-30", "Coventry"],
    [41, "3051-11-26", "Coventry"],
    [42, "3051-12-10", "Loxley"],
    [95, "3054-01-30", "Timehri", "Commands a task force"],
    [96, "3054-03-02", "Leskovik"],
    [97, "3054-03-08", "Dell"],
    [100, "3054-04-14", "Tamar"],
  ],
  phelan: [
    [13, "3050-04-21", "New Caledonia", "Aboard the Dire Wolf as a bondsman"],
    [29, "3051-04-04", "Hainfeld"],
    [38, "3051-08-11", "Domain"],
    [40, "3051-10-23", "Lothan"],
    [42, "3051-12-11", "Jabuka"],
    [45, "3052-02-17", "Weingarten", "Wins the Ward Bloodname"],
    [50, "3052-05-08", "Engadin"],
    [53, "3052-07-05", "Orestes"],
    [55, "3052-08-02", "Karbala"],
    [59, "3052-10-19", "Icar"],
    [68, "3053-02-22", "Phalan"],
    [82, "3053-08-22", "Eaglesham"],
    [86, "3053-11-04", "Corridan"],
    [99, "3054-04-02", "Tamar"],
  ],
  natasha: [
    [0, "3050-01-01", "Outreach", "Wolf's Dragoons"],
    [28, "3051-03-04", "Maule"],
    [38, "3051-09-04", "Nox"],
    [52, "3052-06-28", "Baxter", "Ordered back to Outreach"],
    [53, "3052-07-02", "Outreach"],
    [96, "3054-03-02", "Leskovik", "Joins Victor's task force"],
    [100, "3054-04-14", "Tamar"],
  ],
  ragnar: [
    [0, "3050-01-01", "Rasalhague"],
    [24, "3050-12-31", "Outreach"],
    [38, "3051-07-28", "Ramsau", "Fourth Kavalleri"],
    [41, "3051-11-30", "Tukayyid"],
    [61, "3052-11-17", "Rasalhague", "Fighting as a Nova Cat"],
    [74, "3053-05-31", "Fort Loudon"],
    [84, "3053-10-15", "Rasalhague"],
    [99, "3054-04-05", "Terra", "Nova Cat base, Espoo"],
  ],
  kai: [
    [0, "3050-06-02", "New Avalon"],
    [22, "3050-11-07", "Zoetermeer"],
    [24, "3051-01-02", "Outreach"],
    [35, "3051-05-30", "Coventry"],
    [42, "3051-12-10", "Loxley"],
    [95, "3054-01-30", "Timehri", "With Victor's task force"],
    [96, "3054-03-02", "Leskovik"],
    [97, "3054-03-08", "Dell"],
    [100, "3054-04-14", "Tamar"],
  ],
  ulric: [
    [13, "3050-04-21", "New Caledonia", "Aboard the Dire Wolf"],
    [22, "3050-11-04", "Engadin", "Fifth Wave about to begin"],
    [23, "3050-11-25", "Thannhausen"],
    [28, "3051-02-16", "Weingarten"],
    [29, "3051-04-04", "Hainfeld"],
    [35, "3051-05-06", "Tamar"],
    [39, "3051-10-02", "Ramsau"],
    [41, "3051-11-21", "Lothan", "Grand Council"],
    [42, "3051-12-11", "Jabuka"],
    [55, "3052-08-02", "Karbala"],
    [64, "3052-12-07", "Accrington"],
    [70, "3053-03-21", "Eaglesham"],
    [76, "3053-06-29", "Phalan"],
    [86, "3053-11-04", "Corridan"],
    [92, "3053-12-18", "Konstance", "Aboard the Nicholas Kerensky"],
    [94, "3054-01-09", "Dyev", "ulric"],
    [97, "3054-03-10", "Terra"],
  ],
  hanse: [
    [0, "3050-03-01", "New Avalon"],
    [17, "3050-07-20", "Tharkad", "High Command moves to Tharkad"],
    [24, "3050-12-29", "Outreach", "Inner Sphere summit"],
    [37, "3051-07-05", "Tharkad"],
    [66, "3053-01-20", "Dukambia", "Meets KaTanya"],
    [67, "3053-02-17", "Tharkad"],
  ],
};

// ---------- Plot points ----------
// Plain text, or [text, world, tracker].
const START_PLOT = [
  ["Katherine Steiner-Davion – KaTanya – grows up on New Avalon and Tharkad and trains at the NAIS and the Nagelring (3039–3049).", "New Avalon", "katanya"],
  ["She is posted to Icar with the 12th Star Guards in August 3049.", "Icar", "katanya"],
  ["Victor serves with the 12th Donegal Guards on Trell I.", "Trell", "victor"],
];
const PLOT = {
  10: [["Clan Wolf lands on Icar.", "Icar"], ["KaTanya's company fights the Wolves at the 12th Star Guards HQ.", "Icar", "katanya"]],
  11: [["The Star Guards hold their headquarters, but every AFFC unit is ordered off Icar, and the world falls to Clan Wolf.", "Icar", "katanya"]],
  12: [["KaTanya reaches Winfield and warns it; the Jade Falcons attack on 31 March.", "Winfield", "katanya"], ["Victor, on Trell, learns his sister has already fought the Clans.", "Trell", "victor"], ["ComStar's First Circuit reveals its hidden army."]],
  13: [["Ulric moves Verthandi to the Third Wave after a costly setback; Phelan briefs him.", "New Caledonia", "ulric"], ["KaTanya joins the defence of Wotan.", "Wotan", "katanya"], ["Hanse and Melissa take stock of the lost Lyran worlds.", "New Avalon", "hanse"]],
  14: [["Nondi Steiner promotes KaTanya; she bargains with Star Colonel Diane Anu over a Wotan facility.", "Wotan", "katanya"], ["Kai and Wendy, newly married, prepare to deploy.", "New Avalon", "kai"]],
  15: [["Duels on Kirkeøy: KaTanya beats a Thor, and Aiko wins her duel.", "Wotan", "katanya"], ["Wotan falls to the Jade Falcons; Khan Crichell trims his Third Wave.", "Wotan"]],
  16: [["Instead of going home, KaTanya is sent to hold Blackjack.", "Blackjack", "katanya"], ["Victor joins Morgan Hasek-Davion's command at Sudeten.", "Sudeten", "victor"]],
  17: [["KaTanya's 'rather die than retreat' broadcast rallies Blackjack.", "Blackjack", "katanya"], ["Victor clashes with Morgan Hasek-Davion.", "Sudeten", "victor"], ["Samantha Clees's Jade Falcon Galaxy arrives over Blackjack.", "Blackjack"]],
  18: [["Battle of Blackjack: the 305th Assault Cluster is wiped out in the old industrial zone.", "Blackjack", "katanya"]],
  19: [["Over two Falcon Clusters are lost; Blackjack holds.", "Blackjack"], ["Hanse orders KaTanya to prepare an attack on Beta VII.", "Tharkad", "hanse"]],
  20: [["Victor survives the fight that retakes Twycross.", "Twycross", "victor"], ["Khan Elias Crichell rages at the Falcons' setbacks.", "Alyina"]],
  21: [["KaTanya retakes Beta VII.", "Beta VII", "katanya"], ["She moves on to Goat Path.", "Goat Path", "katanya"]],
  22: [["Ainsworth's team seizes ComStar's HPG on Goat Path.", "Goat Path"], ["Drack, alone among the Falcon prisoners, accepts being KaTanya's bondsman.", "Blackjack", "katanya"], ["Zoetermeer falls to the Jade Falcons despite Kai and Wendy's fight.", "Zoetermeer", "kai"]],
  23: [["The Wolf's Dragoons ask Hanse for a private audience.", "Tharkad", "hanse"], ["KaTanya is invited to a strategy summit on Outreach.", "Blackjack", "katanya"], ["Ulric's Fifth Wave runs far ahead; ilKhan Showers calls a Grand Kurultai.", "Thannhausen", "ulric"]],
  24: [["The Inner Sphere's leaders meet on Outreach.", "Outreach", "katanya"], ["The Wolf's Dragoons confirm they came from the Clans.", "Outreach"]],
  25: [["Hanse and Theodore Kurita agree a non-aggression pact.", "Outreach", "hanse"], ["Natasha Kerensky gets ready for what she expects to be her last fight.", "Outreach", "natasha"]],
  26: [["The Dragoons train the young heirs: Victor, KaTanya, Kai, Hohiro, Ragnar.", "Outreach"], ["Victor is given a command of his own.", "Outreach", "victor"]],
  27: [["KaTanya is put in charge of the Lyran counter-offensive and leaves Outreach.", "Outreach", "katanya"], ["Clan Snow Raven attacks Kowloon.", "Kowloon"], ["Ariana Winston defends Dompaire.", "Dompaire"]],
  28: [["Hanse learns another Clan has joined the invasion, then has a heart attack.", "Outreach", "hanse"], ["Natasha fights the Ghost Bears on Maule.", "Maule", "natasha"]],
  29: [["Aiko leads the attack that retakes Alyina.", "Alyina", "katanya"], ["The Sixth Wave ends with Thannhausen lost; Ulric plans a joint attack on Tamar with the Nova Cats.", "Hainfeld", "ulric"]],
  30: [["KaTanya hears of Falcon JumpShips at Baker 3 and moves through Denizli.", "Denizli", "katanya"], ["Hohiro leaves Outreach for Luthien.", "Luthien"]],
  31: [["Utrecht surrenders to the Ghost Bears.", "Utrecht"], ["The 39th Avalon Hussars land on Butler.", "Butler", "katanya"], ["Hanse sets Operation TERMINUS against ComStar for July.", "Outreach", "hanse"]],
  32: [["Diamond Shark Khan Ian Hawker is killed on Butler.", "Butler", "katanya"], ["Aiko is killed.", "Butler"], ["The Jade Falcons trade Erewhon and Lackhove to the Diamond Sharks.", "Erewhon"]],
  33: [["KaTanya's prepared ground beats the Diamond Sharks' Alpha Galaxy.", "Butler", "katanya"]],
  34: [["Aidan Pryde's Falcons assault Butler; it holds at a terrible price.", "Butler"]],
  35: [["Redburn's defence of Wotan wins.", "Wotan"], ["Wolves and Nova Cats grind down Tamar.", "Tamar"], ["Victor and Kai train together on Coventry.", "Coventry", "victor"]],
  36: [["The Clan Grand Council meets at Tamar.", "Tamar"], ["Operation TERMINUS: ComStar's HPGs are seized.", "Blackjack", "katanya"]],
  37: [["The Steel Vipers fail to take Wheel.", "Wheel"], ["Ryan Steiner fumes on Porrima.", "Porrima"]],
  38: [["Ragnar joins the Fourth Kavalleri on Ramsau.", "Ramsau", "ragnar"], ["Phelan, now a Wolf Star Captain, fights on Domain.", "Domain", "phelan"], ["Natasha takes on a Wolf Galaxy on Nox.", "Nox", "natasha"], ["KaTanya becomes Duchess of Blackjack.", "Blackjack", "katanya"]],
  39: [["The Wolves come for Ramsau.", "Ramsau", "ragnar"], ["Focht breaks with Primus Waterly.", "Terra"], ["Hohiro returns wounded to Luthien.", "Luthien"]],
  40: [["Barbara Sennet becomes Khan of the Diamond Sharks.", "Graceland"], ["ComStar has WarShips and means to use them.", "Tharkad"], ["Victor pushes for an offensive.", "Coventry", "victor"]],
  41: [["Thomas Marik's holovid is broadcast across the Inner Sphere.", "Blackjack", "katanya"], ["The Snow Ravens drop on Loxley.", "Loxley"], ["The Grand Council meets aboard the Dire Wolf at Lothan; Ulric faces talk of treason.", "Lothan", "ulric"], ["Ragnar falls back to Tukayyid.", "Tukayyid", "ragnar"]],
  42: [["Every MechWarrior in Victor's Star wins their duel on Loxley.", "Loxley", "victor"], ["Natasha, the Dragoons and Com Guards fight the Wolves in Skandia Province.", "Jabuka", "phelan"]],
  43: [["Loxley holds: the Snow Ravens may not attack it for two years.", "Loxley", "kai"]],
  44: [["The Ghost Bears sit out the Ninth Wave.", "Altenmarkt"], ["Wolves secure Skandia, Maule and Nox; Natasha escapes.", "Jabuka"]],
  45: [["Coup on Sian: Romano Liao is killed and Sun-Tzu flees.", "Sian"], ["Phelan wins the Ward Bloodname.", "Weingarten", "phelan"], ["Morgan Kell's Kell Hounds attack Graus.", "Graus"]],
  46: [["Ragnar on Tukayyid with the joint command.", "Tukayyid", "ragnar"]],
  47: [["Ragnar negotiates with Clan Nova Cat over Tukayyid.", "Tukayyid", "ragnar"], ["Mackenzie Wolf brings six WarShips to Blackjack; KaTanya goes looking for a decisive battle.", "Apolakkia", "katanya"]],
  48: [["Wave 10: the Wolves take only Karbala.", "Karbala"], ["KaTanya bargains with Timur Malthus over Twycross.", "Twycross", "katanya"]],
  49: [["Battle of Twycross: KaTanya beats the Jade Falcons.", "Twycross", "katanya"]],
  50: [["Hanse approves Operation SÄUBERUNG.", "Twycross", "katanya"], ["Galaxy Commander Marthe Pryde is killed on Borghese.", "Borghese"]],
  51: [["Ragnar becomes a Nova Cat bondsman on Tukayyid.", "Tukayyid", "ragnar"], ["Clans Ice Hellion and Hell's Horses join the invasion.", "Radstadt"], ["Star Adder saKhan Tabitha Paik plans her campaign.", "New Samarkand"]],
  52: [["KaTanya retakes Winfield.", "Winfield", "katanya"], ["Melissa Steiner's JumpShip goes missing.", "Tharkad"], ["Natasha is ordered back to Outreach to train the Dragoons.", "Baxter", "natasha"]],
  53: [["Phelan takes Orestes, the Free Rasalhague Republic's last world.", "Orestes", "phelan"], ["Melissa is believed lost; Lisa Steiner becomes regent.", "Tharkad"]],
  54: [["KaTanya's forces take Apollo.", "Apollo", "katanya"], ["Drack, now a Star Captain, builds her guard.", "Blackjack"]],
  55: [["KaTanya grieves for her mother.", "Apollo", "katanya"], ["The Jade Falcons abandon Operation REVIVAL.", "Karbala"]],
  56: [["Combine forces strike Meilen.", "Meilen"], ["Lisa Steiner struggles as regent.", "Tharkad"]],
  57: [["Kai and Wendy's daughter Ann is born.", "Loxley", "kai"], ["KaTanya's fleet reaches La Grave.", "La Grave", "katanya"]],
  58: [["La Grave is retaken from the Steel Vipers.", "La Grave"], ["Ragnar decides to fight as a Nova Cat.", "Tukayyid", "ragnar"]],
  59: [["Phelan is sent off to Von Strang's World.", "Icar", "phelan"], ["KaTanya at Orkney.", "Orkney", "katanya"]],
  60: [["KaTanya bids for Fort Loudon from another system.", "Rasalgethi", "katanya"], ["ilKhan Jorgensson holds Alshain.", "Alshain"]],
  61: [["The Trial of Fort Loudon begins.", "Fort Loudon"], ["The Nova Cats attack Rasalhague, Ragnar among them.", "Rasalhague", "ragnar"]],
  62: [["Hard fighting on Fort Loudon.", "Fort Loudon"]],
  63: [["KaTanya wins Fort Loudon from the Steel Vipers.", "Fort Loudon", "katanya"], ["Rasalhague falls to the Nova Cats.", "Rasalhague", "ragnar"]],
  64: [["The Wolves take Accrington.", "Accrington", "ulric"], ["Hanse: no more Trials unless KaTanya negotiates them.", "Tharkad", "hanse"], ["The Snow Ravens take Alarion.", "Alarion"]],
  65: [["Graceland is retaken on Christmas Day.", "Graceland", "katanya"], ["Clan Coyote joins the invasion.", "Bensinger"]],
  66: [["At Dukambia, Hanse and Justin Allard question KaTanya's loyalty.", "Dukambia", "katanya"], ["The Hell's Horses attack Pesht.", "Pesht"]],
  67: [["The Combine bleeds the Hell's Horses on Pesht.", "Pesht"], ["ComStar still has WarShips at Terra.", "Terra"]],
  68: [["The Wolves bombard Phalan.", "Phalan", "phelan"], ["The Steel Vipers ask for a 'reverse Loxley' Trial on Biota.", "Biota", "katanya"]],
  69: [["KaTanya wins Biota.", "Biota", "katanya"], ["Viper Khan Natalie Breen rages.", "Shaula"]],
  70: [["KaTanya frees Rastaban and Suk.", "Rastaban", "katanya"], ["The Nova Cats challenge the Wolves for Leoben.", "Leoben"]],
  71: [["KaTanya at Kelenfold.", "Kelenfold", "katanya"]],
  72: [["Clan Burrock attacks the Outworlds Alliance; the Ice Hellions overrun the Circinus Federation.", "Jordan Wais"], ["Vega is the Ghost Bears' only Wave 14 target.", "Vega"], ["KaTanya takes Blue Diamond.", "Blue Diamond", "katanya"]],
  73: [["KaTanya takes Fatima.", "Fatima", "katanya"], ["The Diamond Sharks trade with Clan Coyote.", "Erewhon"]],
  74: [["Victor is furious at KaTanya's risks.", "Loxley", "victor"], ["The Nova Cats come to Fort Loudon.", "Fort Loudon", "ragnar"]],
  75: [["KaTanya loses Fort Loudon to the Nova Cats, but Redburn wins a WarShip.", "Fort Loudon", "katanya"], ["Ainsworth uncovers Operation LOCKVOGELFALLE.", "Fort Loudon"]],
  76: [["ComStar's Waterly faction takes Haddings.", "Haddings"], ["Wolves, Nova Cats and Star Adders meet.", "Phalan"]],
  77: [["The Outworlds Alliance submits to Clan Burrock.", "Jordan Wais"], ["The Steel Vipers agree to a WarShip battle at Biota.", "Biota"]],
  78: [["Naval battle of Biota: KaTanya's fleet beats the Steel Vipers.", "Biota", "katanya"]],
  79: ["Operation REVIVAL is over.", ["Peter Steiner-Davion studies at the Blackjack School of Conflict.", "Blackjack"]],
  80: [["KaTanya seizes the Vipers' JumpShips at Shaula.", "Shaula", "katanya"], ["ilKhan Jorgensson drives toward Terra.", "Kaus Media"]],
  81: [["Clan Arctic Fox sets up on Blackjack.", "Blackjack"], ["The Ice Hellions are beaten on Griffith.", "Griffith"]],
  82: [["Clan Burrock takes Hazelhurst and Bastrop.", "Hazelhurst"], ["Phelan fights the Davion Assault Guards on Eaglesham.", "Eaglesham", "phelan"], ["The Star Adders take Agematsu and Oshika.", "Togura"]],
  83: [["ComStar's fleet strikes Kathil.", "Kathil"]],
  84: [["Eaglesham falls to the Wolves.", "Eaglesham"], ["KaTanya's homecoming parade on Tharkad.", "Tharkad", "katanya"]],
  85: [["Justin Allard learns of KaTanya's secret alliance with the Nova Cats.", "Tharkad", "katanya"]],
  86: [["The ilKhan's Ghost Bears grind through Lambrecht and Dyev; the November Trials move Courchevel, Dawn and Memmingen.", "Dyev"], ["KaTanya negotiates a Trial with the Snow Ravens for Loxley.", "Saravan", "katanya"]],
  87: [["The Loxley garrison prepares for the Trial.", "Loxley", "kai"]],
  88: [["KaTanya arrives on Loxley.", "Loxley", "katanya"]],
  89: [["The Star Adders reach Terra; ComStar destroys the Stellar Serpent.", "Terra"], ["The Trial of Loxley begins.", "Loxley", "katanya"]],
  90: [["Kai and Redburn fight their duels.", "Loxley", "kai"]],
  91: [["The ground Trial is won, but the aerospace Trial is lost: Alarion stays Raven for two years.", "Loxley"]],
  92: [["KaTanya is made Marshal of the Donegal March.", "Loxley", "katanya"], ["Ulric's slow drive on Terra draws suspicion.", "Konstance", "ulric"]],
  93: [["Christmas on Loxley.", "Loxley", "kai"]],
  94: [["KaTanya takes up her command on Coventry.", "Coventry", "katanya"], ["Ulric plans to strike ComStar; the Snow Ravens get Australia.", "Dyev", "ulric"]],
  95: [["Victor, now Hauptmann-General, leads a task force.", "Timehri", "victor"], ["The Clans bombard Terra.", "Terra"]],
  96: [["Natasha joins Victor's task force.", "Leskovik", "natasha"]],
  97: [["Victor's task force retakes Dell.", "Dell", "victor"]],
  98: [["KaTanya, on Coventry, hears that Victor's task force has retaken four worlds.", "Coventry", "katanya"]],
  99: [["Redburn retakes Skokie.", "Skokie"], ["The Grand Council votes for ilClan Trials.", "Terra", "ragnar"]],
  100: [["Victor attacks Tamar; the Wolves bait him into a Trial.", "Tamar", "victor"]],
  101: [["Victor loses to Phelan in the Circle of Equals.", "Tamar", "victor"]],
  102: [["Victor is a prisoner of Clan Wolf.", "Tamar", "victor"]],
  103: [["The FedCom hints at a deal to get Victor back; Ulric weighs it.", "Terra", "ulric"], ["Clan Coyote gives up its hunt on Wotan.", "Wotan"]],
};

// ---------- Assemble ----------
const NAME = { CDS: "Clan Diamond Shark", CHH: "Clan Hell's Horses", FC: "the Federated Commonwealth", DC: "the Draconis Combine", FRR: "the Free Rasalhague Republic" };
const fname = (c) => NAME[c] || factions[c]?.name || c;
const cap = (t) => t[0].toUpperCase() + t.slice(1);
const short = (w) => w.replace(/\s*\(.*\)$/, "");
const plotItem = (p) => (typeof p === "string" ? p : { text: p[0], ...(p[1] ? { world: W(p[1]) } : {}), ...(p[2] ? { tracker: p[2] } : {}) });
const steps = [];
for (let c = FIRST; c <= LAST; c++) {
  const st = { chapter: c, date: chapterDate[c] };
  const wave = waveOf(c);
  if (wave) st.wave = `Wave ${wave}`;
  else { const il = INTERLUDES.find(([, a, b]) => c >= a && c <= b); if (il) st.interlude = il[0]; }
  st.plot = (PLOT[c] || []).map(plotItem);
  st.events = events.filter((e) => e.chapter === c).sort((a, b) => a.date.localeCompare(b.date))
    .map(({ date, world, type, by, from }) => ({ date: date > st.date ? st.date : date, world, type, by, from }));
  // A summary line per side when a chapter carries a batch of captures from the wave maps.
  const changes = st.events.filter((e) => e.type === "taken" || e.type === "retaken");
  if (changes.length >= 3) {
    if (LAUNCH[wave] === c) st.plot.unshift(`Wave ${wave} begins.`);
    const bySide = new Map();
    for (const e of changes) (bySide.get(e.by) || bySide.set(e.by, []).get(e.by)).push(e);
    for (const [by, list] of [...bySide].sort((a, b) => b[1].length - a[1].length)) {
      const names = list.map((e) => short(e.world));
      const verb = list[0].type === "retaken" ? "retakes" : "takes";
      if (names.length === 1) st.plot.push({ text: `${cap(fname(by))} ${verb} ${names[0]} from ${fname(list[0].from)}.`, world: list[0].world });
      else st.plot.push(`${cap(fname(by))} ${verb} ${names.length <= 3 ? names.slice(0, -1).join(", ") + " and " + names.at(-1) : `${names.slice(0, 2).join(", ")} and ${names.length - 2} other worlds`}.`);
    }
  }
  const moves = [];
  for (const [who, list] of Object.entries(MOVES))
    for (const [mc, date, world, note] of list) if (mc === c) moves.push({ ...(who === "katanya" ? {} : { who }), date, world: W(world), ...(note ? { note } : {}) });
  if (moves.length) st.moves = moves.sort((a, b) => a.date.localeCompare(b.date));
  steps.push(st);
}
const startMoves = [];
for (const [who, list] of Object.entries(MOVES))
  for (const [mc, date, world, note] of list) if (mc === 0) startMoves.push({ ...(who === "katanya" ? {} : { who }), date, world: W(world), ...(note ? { note } : {}) });

// Ribbons the map draws between a Clan's worlds where its territory is a narrow line through
// someone else's, as the post-REVIVAL map draws it. Each link shows once the Clan holds both ends.
const CORRIDORS = [
  { by: "CSA", worlds: ["Oshika", "Togura", "Valmiera", "Annapolis", "Saaremaa", "Hagiwawa", "Kitalpha", "Waddesdon", "Piedmont", "Yance I (Agador)", "Al Na'ir", "Deneb Algedi", "Saffel"] },
].map((c) => ({ ...c, worlds: c.worlds.map(W) }));

const timeline = {
  title: "A Young Woman's Defense of the Inner Sphere",
  sample: false,
  links: { ao3: "https://archiveofourown.org/works/62278963", sb: "https://forums.spacebattles.com/threads/a-young-womans-defense-of-the-inner-sphere.1210145/" },
  trackers: TRACKERS,
  start: { label: "Before the invasion (chapters 1–9)", date: "3050-03-19", plot: START_PLOT.map(plotItem), moves: startMoves },
  corridors: CORRIDORS,
  steps,
};
fs.writeFileSync(path.join(ROOT, "site/data/timeline.json"), JSON.stringify(timeline, null, 1) + "\n");
console.log(`${steps.length} chapters, ${events.length} events (${waveChanges.length} from the wave maps), ${Object.values(MOVES).flat().length} moves`);
