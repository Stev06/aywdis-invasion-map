// Minimal static server for local preview: node tools/serve.mjs [port]
import http from "node:http";
import fs from "node:fs";
import path from "node:path";

const HERE = path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, "$1"));
const ROOT = path.resolve(HERE, "../site");
// Dev-only extras (never published): /__ref/* serves references/, /__tools/* serves tools/.
const EXTRA = { "/__ref/": path.resolve(HERE, "../references"), "/__tools/": path.resolve(HERE) };
const PORT = +(process.argv[2] || process.env.PORT || 8642);
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".jpeg": "image/jpeg", ".jpg": "image/jpeg" };

const server = http.createServer((req, res) => {
  const url = decodeURIComponent(new URL(req.url, "http://x").pathname);
  let base = ROOT, rel = url;
  for (const [prefix, dir] of Object.entries(EXTRA)) if (url.startsWith(prefix)) { base = dir; rel = url.slice(prefix.length - 1); }
  let file = path.join(base, rel);
  if (!file.startsWith(base)) { res.writeHead(403); return res.end(); }
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, "index.html");
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end("Not found"); }
    res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream", "Cache-Control": "no-store" });
    res.end(data);
  });
});
// Port 0 picks a free one (the browser tests do that); the line below says which.
server.listen(PORT, () => console.log(`Serving ${ROOT} at http://localhost:${server.address().port}`));
