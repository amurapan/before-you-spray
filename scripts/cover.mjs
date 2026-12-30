// submission/cover.png (3:2) and the page photos for the forms. Needs the local sites: node scripts/serve_local.mjs
import { chromium } from "playwright-core";
import { readFileSync } from "node:fs";
import http from "node:http";
const srv = http.createServer((q, r) => { const f = { "/scene.js": ["packages/scene/scene.js", "text/javascript"], "/f.woff2": ["packages/fonts/schibsted-grotesk.woff2", "font/woff2"] }[q.url]; r.setHeader("content-type", f ? f[1] : "text/html"); r.end(f ? readFileSync(f[0]) : `<style>@font-face{font-family:SG;src:url(/f.woff2);font-weight:400 900}body{margin:0;font-family:SG;color:#fff}canvas{position:absolute}h1,p{position:absolute;left:80px;margin:0;letter-spacing:-.045em}h1{top:64px;font-size:172px;line-height:.92;font-weight:800}p{top:408px;font-size:47px;font-weight:700;letter-spacing:-.02em}</style><canvas id=c></canvas><h1>Before<br>You Spray</h1><p>Ask the beekeepers.<br>Not where the bees are.</p>`); });
await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
const b = await chromium.launch({ executablePath: process.env.CHROME || "/run/current-system/sw/bin/google-chrome-stable" });
const p = await b.newPage({ viewport: { width: 1500, height: 1000 } });
await p.goto(`http://127.0.0.1:${srv.address().port}/`);
await p.evaluate(async () => { const { createScene } = await import("/scene.js"); await document.fonts.load("800 80px SG"); const s = createScene(document.querySelector("#c"), { bees: 120, horizon: 0.62, sunX: [0.4, 1.02] }); s.resize(1500, 1000, 1); s.render({ hour: 14, t: 6.4 }); });
await p.screenshot({ path: "submission/cover.png" });
await b.close(); srv.close();
