// Adds two still slides to the recorded screen video and refreshes the view of Ada's site.
// The recorded conversation itself is not touched. in.mp4 is the output of record_video.mjs (the first cut is in commit 212c6bb).
// Usage: node scripts/add_slides.mjs in.mp4 out.mp4
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";

const [IN, OUT] = process.argv.slice(2);
const dir = mkdtempSync(path.join(tmpdir(), "bys-slides-"));
const BAR = 118;
const bar = (t, z = 1) => `<div style="position:fixed;left:0;right:0;bottom:0;height:${BAR / z}px;background:#17201a;color:#fff;display:flex;align-items:center;justify-content:center;text-align:center;font:600 ${36 / z}px/1.25 system-ui,sans-serif;padding:0 ${60 / z}px;box-sizing:border-box;z-index:2147483647">${t}</div>`;
const T = {
  arch: "The model reads words and asks. Code calculates, checks, and can say no.",
  ada1: "This is Ada's own site. Nine squares, no pin.",
  ada2: "I could read anything on her site. So the exact spot is not there at all.",
  need: "In Chile, the law now requires a 48-hour warning for sprays toxic to bees.",
};
const keeper = (y, name, c) => `<g><rect x="1340" y="${y}" width="440" height="150" rx="8" fill="#fffdf7" stroke="${c}" stroke-width="4"/><text x="1366" y="${y + 52}" font-family="Georgia,serif" font-weight="700" font-size="36" fill="${c}">${name}</text><text x="1366" y="${y + 92}" font-size="26">own website, own agent</text><text x="1366" y="${y + 126}" font-size="26">own published rules</text><path d="M1190 480 L1334 ${y + 75}" stroke="#1f4531" stroke-width="4" marker-end="url(#a)"/></g>`;
const arch = `<body style="margin:0;background:#f5f0e4">${`<svg width="1920" height="962" font-family="system-ui,sans-serif" fill="#1a211b"><defs><marker id="a" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="#1f4531"/></marker></defs>
<text x="960" y="110" text-anchor="middle" font-family="Georgia,serif" font-weight="700" font-size="54" fill="#1f4531">Four agents, four owners, no central server</text>
<rect x="140" y="190" width="640" height="600" rx="10" fill="none" stroke="#1f4531" stroke-width="4"/><text x="170" y="240" font-weight="700" font-size="30" fill="#1f4531">The farmer's desk</text>
<rect x="180" y="270" width="560" height="205" rx="8" fill="#e3eee5" stroke="#1f4531" stroke-width="3"/><text x="210" y="322" font-weight="700" font-size="36">AI model</text><text x="210" y="370" font-size="29">reads the farmer's words</text><text x="210" y="408" font-size="29">chooses whom to ask</text><text x="210" y="446" font-size="29">explains the result</text>
<path d="M460 482V528" stroke="#1f4531" stroke-width="4" marker-end="url(#a)" marker-start="url(#a)"/>
<rect x="180" y="536" width="560" height="236" rx="8" fill="#fffdf7" stroke="#1f4531" stroke-width="3"/><text x="210" y="588" font-weight="700" font-size="36">Code</text><text x="210" y="634" font-size="29">calculates dates, times, weather</text><text x="210" y="672" font-size="29">checks answers against the rules</text><text x="210" y="710" font-size="29">blocks private details</text><text x="210" y="748" font-size="29">no answer is never a yes</text>
<path d="M786 480H878" stroke="#1f4531" stroke-width="4" marker-end="url(#a)" marker-start="url(#a)"/>
<rect x="886" y="385" width="300" height="190" rx="8" fill="#f9edcf" stroke="#9a6212" stroke-width="4"/><text x="1036" y="440" text-anchor="middle" font-weight="700" font-size="34" fill="#7a4c0b">Permission</text><text x="1036" y="486" text-anchor="middle" font-size="27">the farmer sees</text><text x="1036" y="520" text-anchor="middle" font-size="27">the exact text</text><text x="1036" y="554" text-anchor="middle" font-size="27">and allows it</text>
${keeper(200, "Ada", "#8a5210")}${keeper(405, "Tomas", "#264e3d")}${keeper(610, "June", "#7a3b24")}
<text x="960" y="880" text-anchor="middle" font-size="28" fill="#4e564a">A hive's exact spot is on none of the four websites.</text></svg>`}${bar(T.arch)}</body>`;
const need = `<body style="margin:0;background:#f5f0e4;color:#1a211b"><div style="height:962px;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;gap:34px;font-family:system-ui,sans-serif"><div style="font:700 60px/1.15 Georgia,serif;color:#1f4531">Who needs this?</div><div style="font-size:38px;line-height:1.4;max-width:1300px">Farmers and spraying contractors<br>who must warn beekeepers before they spray.</div><div style="border:4px solid #9a6212;background:#fffdf7;border-radius:8px;padding:30px 44px;font-size:34px;line-height:1.45;max-width:1300px"><b>Chile, since January 26, 2026:</b> pesticides labelled toxic to bees<br>need a warning to nearby beekeepers 48 hours ahead.<br>The state gives the contacts. It does not send the warning.</div><div style="font-size:24px;color:#4e564a">Source: Chile's Ministry of Agriculture, Law 21.489. This demo covers Uruguay, not Chile.</div></div>${bar(T.need)}</body>`;

