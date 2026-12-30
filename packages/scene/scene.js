// The sunflower field. One picture, driven by the hour of the day.
// Everything is a pure function of {hour, t, spray}, so the page and the film draw exactly the same thing.
// The bees are an illustration, not a forecast. Their homes are never drawn: nobody can see where the hives are.

const TAU = Math.PI * 2;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, k) => a + (b - a) * k;
const smooth = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, k) => a.map((v, i) => lerp(v, b[i], k));
const css = (c, a = 1) => `rgba(${c.map((v) => Math.round(v)).join(",")},${a})`;
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

// hour, sky top, sky middle, sky at the horizon, light on the field
const SKY = [
  [0, "#050a20", "#0a1338", "#16235a", "#1b2560"],
  [3.6, "#070d2a", "#101b4a", "#25306f", "#242e70"],
  [4.7, "#0f1c4e", "#2b3b86", "#8a6aa0", "#3f4590"],
  [5.5, "#23408f", "#7b83bd", "#ffb27d", "#8a7fb4"],
  [6.4, "#3f82cf", "#9cc4e6", "#ffe2b0", "#ecd6bd"],
  [9, "#0f5fc0", "#3f97e4", "#c4e6fa", "#ffffff"],
  [15, "#0c58b8", "#3a91e1", "#bfe4fb", "#ffffff"],
  [18.4, "#2f74c4", "#9dbfda", "#ffd792", "#ffe6b8"],
  [19.8, "#2c4a97", "#b0718f", "#ff8a4a", "#d58d72"],
  [20.7, "#16235f", "#4b3f86", "#c0606e", "#5c4f8c"],
  [22, "#080f2f", "#111c4b", "#27306a", "#232c6a"],
  [24, "#050a20", "#0a1338", "#16235a", "#1b2560"],
].map(([h, ...c]) => [h, ...c.map(hex)]);

export function skyAt(hour) {
  const h = ((hour % 24) + 24) % 24;
  let i = 0;
  while (i < SKY.length - 2 && SKY[i + 1][0] <= h) i++;
  const [a, b] = [SKY[i], SKY[i + 1]];
  const k = (h - a[0]) / (b[0] - a[0]);
  return { top: mix(a[1], b[1], k), mid: mix(a[2], b[2], k), low: mix(a[3], b[3], k), light: mix(a[4], b[4], k) };
}
export const skyCss = (hour, part = "mid") => css(skyAt(hour)[part]);

/** How busy the air is, 0 to 1. A drawing of "bees fly by day", not a measurement. */
export function beesInTheAir(hour) { return smooth(6, 9.2, hour) * (1 - smooth(17.6, 20.4, hour)); }

function flowerSprite(seed, size = 260) {
  const r = rng(seed), c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d"), m = size / 2, R = size * 0.47, disc = size * 0.2;
  g.translate(m, m);
  for (const [n, len, wide, tone] of [[17, 1, 0.115, ["#e88a00", "#ffb300"]], [17, 0.9, 0.105, ["#f7a300", "#ffd21a"]]]) {
    const off = r() * TAU;
    for (let i = 0; i < n; i++) {
      g.save();
      g.rotate(off + (i / n) * TAU + (r() - 0.5) * 0.16);
      const L = R * len * (0.9 + r() * 0.12), w = size * wide * (0.85 + r() * 0.3);
      const f = g.createLinearGradient(0, 0, L, 0);
      f.addColorStop(0.3, tone[0]); f.addColorStop(1, tone[1]);
      g.fillStyle = f;
      g.beginPath(); g.moveTo(disc * 0.6, 0);
      g.bezierCurveTo(L * 0.5, -w, L * 0.82, -w * 0.8, L, 0);
      g.bezierCurveTo(L * 0.82, w * 0.8, L * 0.5, w, disc * 0.6, 0);
      g.fill();
      g.strokeStyle = "rgba(150,70,0,.22)"; g.lineWidth = size * 0.005;
      g.beginPath(); g.moveTo(disc, 0); g.lineTo(L * 0.86, 0); g.stroke();
      g.restore();
    }
  }
  const d = g.createRadialGradient(-disc * 0.2, -disc * 0.25, 0, 0, 0, disc);
  d.addColorStop(0, "#5b3a17"); d.addColorStop(0.55, "#3a2110"); d.addColorStop(1, "#6e3f0e");
  g.fillStyle = d; g.beginPath(); g.arc(0, 0, disc, 0, TAU); g.fill();
  for (let i = 1; i < 190; i++) {
    const a = i * 2.39996, q = disc * 0.97 * Math.sqrt(i / 190);
    g.fillStyle = q > disc * 0.74 ? "#d98a12" : q > disc * 0.45 ? "#7c4a16" : "#94702a";
    g.beginPath(); g.arc(Math.cos(a) * q, Math.sin(a) * q, size * 0.0058, 0, TAU); g.fill();
  }
  return c;
}

