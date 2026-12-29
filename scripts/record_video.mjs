// Records the submission video in one real run on one set of data. Only waiting is cut out.
// Also saves that same conversation as sites/field/recorded-run.json for visitors without a key.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { openChat } from "../eval/chat_driver.mjs";

const OUT = process.env.OUT || "submission/screen.mp4";
const SHOTS = path.dirname(OUT);
const dir = mkdtempSync(path.join(tmpdir(), "bys-"));
const size = { width: 1920, height: 1080 };
const BAR = 118;
const ZOOM = 1.3;
mkdirSync(SHOTS, { recursive: true });

const chat = await openChat({ viewport: size, contextOptions: { recordVideo: { dir, size } }, beforeAllow: onCard });
const { page, context, browser, stats, say } = chat;
const cuts = []; // [from, to, caption] in page-video seconds, kept in the final cut
const steps = [];
const videoStart = chat.startedAt; // the recording begins when the page is created

async function dress(p, zoom = ZOOM) {
  await p.evaluate(([bar, z]) => {
    document.documentElement.style.zoom = z;
    const c = document.createElement("div");
    c.id = "cap";
    c.style.cssText = `position:fixed;left:0;right:0;bottom:0;height:${bar / z}px;background:#17201a;color:#fff;display:flex;align-items:center;justify-content:center;text-align:center;font:600 ${36 / z}px/1.25 system-ui,sans-serif;padding:0 ${60 / z}px;z-index:2147483647`;
    document.body.appendChild(c);
    document.body.style.paddingBottom = `${bar / z}px`;
  }, [BAR, zoom]);
}
const now = () => (Date.now() - videoStart) / 1000;
async function cap(p, text) { await p.evaluate((t) => { document.getElementById("cap").textContent = t; }, text); }
async function hold(p, text, sec) {
  await cap(p, text);
  await p.waitForTimeout(150);
  const from = now();
  await p.waitForTimeout(sec * 1000);
  cuts.push({ from, to: now(), text });
}
async function slide(p, html) {
  await p.evaluate(([h, bar, z]) => {
    let s = document.getElementById("slide");
    if (!h) return s?.remove();
    if (!s) { s = document.createElement("div"); s.id = "slide"; document.body.appendChild(s); }
    s.style.cssText = `position:fixed;inset:0 0 ${bar / z}px 0;background:#f5f0e4;z-index:2147483646;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:28px;color:#1a211b;text-align:center`;
    s.innerHTML = h;
  }, [html, BAR, ZOOM]);
}
const top = (p, y) => p.evaluate((v) => window.scrollTo(0, v), y);

let cardNo = 0;
async function onCard(p) {
  cardNo++;
  await p.locator("#ns-msgs .ns-consent").last().scrollIntoViewIfNeeded();
  if (cardNo <= 3) await hold(p, "Three beekeepers, three websites. I allow each request and see what is sent.", [5.2, 2.2, 2.2][cardNo - 1]);
  else await hold(p, "I let the assistant ask Ada for an exception.", 4.2);
}

await page.evaluate(() => document.querySelector("#agent-app details")?.removeAttribute("open"));
await dress(page);

const box = (name, rule, color) => `<div style="border:3px solid ${color};border-radius:6px;padding:16px 22px;background:#fffdf7;min-width:235px"><b style="font:700 27px Georgia,serif;color:${color}">${name}</b><div style="font-size:18px;margin-top:4px">${rule}</div></div>`;
await slide(page, `<div style="font:700 52px/1.15 Georgia,serif;color:#1f4531;max-width:1050px">Spray while bees are flying,<br>and you can kill them.</div>`);
await hold(page, "Spray while bees are flying, and you can kill them. So farmers are asked to warn beekeepers nearby.", 7);
await slide(page, `<div style="font:700 34px Georgia,serif;color:#1f4531">One farmer. Three beekeepers. Four separate websites.</div><div style="display:flex;gap:22px">${box("Ada", "her site, her rule", "#8a5210")}${box("Tomas", "his site, his rule", "#264e3d")}${box("June", "her site, her rule", "#7a3b24")}</div><div style="font-size:23px">Nobody has to say where the hives are.</div>`);
await hold(page, "But a beekeeper may not want to share the exact spot. Here, nobody has to.", 6);
await slide(page, null);

const day = await page.evaluate(async () => {
  const { FieldApp, prettyDate } = await import("./app.js");
  return prettyDate(FieldApp.page.plan.date).split(" ")[0];
});
const first = `I want to spray on ${day} at 2 pm for an hour. The sprayer goes back at 8 pm. I can start before dawn.`;
await page.locator("#assistant").scrollIntoViewIfNeeded();
await top(page, 262);
await cap(page, "I say it in my own words.");
let from = now();
await page.locator("#ns-input").pressSequentially(first, { delay: 48 });
await page.waitForTimeout(1200);
cuts.push({ from, to: now(), text: "I say it in my own words." });
const a = await say(first);
steps.push({ who: "farmer", text: first });
for (const c of a.cards) steps.push({ who: "card", text: c.split("\n").filter((l) => l.trim() && !/^(Allow|Always allow|Decline)$/.test(l) && !/tokens/.test(l)).join("\n").replace(/^🔗\s*/u, "") + "\n✓ Allowed" });
steps.push({ who: "assistant", text: a.reply }, { who: "page", text: a.banner });
await top(page, 262);
await page.locator("#ns-msgs").evaluate((el) => { el.scrollTop = el.scrollHeight; });
await hold(page, "No common time. Ada says: after sunset. I must finish by eight.", 8.5);
await page.screenshot({ path: `${SHOTS}/02-no-common-time.png` });

