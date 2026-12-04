// Dev tool, loaded into refview.html: finds solid black star glyphs in the Keystone map
// and counts their points. Usage in the page: await detectStars()
window.detectStars = async function ({ tile = 2048, pad = 96, dark = 80, erode = 5 } = {}) {
  const img = window.IMG;
  const W = img.naturalWidth, H = img.naturalHeight;
  const cv = document.createElement("canvas");
  const cx = cv.getContext("2d", { willReadFrequently: true });
  const found = [];
  for (let ty = 0; ty < H; ty += tile) for (let tx = 0; tx < W; tx += tile) {
    const x0 = Math.max(0, tx - pad), y0 = Math.max(0, ty - pad);
    const x1 = Math.min(W, tx + tile + pad), y1 = Math.min(H, ty + tile + pad);
    const w = x1 - x0, h = y1 - y0;
    cv.width = w; cv.height = h;
    cx.drawImage(img, x0, y0, w, h, 0, 0, w, h);
    const d = cx.getImageData(0, 0, w, h).data;
    const M = new Uint8Array(w * h);
    for (let i = 0, p = 0; i < M.length; i++, p += 4) {
      const r = d[p], g = d[p + 1], b = d[p + 2];
      M[i] = r < dark && g < dark && b < dark ? 1 : 0;
    }
    // Erode with a (2e+1)^2 square: thin strokes (text, borders) vanish, star bodies stay.
    const e = erode, Hm = new Uint8Array(w * h), E = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      let run = 0;
      const row = y * w;
      const pre = new Int32Array(w + 1);
      for (let x = 0; x < w; x++) pre[x + 1] = pre[x] + M[row + x];
      for (let x = e; x < w - e; x++) Hm[row + x] = pre[x + e + 1] - pre[x - e] === 2 * e + 1 ? 1 : 0;
    }
    const colPre = new Int32Array(h + 1);
    for (let x = 0; x < w; x++) {
      for (let y = 0; y < h; y++) colPre[y + 1] = colPre[y] + Hm[y * w + x];
      for (let y = e; y < h - e; y++) E[y * w + x] = colPre[y + e + 1] - colPre[y - e] === 2 * e + 1 ? 1 : 0;
    }
    // Components of the eroded mask
    const seen = new Uint8Array(w * h);
    const stack = [];
    for (let i = 0; i < E.length; i++) {
      if (!E[i] || seen[i]) continue;
      let n = 0, sx = 0, sy = 0, minx = 1e9, maxx = -1, miny = 1e9, maxy = -1;
      stack.push(i); seen[i] = 1;
      while (stack.length) {
        const j = stack.pop();
        const x = j % w, y = (j / w) | 0;
        n++; sx += x; sy += y;
        if (x < minx) minx = x; if (x > maxx) maxx = x; if (y < miny) miny = y; if (y > maxy) maxy = y;
        for (const k of [j - 1, j + 1, j - w, j + w]) if (k >= 0 && k < E.length && E[k] && !seen[k]) { seen[k] = 1; stack.push(k); }
      }
      if (n < 25) continue;
      const bw = maxx - minx + 1, bh = maxy - miny + 1;
      if (bw > 140 || bh > 140) continue;
      // The star body with the system dot punched out of the middle can split into a ring of
      // pieces; use the bounding box centre and merge nearby pieces later.
      const gx = x0 + (minx + maxx) / 2, gy = y0 + (miny + maxy) / 2;
      if (gx < tx || gx >= tx + tile || gy < ty || gy >= ty + tile) continue;
      found.push({ x: gx, y: gy, n, bw, bh });
    }
    await new Promise((r) => setTimeout(r));
  }
  // Merge pieces within 45 px of each other
  const merged = [];
  for (const f of found.sort((a, b) => b.n - a.n)) {
    const m = merged.find((g) => Math.hypot(g.x - f.x, g.y - f.y) < 45);
    if (m) { m.parts.push(f); continue; }
    merged.push({ x: f.x, y: f.y, parts: [f] });
  }
  for (const m of merged) {
    let sx = 0, sy = 0, sn = 0;
    for (const p of m.parts) { sx += p.x * p.n; sy += p.y * p.n; sn += p.n; }
    m.x = Math.round(sx / sn); m.y = Math.round(sy / sn); m.area = sn;
    delete m.parts;
  }
  window.STARS = merged;
  return merged.length;
};

// Count the points of the star at (x, y): radial extent of dark pixels by angle, then peaks.
window.classifyStars = function ({ dark = 80, rMin = 6, rMax = 70, rays = 180 } = {}) {
  const img = window.IMG;
  const cv = document.createElement("canvas");
  const cx = cv.getContext("2d", { willReadFrequently: true });
  const S = rMax * 2 + 1;
  cv.width = S; cv.height = S;
  for (const s of window.STARS) {
    cx.clearRect(0, 0, S, S);
    cx.drawImage(img, s.x - rMax, s.y - rMax, S, S, 0, 0, S, S);
    const d = cx.getImageData(0, 0, S, S).data;
    const isDark = (x, y) => {
      const p = (Math.round(y) * S + Math.round(x)) * 4;
      return d[p] < dark && d[p + 1] < dark && d[p + 2] < dark;
    };
    const prof = [];
    for (let a = 0; a < rays; a++) {
      const th = (a / rays) * Math.PI * 2;
      let last = 0, gap = 0;
      for (let r = rMin; r < rMax; r++) {
        if (isDark(rMax + r * Math.cos(th), rMax + r * Math.sin(th))) { last = r; gap = 0; }
        else if (last && ++gap > 2) break;
      }
      prof.push(last);
    }
    // smooth, then count local maxima that stand clear of the troughs
    const sm = prof.map((_, i) => (prof[(i - 1 + rays) % rays] + 2 * prof[i] + prof[(i + 1) % rays]) / 4);
    const hi = Math.max(...sm), lo = Math.min(...sm);
    const thr = lo + (hi - lo) * 0.55;
    let peaks = 0, above = sm[rays - 1] > thr;
    for (let i = 0; i < rays; i++) {
      const now = sm[i] > thr;
      if (now && !above) peaks++;
      above = now;
    }
    if (peaks === 0 && hi > 0) peaks = 1;
    s.points = peaks; s.rOut = Math.round(hi); s.rIn = Math.round(lo);
  }
  return window.STARS.length;
};