const b = await chromium.launch({ executablePath: process.env.CHROME || "/run/current-system/sw/bin/google-chrome-stable" });
const p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
const shot = (n) => p.screenshot({ path: path.join(dir, `${n}.png`) });
await p.setContent(arch); await shot("arch");
await p.setContent(need); await shot("need");
await p.goto("https://ada-bees.vercel.app/", { waitUntil: "load" });
await p.waitForTimeout(1500);
const Z = 1.45;
await p.evaluate(([h, z]) => { document.documentElement.style.zoom = z; const d = document.createElement("div"); d.id = "cap"; d.innerHTML = h; document.body.append(d); }, [bar(T.ada1, Z), Z]);
await shot("ada1");
await p.evaluate((h) => { document.getElementById("cap").innerHTML = h; }, bar(T.ada2, Z));
await shot("ada2");
await b.close();

// [source, from, to] keeps the recording; [still, seconds, caption] is a slide
const plan = [["rec", 0, 58.7], ["arch", 8, T.arch], ["ada1", 5, T.ada1], ["ada2", 8.5, T.ada2], ["rec", 72.2, 88.75], ["need", 7, T.need], ["rec", 88.75, 94.76]];
const stills = plan.filter((x) => x[0] !== "rec");
const args = ["-v", "error", "-y", "-i", IN, ...stills.flatMap(([n, s]) => ["-loop", "1", "-framerate", "30", "-t", String(s), "-i", path.join(dir, `${n}.png`)])];
let k = 0;
const parts = plan.map((x, i) => (x[0] === "rec" ? `[0:v]trim=${x[1]}:${x[2]},setpts=PTS-STARTPTS,format=yuv420p,setsar=1[v${i}]` : `[${++k}:v]format=yuv420p,setsar=1[v${i}]`));
execFileSync("ffmpeg", [...args, "-filter_complex", `${parts.join(";")};${plan.map((_, i) => `[v${i}]`).join("")}concat=n=${plan.length}:v=1[v]`, "-map", "[v]", "-r", "30", "-c:v", "libx264", "-crf", "18", "-preset", "fast", "-pix_fmt", "yuv420p", "-movflags", "+faststart", OUT]);

const rec = [[0, 7, "Spray while bees are flying, and you can kill them. So farmers are asked to warn beekeepers nearby."], [7, 13, "But a beekeeper may not want to share the exact spot. Here, nobody has to."], [13, 20.1, "I say it in my own words."], [20.1, 29.7, "Three beekeepers, three websites. I allow each request and see what is sent."], [29.7, 38.2, "No common time. Ada says: after sunset. I must finish by eight."], [38.2, 43.7, "I let the assistant ask Ada for an exception."], [43.7, 51.7, "Ada offers two. One needs five days. The other is before sunrise."], [51.7, 58.7, "The assistant picks the one that fits my day. Code checks it against Ada's own rules."], [72.2, 77.2, "I leave a notice. This is everything Ada will see."], [77.2, 82.75, "In this demo the notice stays in the browser. Nobody is messaged."], [82.75, 88.75, "Any beekeeper can make a site like this here. The spot never leaves the page."], [88.75, 94.76, "Before You Spray. Ask the beekeepers, without asking where the bees are."]];
let at = 0;
const caps = [];
for (const x of plan) {
  if (x[0] === "rec") { for (const [a, z, t] of rec) if (a >= x[1] - 0.01 && z <= x[2] + 0.01) caps.push([at + a - x[1], at + z - x[1], t]); at += x[2] - x[1]; }
  else { caps.push([at, at + x[1], x[2]]); at += x[1]; }
}
const ts = (s) => new Date(Math.round(s * 1000)).toISOString().slice(11, 23).replace(".", ",");
writeFileSync(path.join(path.dirname(OUT), "captions.srt"), caps.map(([a, z, t], i) => `${i + 1}\n${ts(a)} --> ${ts(z - 0.05)}\n${t}\n`).join("\n"));
for (const c of caps) console.log(c[0].toFixed(1), c[2]);
execFileSync("cp", [path.join(dir, "arch.png"), path.join(path.dirname(OUT), "06-architecture.png")]);
execFileSync("cp", [path.join(dir, "ada1.png"), path.join(path.dirname(OUT), "04-ada-site.png")]);
rmSync(dir, { recursive: true });
