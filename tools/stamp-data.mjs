// Stamps each data file's link in site/index.html with a hash of its contents
// (data/timeline.json?v=1a2b3c4d), so browsers fetch a data file again exactly when it changes,
// and an old copy of the page keeps its old data. app.js fetches whatever index.html preloads.
// Run after editing anything in site/data/:   node tools/stamp-data.mjs
// tests/site.test.mjs fails if a stamp is out of date.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const SITE = fileURLToPath(new URL("../site/", import.meta.url));
export const dataStamp = (file) => crypto.createHash("sha256").update(fs.readFileSync(path.join(SITE, file))).digest("hex").slice(0, 8);
export const PRELOAD = /<link rel="preload" href="(data\/[^"?]+)(?:\?v=([^"]*))?" as="fetch"/g;
// Data fetched only when it's needed (the Route planner's stars): a <meta> holds its address.
export const LAZY = /<meta name="lazy-data" content="(data\/[^"?]+)(?:\?v=([^"]*))?"/g;

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const file = path.join(SITE, "index.html");
  const html = fs.readFileSync(file, "utf8");
  const changed = [];
  const stamp = (m, f, old) => {
    const v = dataStamp(f);
    if (v !== old) changed.push(`${f} ${old ?? "(none)"} → ${v}`);
    return m.replace(/"data\/[^"]*"/, `"${f}?v=${v}"`);
  };
  const out = html.replace(PRELOAD, stamp).replace(LAZY, stamp);
  if (changed.length) fs.writeFileSync(file, out);
  console.log(changed.length ? changed.join("\n") : "All data stamps are up to date.");
}
