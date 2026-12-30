// Draws the film frame by frame and adds the soundtrack.
// Usage: node scripts/film/render.mjs <photos dir> <out.mp4>   (WALK=1 adds the step-by-step part, STILLS=1 writes one frame per shot instead)
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import { chromium } from "playwright-core";
import { soundtrack } from "./sound.mjs";

const [CAP, OUT] = process.argv.slice(2), tmp = `${OUT}.frames`, N = Number(process.env.WORKERS || 6);
rmSync(tmp, { recursive: true, force: true }); mkdirSync(tmp, { recursive: true });
const files = { "/": ["scripts/film/film.html", "text/html"], "/scene.js": ["packages/scene/scene.js", "text/javascript"], "/font.woff2": ["packages/fonts/schibsted-grotesk.woff2", "font/woff2"] };
const srv = http.createServer((q, r) => { const [f, t] = files[q.url.split("?")[0]] || [path.join(CAP, path.basename(q.url)), "image/png"]; try { r.setHeader("content-type", t); r.end(readFileSync(f)); } catch { r.statusCode = 404; r.end(); } });
await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
const url = `http://127.0.0.1:${srv.address().port}/${process.env.WALK ? "?walk" : ""}`;
const browser = await chromium.launch({ executablePath: process.env.CHROME || "/run/current-system/sw/bin/google-chrome-stable" });
const open = async () => { const p = await browser.newPage({ viewport: { width: 1920, height: 1080 } }); p.on("pageerror", (e) => { console.error(e.message); process.exit(1); }); await p.goto(url); await p.waitForFunction(() => window.ready); return p; };
const first = await open(), total = await first.evaluate(() => window.total), shots = await first.evaluate(() => window.shots);
if (process.env.STILLS) {
  for (const [i, [at]] of shots.entries()) { const end = shots[i + 1]?.[0] ?? total / 30; await first.evaluate((n) => frame(n), Math.round((at + (end - at) * 0.72) * 30)); await first.screenshot({ path: `${tmp}/${String(i).padStart(2, "0")}.jpg`, type: "jpeg", quality: 80 }); }
} else {
  const size = Math.ceil(total / N);
  await Promise.all(Array.from({ length: N }, async (_, w) => {
    const p = w ? await open() : first;
    for (let n = w * size; n < Math.min(total, (w + 1) * size); n++) { await p.evaluate((x) => frame(x), n); await p.screenshot({ path: `${tmp}/${String(n).padStart(5, "0")}.jpg`, type: "jpeg", quality: 95 }); }
  }));
  writeFileSync(`${tmp}/sound.wav`, soundtrack(total / 30, shots.at(-1)[0]));
  execFileSync("ffmpeg", ["-v", "error", "-y", "-framerate", "30", "-i", `${tmp}/%05d.jpg`, "-i", `${tmp}/sound.wav`, "-c:v", "libx264", "-crf", "20", "-preset", "fast", "-pix_fmt", "yuv420p", "-af", "loudnorm=I=-17:TP=-1.5:LRA=11", "-ar", "48000", "-c:a", "aac", "-b:a", "192k", "-shortest", "-movflags", "+faststart", OUT]);
  rmSync(tmp, { recursive: true });
}
for (const s of shots) console.log(...s);
await browser.close(); srv.close();