function beeSprite(wing, size = 200) {
  const c = document.createElement("canvas");
  c.width = size; c.height = size;
  const g = c.getContext("2d"), s = size / 200;
  g.scale(s, s); g.translate(100, 112);
  const wingAt = (rot, len, w, a) => { g.save(); g.translate(8, -20); g.rotate(rot); g.fillStyle = `rgba(236,246,255,${a})`; g.strokeStyle = "rgba(60,70,90,.45)"; g.lineWidth = 1.3; g.beginPath(); g.ellipse(-len / 2, 0, len / 2, w, 0, 0, TAU); g.fill(); g.stroke(); g.restore(); };
  g.lineCap = "round"; g.strokeStyle = "#23160c"; g.lineWidth = 3.4;
  for (const [x, dx] of [[-6, -9], [6, -4], [18, 5]]) { g.beginPath(); g.moveTo(x, 12); g.quadraticCurveTo(x + dx, 22, x + dx * 0.6, 32); g.stroke(); }
  wingAt([0.25, 0.95, -0.25][wing], 62, 14, 0.5);
  g.save(); g.translate(-32, 4); g.rotate(-0.14);
  const ab = g.createLinearGradient(0, -20, 0, 20);
  ab.addColorStop(0, "#ffc02e"); ab.addColorStop(1, "#c46f05");
  g.fillStyle = ab; g.beginPath(); g.ellipse(0, 0, 36, 19, 0, 0, TAU); g.fill();
  g.save(); g.clip(); g.fillStyle = "#23160c";
  for (const x of [-34, -19, -4, 11]) { g.beginPath(); g.ellipse(x, 0, 5.2, 24, 0.06, 0, TAU); g.fill(); }
  g.restore(); g.restore();
  const th = g.createRadialGradient(10, -8, 2, 8, 0, 24);
  th.addColorStop(0, "#e7a63a"); th.addColorStop(1, "#7d4a12");
  g.fillStyle = th; g.beginPath(); g.arc(8, 0, 21, 0, TAU); g.fill();
  g.strokeStyle = "rgba(255,205,110,.75)"; g.lineWidth = 1.6;
  for (let i = 0; i < 34; i++) { const a = (i / 34) * TAU; g.beginPath(); g.moveTo(8 + Math.cos(a) * 18, Math.sin(a) * 18); g.lineTo(8 + Math.cos(a + 0.12) * 24, Math.sin(a + 0.12) * 24); g.stroke(); }
  g.fillStyle = "#2a1a0e"; g.beginPath(); g.ellipse(35, 3, 12, 13, 0, 0, TAU); g.fill();
  g.fillStyle = "#080606"; g.beginPath(); g.ellipse(39, 0, 5.4, 8, 0.2, 0, TAU); g.fill();
  g.fillStyle = "rgba(255,255,255,.75)"; g.beginPath(); g.arc(40.5, -3, 1.7, 0, TAU); g.fill();
  g.strokeStyle = "#23160c"; g.lineWidth = 2.4; g.beginPath(); g.moveTo(41, -8); g.quadraticCurveTo(49, -17, 56, -14); g.stroke();
  wingAt([0.75, 1.5, 0.15][wing], 72, 17, 0.72);
  return c;
}

