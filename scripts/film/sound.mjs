// The soundtrack, made from sine waves and noise, so nobody else owns it. 100 beats a minute.
export function soundtrack(sec, end = 71.4, SR = 44100) {
  const n = Math.round(sec * SR), L = new Float32Array(n), R = new Float32Array(n), beat = 0.6;
  let seed = 9; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2147483648 - 1);
  const add = (t0, d, f, pan = 0) => { const a = Math.max(0, Math.round(t0 * SR)), b = Math.min(n, Math.round((t0 + d) * SR)); for (let i = a; i < b; i++) { const v = f((i - a) / SR); L[i] += v * (1 - pan) * 0.5; R[i] += v * (1 + pan) * 0.5; } };
  const TAU = Math.PI * 2, hz = (m) => 440 * 2 ** ((m - 69) / 12);
  const pad = (t, d, notes, g) => notes.forEach((m, i) => add(t, d + 1.2, (x) => { const e = Math.min(1, x / 0.9) * Math.min(1, (d + 1.2 - x) / 1.2), f = hz(m); return g * e * (Math.sin(TAU * f * x + 0.6 * Math.sin(TAU * f * x)) + 0.5 * Math.sin(TAU * f * 1.004 * x)); }, (i % 2 ? 0.4 : -0.4)));
  const pluck = (t, m, g, pan = 0) => add(t, 1.5, (x) => { const f = hz(m); return g * Math.exp(-x * 4.2) * (Math.sin(TAU * f * x) + 0.45 * Math.sin(TAU * 2 * f * x) * Math.exp(-x * 6) + 0.2 * Math.sin(TAU * 3 * f * x) * Math.exp(-x * 11)); }, pan);
  const thump = (t, g) => add(t, 0.6, (x) => g * Math.exp(-x * 8) * Math.sin(TAU * (46 * x + 6 * (1 - Math.exp(-x * 26)))));
  const tick = (t, g) => { let p = 0; add(t, 0.08, (x) => { const w = rnd(), h = w - p; p = w; return g * h * Math.exp(-x * 70); }, 0.25); };
  // bees: they come with the light and stop where the sprayer has passed
  for (let b = 0; b < 7; b++) { const f = 178 + b * 13, ph = b * 1.7; add(1.2, 8.2, (x) => { const t = x + 1.2, come = Math.min(1, x / 3), go = Math.max(0, 1 - Math.max(0, t - 5.4 - b * 0.35) / 0.7), w = f * (1 + 0.03 * Math.sin(x * 2.1 + ph)); const s = Math.sin(TAU * w * x + 0.5 * Math.sin(TAU * 5.3 * x + ph)); return 0.021 * come * go * (s + 0.55 * Math.sign(s) * Math.abs(s) ** 0.4) * (0.7 + 0.3 * Math.sin(x * (3 + b) + ph)); }, Math.sin(ph)); }
  // the sprayer
  { let lp = 0; add(4.8, 4.8, (x) => { lp += (rnd() - lp) * 0.16; return 0.2 * lp * Math.min(1, x / 0.8) * Math.min(1, (4.8 - x) / 1.4); }); }
  add(4.8, 4.8, (x) => 0.05 * Math.min(1, x) * Math.min(1, (4.8 - x) / 1.5) * Math.sin(TAU * 52 * x) * (0.6 + 0.4 * Math.sin(TAU * 13 * x)));
  pad(0, 4.6, [50, 57, 62, 66], 0.035);
  pad(9.6, 3.4, [47, 54, 59], 0.05); pad(13.2, 3.4, [45, 52, 57, 61], 0.05); thump(9.6, 0.42); thump(13.2, 0.42);
  thump(16.8, 0.5); pad(16.8, 4, [50, 57, 62, 66, 69], 0.05);
  // the conversation: a light pattern that opens up when the time is found
  const chords = [[62, 66, 69], [59, 62, 66], [55, 59, 62], [57, 61, 64]];
  for (let t = 21, i = 0; t < end - 0.1; t += beat / 2, i++) {
    const quiet = t > 51.4 && t < 55.1, found = t > 39, c = chords[Math.floor(i / 8) % 4], m = c[[0, 2, 1, 2, 0, 2, 1, 2][i % 8]] + (found && i % 8 === 4 ? 12 : 0);
    if (quiet) continue;
    pluck(t, m + 12, found ? 0.1 : 0.075, Math.sin(i * 1.3) * 0.6);
    if (i % 2 === 0) tick(t + beat / 2, 0.05);
    if (i % 4 === 0) thump(t, found ? 0.34 : 0.22);
    if (i % 8 === 0) { pad(t, 2.3, c.map((x) => x - 12), 0.026); pluck(t, c[0] - 24, 0.12); }
  }
  pad(51.6, 3.4, [50, 57, 64, 66], 0.04); pluck(51.6, 74, 0.12); pluck(52.8, 78, 0.09, 0.4);
  thump(end, 0.5); pad(end, 6, [50, 57, 62, 66, 69, 74], 0.05); [74, 78, 81, 86].forEach((m, i) => pluck(end + i * 0.3, m, 0.1, i % 2 ? 0.4 : -0.4));
  // a small room, then a soft limit
  for (const [ch, ds] of [[L, [0.031, 0.047, 0.083, 0.131]], [R, [0.037, 0.053, 0.079, 0.139]]]) { const w = new Float32Array(n); for (const d of ds) { const k = Math.round(d * SR); for (let i = k; i < n; i++) w[i] += 0.2 * ch[i - k] + 0.42 * (i >= 2 * k ? (w[i - k] * 0.5) / ds.length : 0); } for (let i = 0; i < n; i++) ch[i] = Math.tanh((ch[i] + w[i] * 0.7) * 1.15) * Math.min(1, i / 2000, (n - i) / (1.4 * SR)); }
  const b = Buffer.alloc(44 + n * 4); b.write("RIFF", 0); b.writeUInt32LE(36 + n * 4, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22); b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) { b.writeInt16LE(Math.round(L[i] * 32000), 44 + i * 4); b.writeInt16LE(Math.round(R[i] * 32000), 46 + i * 4); }
  return b;
}
