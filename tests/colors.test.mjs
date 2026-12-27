// Powers that share a border have to look different, to colour-blind readers too. Each pair that ever
// meets in the story is compared as normal eyes see it and as simulated red-blind (protanopia),
// green-blind (deuteranopia) and blue-blind (tritanopia) eyes do. Clan homeworlds are left out.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { COLORS, PERIPHERY_COLOR, MINOR_COLOR, HIDDEN, nameIndex, computeTimeline, buildGeometry } from "../site/model.js";

const load = (f) => JSON.parse(readFileSync(new URL(`../site/data/${f}.json`, import.meta.url), "utf8"));
const systems = load("systems"), factions = load("factions"), timeline = load("timeline");
const tagged = (c, ...tags) => (factions[c]?.tags || []).some((t) => tags.includes(t));
// As fcolor in app.js.
const colorOf = (c) => COLORS[c] || (c === "IND" ? "#3f4552" : tagged(c, "PERIPHERY", "DEEP_PERIPHERY") ? PERIPHERY_COLOR : MINOR_COLOR);

// Simulation matrices for linear RGB, at full strength: Machado, Oliveira and Fernandes (2009).
const EYES = {
  normal: [1, 0, 0, 0, 1, 0, 0, 0, 1],
  protan: [0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998],
  deutan: [0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881],
  tritan: [1.255528, -0.076749, -0.178779, -0.078411, 0.930809, 0.147602, 0.004733, 0.691367, 0.3039],
};
// The least each pair may differ by (distance in Oklab, times 100). Blue-blindness is rare, so it gets less.
const LEAST = { normal: 11, protan: 8, deutan: 8, tritan: 3.5 };
const linear = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
function oklab(hex, m) {
  const c = [1, 3, 5].map((k) => linear(parseInt(hex.slice(k, k + 2), 16)));
  const [r, g, b] = [0, 3, 6].map((k) => Math.min(1, Math.max(0, m[k] * c[0] + m[k + 1] * c[1] + m[k + 2] * c[2])));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const n = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * n - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * n + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * n - 0.808675766 * s];
}
const apart = (a, b, eyes) => { const x = oklab(a, EYES[eyes]), y = oklab(b, EYES[eyes]); return 100 * Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]); };

test("powers that share a border can be told apart, by colour-blind readers too", () => {
  const start = systems.map((s) => s.o);
  const { ownersByStep } = computeTimeline(start, timeline.steps, nameIndex(systems));
  const { cells, clanSpace } = buildGeometry(systems, start, ownersByStep, (c) => tagged(c, "CLAN"));
  const pairs = new Set();
  for (const own of ownersByStep) cells.forEach(({ pt }, i) => pt.forEach((j) => {
    if (j < 0 || own[i] === own[j] || HIDDEN.has(own[i]) || HIDDEN.has(own[j]) || (clanSpace[i] && clanSpace[j])) return;
    pairs.add([own[i], own[j]].sort().join("/"));
  }));
  assert.ok(pairs.size > 40, `${pairs.size} pairs`);
  const close = [];
  for (const p of pairs) {
    const [a, b] = p.split("/").map(colorOf);
    if (a === b) continue; // the Periphery states share a colour on purpose, and so do the minor powers
    for (const eyes in LEAST) { const d = apart(a, b, eyes); if (d < LEAST[eyes]) close.push(`${p} ${eyes} ${d.toFixed(1)}`); }
  }
  assert.deepEqual(close, []);
});