export function createScene(canvas, { bees = 90, horizon = 0.56, sunX = [0.34, 1.0] } = {}) {
  const ctx = canvas.getContext("2d");
  const heads = [1, 2, 3, 4].map((s) => flowerSprite(s * 97));
  const wings = [0, 1, 2].map((w) => beeSprite(w));
  const field = document.createElement("canvas"), lit = document.createElement("canvas");
  let W = 0, H = 0, dpr = 1, litHour = null, front = [];
  const r0 = rng(77);
  const stars = Array.from({ length: 170 }, () => [r0(), r0() ** 1.4 * 0.9, 0.4 + r0() * 1.1, r0() * TAU]);
  const clouds = Array.from({ length: 6 }, (_, i) => ({ x: r0(), y: 0.16 + r0() * 0.62, s: 0.55 + r0() * 0.9, puffs: Array.from({ length: 9 }, () => [r0() - 0.5, r0(), 0.4 + r0() * 0.6]), i }));
  const swarm = Array.from({ length: bees }, (_, i) => {
    const z = i < 5 ? 0.86 + r0() * 0.14 : r0() ** 1.7 * 0.8;
    return { z, x: r0(), y: r0(), th: i < 5 ? 0.28 + r0() * 0.3 : 0.04 + r0() * 0.8, p: r0() * TAU, q: r0() * TAU, v: 0.5 + r0() * 0.7, home: r0() * 1.4 - 0.2, f: r0() * 3 };
  }).sort((a, b) => a.z - b.z);

  function resize(w, h, ratio = Math.min(2, globalThis.devicePixelRatio || 1)) {
    if (w === W && h === H && ratio === dpr) return;
    W = w; H = h; dpr = ratio; litHour = null; cache.key = null;
    [fromX, toX] = w < h ? [0.62, 1.12] : sunX; // keep the sun off the headline on a phone
    for (const c of [canvas, field, lit]) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    paintField();
  }

  // The whole field in full daylight, drawn once.
  function paintField() {
    const g = field.getContext("2d"), y0 = H * horizon, r = rng(11);
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    const hill = (base, amp, color, seed) => {
      g.fillStyle = color; g.beginPath(); g.moveTo(0, H); 
      for (let x = 0; x <= W + 8; x += 8) { const k = x / W; g.lineTo(x, y0 - base * H - amp * H * (Math.sin(k * 5 + seed) * 0.5 + Math.sin(k * 11 + seed * 2) * 0.22 + 0.5)); }
      g.lineTo(W, H); g.fill();
    };
    hill(0.012, 0.05, "#8fb3b8", 1.3); hill(0.004, 0.03, "#5f9474", 4.1);
    for (let x = 0; x < W; x += 5) { const k = x / W, d = Math.max(0, Math.sin(k * 23 + 1) + Math.sin(k * 7.3) - 0.5); if (d > 0) { g.fillStyle = r() > 0.5 ? "#33684c" : "#3d7656"; g.beginPath(); g.arc(x, y0 - 2, 3 + d * H * 0.011, 0, TAU); g.fill(); } }
    const soil = g.createLinearGradient(0, y0, 0, H);
    soil.addColorStop(0, "#c9a11c"); soil.addColorStop(0.1, "#7d8f26"); soil.addColorStop(0.35, "#3f6b25"); soil.addColorStop(1, "#1d3f1b");
    g.fillStyle = soil; g.fillRect(0, y0, W, H - y0);
    const rows = 46;
    front = [];
    for (let i = 0; i < rows; i++) {
      const k = i / (rows - 1), d = k ** 2.5, y = y0 + 2 + (H * 1.16 - y0) * d, size = lerp(H * 0.007, H * 0.34, d), gap = size * lerp(0.78, 1.02, k);
      const shift = (i % 2) * gap * 0.5;
      for (let x = -gap + shift; x < W + gap; x += gap) {
        const jx = x + (r() - 0.5) * gap * 0.5, jy = y + (r() - 0.5) * size * 0.34, s = size * (0.82 + r() * 0.36), tilt = (r() - 0.5) * 0.5, sq = 0.78 + r() * 0.2, v = (r() * 4) | 0;
        if (k > 0.86) { front.push({ x: jx, y: jy, s, tilt, sq, v, p: r() * TAU }); continue; }
        if (size > H * 0.022) leaves(g, jx, jy, s, r);
        head(g, jx, jy, s, tilt, sq, v);
      }
      if (k > 0.2 && k < 0.86) { g.fillStyle = `rgba(16,44,18,${0.05 + k * 0.05})`; g.fillRect(0, y - size * 0.1, W, size * 0.55); }
    }
  }
  function leaves(g, x, y, s, r) {
    g.strokeStyle = "#2f6a27"; g.lineWidth = Math.max(1, s * 0.06);
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + s * 0.05, y + s * 1.2); g.stroke();
    for (const side of [-1, 1]) {
      const a = 0.55 + r() * 0.3;
      g.fillStyle = side < 0 ? "#3d8130" : "#2f7029";
      g.beginPath(); g.moveTo(x, y + s * 0.85);
      g.quadraticCurveTo(x + side * s * 0.35, y + s * (a - 0.32), x + side * s * 0.82, y + s * a);
      g.quadraticCurveTo(x + side * s * 0.45, y + s * (a + 0.36), x, y + s * 0.85); g.fill();
    }
  }
  function head(g, x, y, s, tilt, sq, v) { g.save(); g.translate(x, y); g.rotate(tilt); g.scale(sq, 1); g.drawImage(heads[v], -s / 2, -s / 2, s, s); g.restore(); }

  function relight(hour) {
    const key = Math.round(hour * 40);
    if (key === litHour) return;
    litHour = key;
    const g = lit.getContext("2d"), sky = skyAt(hour);
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = "source-over"; g.clearRect(0, 0, lit.width, lit.height);
    g.drawImage(field, 0, 0);
    g.globalCompositeOperation = "multiply"; g.fillStyle = css(sky.light); g.fillRect(0, 0, lit.width, lit.height);
    g.globalCompositeOperation = "destination-in"; g.drawImage(field, 0, 0);
    const night = 1 - smooth(4.9, 6.8, hour) * (1 - smooth(19.4, 21, hour));
    if (night > 0.01) { g.globalCompositeOperation = "source-atop"; g.fillStyle = css([16, 30, 96], night * 0.58); g.fillRect(0, 0, lit.width, lit.height); }
    // haze where the field meets the sky
    g.globalCompositeOperation = "source-atop";
    const y0 = H * horizon * dpr, z = g.createLinearGradient(0, y0 - H * 0.06 * dpr, 0, y0 + H * 0.13 * dpr);
    z.addColorStop(0, css(sky.low, 0.62)); z.addColorStop(0.32, css(sky.low, 0.42)); z.addColorStop(1, css(sky.low, 0));
    g.fillStyle = z; g.fillRect(0, 0, lit.width, y0 + H * 0.13 * dpr);
    g.globalCompositeOperation = "source-over";
  }

  let fromX = sunX[0], toX = sunX[1];
  function sunPos(hour) {
    const k = (hour - 5.73) / (20.05 - 5.73);
    return { x: W * lerp(fromX, toX, k), y: H * (horizon + 0.02 - Math.sin(clamp(k, -0.12, 1.12) * Math.PI) * 0.43), up: k > -0.06 && k < 1.06 };
  }

  function render({ hour = 14, t = 0, spray = null, air = null } = {}) {
    if (!W) return;
    relight(hour);
    const g = ctx, sky = skyAt(hour), y0 = H * horizon, day = smooth(5.2, 7, hour) * (1 - smooth(19.3, 21, hour)), wind = Math.sin(t * 0.6) * 0.5 + Math.sin(t * 1.7) * 0.2;
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.globalAlpha = 1;
    const s = g.createLinearGradient(0, 0, 0, y0 * 1.02);
    s.addColorStop(0, css(sky.top)); s.addColorStop(0.58, css(sky.mid)); s.addColorStop(1, css(sky.low));
    g.fillStyle = s; g.fillRect(0, 0, W, H);
    if (day < 0.75) for (const [x, y, q, p] of stars) { g.globalAlpha = (1 - day / 0.75) ** 2 * (0.55 + 0.35 * Math.sin(t * 1.3 + p)) * (1 - y * 0.75); g.fillStyle = "#fff"; g.beginPath(); g.arc(x * W, y * y0, q, 0, TAU); g.fill(); }
    g.globalAlpha = 1;
    const sun = sunPos(hour);
    if (sun.up) {
      const R = Math.min(W, H) * 0.052, low = 1 - clamp((y0 - sun.y) / (H * 0.3)), core = mix([255, 250, 222], [255, 158, 74], low);
      const halo = g.createRadialGradient(sun.x, sun.y, R * 0.5, sun.x, sun.y, R * 7);
      halo.addColorStop(0, css(core, 0.55)); halo.addColorStop(0.25, css(core, 0.18)); halo.addColorStop(1, css(core, 0));
      g.fillStyle = halo; g.fillRect(0, 0, W, y0 + H * 0.05);
      g.fillStyle = css(core); g.beginPath(); g.arc(sun.x, sun.y, R, 0, TAU); g.fill();
    }
    for (const c of clouds) {
      const cx = (((c.x + t * 0.0016 * (1 + c.i * 0.3)) % 1.3) - 0.15) * W, cy = c.y * y0 * 0.86, w = W * 0.13 * c.s;
      const tone = mix(mix(sky.low, [255, 255, 255], 0.8 * day), sky.mid, 0.12);
      for (const [px, py, q] of c.puffs) {
        const rx = w * q * 1.1, puff = g.createRadialGradient(0, 0, 0, 0, 0, rx);
        puff.addColorStop(0, css(tone, (0.2 + 0.2 * day) * smooth(0.36, 0.74, cx / W))); puff.addColorStop(1, css(tone, 0));
        g.save(); g.translate(cx + px * w * 1.7, cy - py * w * 0.12); g.scale(1, 0.2); g.fillStyle = puff; g.fillRect(-rx, -rx, rx * 2, rx * 2); g.restore();
      }
    }
    g.drawImage(lit, 0, 0, W, H);

    const tractorX = spray === null ? null : lerp(-0.12, 1.32, spray) * W;
    const active = air ?? beesInTheAir(hour);
    const drawBee = (b, i) => {
      const here = smooth(b.th - 0.12, b.th + 0.08, active) * (active > 0.02 ? 1 : 0);
      if (here <= 0.01) return;
      const near = b.z > 0.84, size = near ? H * lerp(0.075, 0.12, (b.z - 0.84) / 0.16) : H * lerp(0.011, 0.045, b.z);
      const at = (T) => {
        const a = T * b.v * 0.55 + b.p, c = T * b.v * 0.83 + b.q;
        return [(((b.x * 1.1 - 0.05) + Math.sin(a) * 0.045 + Math.sin(c * 1.9) * 0.012)) * W, lerp(y0 - H * 0.115, y0 + H * (0.1 + b.z * 0.28), b.y) + Math.sin(c) * H * 0.035 + Math.sin(a * 3.1) * H * 0.008];
      };
      let [x, y] = at(t); const [x2] = at(t + 0.05);
      if (near) y = lerp(H * 0.3, H * 0.74, b.y) + (y - lerp(y0 - H * 0.115, y0 + H * 0.38, b.y));
      x = lerp(b.home * W, x, here); y = lerp(y0 - H * 0.02, y, here);
      let rot = Math.sin(t * 2 + b.p) * 0.12, alpha = here, flap = ((t * 26 + b.f) | 0) % 3;
      if (tractorX !== null) {
        const hit = clamp((tractorX - W * 0.05 - x) / (W * 0.2));
        if (hit > 0) { const f = hit * hit; y += f * H * (0.24 + b.z * 0.2); rot += f * 2.7; alpha *= 1 - smooth(0.72, 1, hit); if (hit > 0.25) flap = 0; }
      }
      const q = size * lerp(0.35, 1, here);
      g.save(); g.globalAlpha = alpha; g.translate(x, y); if (x2 < at(t)[0]) g.scale(-1, 1); g.rotate(rot); g.drawImage(wings[flap], -q / 2, -q / 2, q, q); g.restore();
    };
    swarm.forEach((b, i) => { if (b.z <= 0.84) drawBee(b, i); });
    if (tractorX !== null) sprayer(g, tractorX, y0 + H * 0.15, H * 0.17, t, sky, spray);

    if (tractorX !== null) {
      const base = y0 + H * 0.158, step = H * 0.05;
      g.save(); g.beginPath(); g.moveTo(0, H);
      for (let x = 0; x <= W + step; x += step) g.arc(x, base + ((x / step) % 2 ? 0 : step * 0.16), step * 0.56, Math.PI, 0);
      g.lineTo(W, H); g.closePath(); g.clip(); g.globalAlpha = 1; g.drawImage(lit, 0, 0, W, H); g.restore();
    }
    // the first rows move a little in the wind
    const shade = css(sky.light);
    for (const f of front) {
      const sway = wind * 0.03 + Math.sin(t * 0.9 + f.p) * 0.018;
      g.save(); g.translate(f.x + sway * f.s, f.y); g.rotate(f.tilt + sway); g.scale(f.sq, 1); g.drawImage(shaded(f.v, shade, litHour), -f.s / 2, -f.s / 2, f.s, f.s); g.restore();
    }
    swarm.forEach((b, i) => { if (b.z > 0.84) drawBee(b, i); });
  }
  const cache = { key: null, im: [] };
  function shaded(v, color, key) {
    if (cache.key !== key) { cache.key = key; cache.im = []; }
    if (!cache.im[v]) {
      const c = document.createElement("canvas"), q = heads[v]; c.width = q.width; c.height = q.height;
      const g = c.getContext("2d"); g.drawImage(q, 0, 0); g.globalCompositeOperation = "multiply"; g.fillStyle = color; g.fillRect(0, 0, c.width, c.height);
      const hour = key / 40, sky = skyAt(hour), night = 1 - smooth(4.9, 6.8, hour) * (1 - smooth(19.4, 21, hour));
      g.globalCompositeOperation = "source-over"; g.fillStyle = css([16, 30, 96], night * 0.58); g.fillRect(0, 0, c.width, c.height);
      g.globalCompositeOperation = "destination-in"; g.drawImage(q, 0, 0);
      cache.im[v] = c;
    }
    return cache.im[v];
  }

  function sprayer(g, x, y, s, t, sky, k) {
    const dark = mix([28, 34, 40], sky.light, 0.12), r = rng(5);
    for (let i = 0; i < 150; i++) {
      const back = r(), px = x - s * 0.9 - back * W * 0.4, drift = Math.sin(t * 1.2 + i) * s * 0.06, a = (1 - back) * 0.13;
      g.fillStyle = css(mix(sky.low, [255, 255, 255], 0.55), a);
      g.beginPath(); g.ellipse(px, y + s * (0.12 + r() * 0.5) - back * s * 0.45 + drift, s * (0.16 + back * 0.55), s * (0.1 + back * 0.32), 0, 0, TAU); g.fill();
    }
    const wheel = (wx, wy, R) => { g.fillStyle = css(mix(dark, [0, 0, 0], 0.4)); g.beginPath(); g.arc(wx, wy, R, 0, TAU); g.fill(); g.fillStyle = css(mix([232, 232, 224], sky.light, 0.4)); g.beginPath(); g.arc(wx, wy, R * 0.44, 0, TAU); g.fill(); };
    const paint = css(mix([206, 44, 34], sky.light.map((v, i) => v * [206, 44, 34][i] / 255), 0.85));
    g.fillStyle = paint; g.beginPath(); g.roundRect(x - s * 0.05, y - s * 0.36, s * 0.72, s * 0.3, s * 0.05); g.fill();
    g.beginPath(); g.roundRect(x - s * 0.34, y - s * 0.72, s * 0.4, s * 0.66, s * 0.05); g.fill();
    g.fillStyle = css(mix(sky.mid, [255, 255, 255], 0.35)); g.beginPath(); g.roundRect(x - s * 0.28, y - s * 0.65, s * 0.28, s * 0.29, s * 0.03); g.fill();
    g.fillStyle = css(mix([240, 240, 235], sky.light.map((v, i) => v * [240, 240, 235][i] / 255), 0.9)); g.beginPath(); g.roundRect(x - s * 0.98, y - s * 0.52, s * 0.58, s * 0.4, s * 0.14); g.fill();
    g.strokeStyle = css(dark); g.lineWidth = s * 0.045; g.lineCap = "round";
    g.beginPath(); g.moveTo(x - s * 1.04, y - s * 0.3); g.lineTo(x - s * 1.04, y + s * 0.12); g.moveTo(x - s * 1.5, y + s * 0.02); g.lineTo(x - s * 0.7, y + s * 0.02); g.stroke();
    g.beginPath(); g.moveTo(x + s * 0.48, y - s * 0.36); g.lineTo(x + s * 0.48, y - s * 0.6); g.stroke();
    wheel(x - s * 0.12, y + s * 0.02, s * 0.25); wheel(x + s * 0.5, y + s * 0.09, s * 0.17); wheel(x - s * 0.72, y + s * 0.07, s * 0.18);
  }

  /** The hour at which the sun stands above this x. */
  const hourAt = (x) => 5.73 + ((x / W - fromX) / (toX - fromX)) * 14.32;
  return { resize, render, sunPos, hourAt, get horizonY() { return H * horizon; } };
}