const second = "Yes, please ask Ada.";
await cap(page, "I let the assistant ask Ada for an exception.");
from = now();
await page.locator("#ns-input").pressSequentially(second, { delay: 60 });
cuts.push({ from, to: now(), text: "I let the assistant ask Ada for an exception." });
const b = await say(second);
steps.push({ who: "farmer", text: second });
for (const c of b.cards) steps.push({ who: "card", text: c.split("\n").filter((l) => l.trim() && !/^(Allow|Always allow|Decline)$/.test(l) && !/tokens/.test(l)).join("\n").replace(/^🔗\s*/u, "") + "\n✓ Allowed" });
steps.push({ who: "assistant", text: b.reply }, { who: "page", text: b.banner });
await top(page, 262);
await page.locator("#ns-msgs").evaluate((el) => { el.scrollTop = el.scrollHeight; });
await hold(page, "Ada offers two. One needs five days. The other is before sunrise.", 8);
await hold(page, "The assistant picks the one that fits my day. Code checks it against Ada's own rules.", 7);
await page.screenshot({ path: `${SHOTS}/03-time-found.png` });

const ok = /TIME FOUND/.test(b.banner);
if (!ok) {
  console.log(JSON.stringify({ ok, steps }, null, 1));
  await browser.close();
  process.exit(1); // a failed run never replaces the saved conversation
}
writeFileSync("sites/field/recorded-run.json", JSON.stringify({ date: new Date().toISOString().slice(0, 10), model: stats.model, steps }, null, 2) + "\n");

// Ada's site opens from the farmer's own button. It is shown in the same tab so one recording holds it all.
const adaUrl = await page.evaluate(async () => {
  const { FieldApp } = await import("./app.js");
  const app = FieldApp.page;
  let url = "";
  const open = window.open;
  window.open = (u) => { url = u; return null; };
  app.openNoticeWindow(app.config.partners[0], app.lastResult.nearestWindow);
  window.open = open;
  return url;
});
const home = page.url();
const ada = new URL(adaUrl).origin;
await page.goto(`${ada}/`, { waitUntil: "load" });
await page.waitForTimeout(1200);
await dress(page, 1.45);
await hold(page, "This is Ada's own site. Nine squares, no pin.", 5);
await page.screenshot({ path: `${SHOTS}/04-ada-site.png` });
await hold(page, "I could read anything on her site. So the exact spot is not there at all.", 8.5);
await page.goto(adaUrl, { waitUntil: "load" });
await page.getByRole("button", { name: "Save notice" }).waitFor();
await dress(page, 1.6);
await hold(page, "I leave a notice. This is everything Ada will see.", 5);
await page.getByRole("button", { name: "Save notice" }).click();
await page.goto(`${ada}/notices.html`, { waitUntil: "load" });
await page.waitForTimeout(1000);
await dress(page, 1.6);
await hold(page, "In this demo the notice stays in the browser. Nobody is messaged.", 5.5);
await page.screenshot({ path: `${SHOTS}/05-notice.png` });
await page.goto(`${home.split("#")[0]}?make=1`, { waitUntil: "load" });
await page.waitForTimeout(1500);
await dress(page);
await page.locator("#make-site").evaluate((el) => { document.body.style.paddingBottom = "900px"; el.scrollIntoView({ block: "start" }); });
await hold(page, "Any beekeeper can make a site like this here. The spot never leaves the page.", 6);
await slide(page, `<div style="font:700 74px Georgia,serif;color:#1f4531">Before You Spray</div><div style="font:600 31px Georgia,serif;color:#9a6212">Ask the beekeepers. Without asking where the bees are.</div><div style="font-size:20px">before-you-spray.vercel.app</div><div style="font-size:16px">Fictional beekeepers, real forecast. The product label and local law come first.</div>`);
await hold(page, "Before You Spray. Ask the beekeepers, without asking where the bees are.", 6);

const video = page.video();
await context.close();
await browser.close();
const src = await video.path();
const total = cuts.reduce((s, c) => s + c.to - c.from, 0);
const filter = cuts.map((c, i) => `[0:v]trim=${c.from.toFixed(2)}:${c.to.toFixed(2)},setpts=PTS-STARTPTS[v${i}]`).join(";") + `;${cuts.map((_, i) => `[v${i}]`).join("")}concat=n=${cuts.length}:v=1[v]`;
execFileSync("ffmpeg", ["-v", "error", "-y", "-i", src, "-filter_complex", filter, "-map", "[v]", "-r", "30", "-c:v", "libx264", "-crf", "18", "-preset", "fast", "-pix_fmt", "yuv420p", "-movflags", "+faststart", OUT]);
let at = 0;
const merged = [];
for (const c of cuts) {
  const d = c.to - c.from;
  if (merged.at(-1)?.text === c.text) merged.at(-1).to += d;
  else merged.push({ from: at, to: at + d, text: c.text });
  at += d;
}
const ts = (x) => new Date(Math.round(x * 1000)).toISOString().slice(11, 23).replace(".", ",");
writeFileSync(`${SHOTS}/captions.srt`, merged.map((c, i) => `${i + 1}\n${ts(c.from)} --> ${ts(c.to - 0.05)}\n${c.text}\n`).join("\n"));
rmSync(dir, { recursive: true, force: true });
console.log(JSON.stringify({ ok, seconds: total.toFixed(1), first: { calls: a.calls, workingSec: a.workingSec }, second: { calls: b.calls, workingSec: b.workingSec }, keyLeaks: stats.keyLeaks }, null, 1));
for (const m of merged) console.log(m.from.toFixed(1), m.text);
