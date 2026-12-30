// One real conversation on the real pages, photographed at 2880x1620 for the film.
// The pages are served from this folder under their real addresses, so it also works before a deploy.
// Usage: MODEL_KEY=... node scripts/film/capture.mjs <out dir>
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { openChat } from "../../eval/chat_driver.mjs";

const OUT = process.argv[2]; mkdirSync(OUT, { recursive: true });
const HOSTS = { "before-you-spray.vercel.app": "field", "ada-bees.vercel.app": "ada", "tomas-bees.vercel.app": "tomas", "june-bees.vercel.app": "june" };
const TYPES = { html: "text/html", js: "text/javascript", mjs: "text/javascript", css: "text/css", json: "application/json", woff2: "font/woff2", svg: "image/svg+xml", ico: "image/x-icon" };
const local = async (context) => context.route(/https:\/\/[a-z-]+\.vercel\.app\//, (route) => {
  const u = new URL(route.request().url()), dir = HOSTS[u.host], f = dir && path.join("sites", dir, u.pathname === "/" ? "index.html" : u.pathname);
  if (!f || !existsSync(f)) return route.fulfill({ status: 404, body: "" });
  return route.fulfill({ status: 200, headers: { "content-type": TYPES[f.split(".").pop()] || "application/octet-stream", "access-control-allow-origin": "*" }, body: readFileSync(f) });
});
let page, cards = 0;
const shot = (n) => page.screenshot({ path: `${OUT}/${n}.png` });
const chat = await openChat({
  viewport: { width: 1440, height: 810 }, contextOptions: { deviceScaleFactor: 2 }, onContext: local,
  beforeAllow: async (p) => { page = p; await p.waitForTimeout(250); await shot(`card${++cards}`); },
});
page = chat.page;
const { say, stats, browser, context } = chat;
await page.locator("#ns-msgs").waitFor({ timeout: 20000 });
await page.addStyleTag({ content: "html{scroll-behavior:auto!important} .chat-panel>h2{font-size:40px} #agent-app .ns-chat{height:470px;max-height:470px;min-height:0} #agent-app #ns-msgs>details{display:none}" });
await page.evaluate(() => { document.querySelectorAll("#agent-app details").forEach((d) => d.removeAttribute("open")); const y = document.querySelector(".desk").getBoundingClientRect().top + scrollY + 76; scrollTo(0, y); window.__y = y; });
const back = () => page.evaluate(() => { scrollTo(0, window.__y); const m = document.querySelector("#ns-msgs"); m.scrollTop = m.scrollHeight; });
const day = await page.evaluate(async () => { const { FieldApp, prettyDate } = await import("./app.js"); return prettyDate(FieldApp.page.plan.date).split(" ")[0]; });
const first = `I want to spray on ${day} at 2 pm for an hour. The sprayer goes back at 8 pm. I can start before dawn.`;
await back(); await shot("type00");
for (let i = 4, n = 1; i <= first.length + 3; i += 4, n++) { await page.locator("#ns-input").fill(first.slice(0, i)); await page.locator("#ns-input").evaluate((e) => { e.scrollLeft = 9999; }); await shot(`type${String(n).padStart(2, "0")}`); }
const steps = [];
const log = (who, r) => { steps.push({ who: "farmer", text: who }); for (const c of r.cards) steps.push({ who: "card", text: c.split("\n").filter((l) => l.trim() && !/^(Allow|Always allow|Decline)$/.test(l) && !/tokens/.test(l)).join("\n").replace(/^🔗\s*/u, "") + "\n✓ Allowed" }); steps.push({ who: "assistant", text: r.reply }, { who: "page", text: r.banner }); };
const a = await say(first); log(first, a); await back(); await page.waitForTimeout(700); await shot("none");
await page.locator("#ns-input").fill("Yes, please ask Ada."); await shot("yes");
const b = await say("Yes, please ask Ada."); log("Yes, please ask Ada.", b);
const ok = /Time found/.test(b.banner);
console.log(JSON.stringify({ ok, calls: stats.calls, leaks: stats.keyLeaks, steps }, null, 1));
if (!ok) { await browser.close(); process.exit(1); }
writeFileSync(`${OUT}/run.json`, JSON.stringify({ date: new Date().toISOString().slice(0, 10), model: stats.model, steps }, null, 2) + "\n");
await back();
// The sky turns to the agreed hour. Frame by frame, so the film can play it smoothly.
await page.evaluate(async () => { const { App } = await import("./app.js"); const d = App.page.day; d.running = true; d.tick = () => {}; window.__d = d; });
for (let i = 0; i <= 60; i++) { const k = i / 60, e = k * k * (3 - 2 * k); await page.evaluate(([h, t]) => { __d.hour = h; __d.draw(t); }, [14 + e * (4.87 - 14), 4000 + i * 33.3]); await shot(`sky${String(i).padStart(2, "0")}`); }
await page.evaluate(() => { document.querySelector("#who-sees-what").scrollIntoView(); }); await page.waitForTimeout(300); await shot("map");
const url = await page.evaluate(async () => { const { App } = await import("./app.js"); let u; const o = window.open; window.open = (x) => { u = x; }; App.page.openNoticeWindow(App.page.config.partners[0], App.page.lastResult.nearestWindow); window.open = o; return u; });
await page.goto("https://ada-bees.vercel.app/"); await page.waitForTimeout(1200); await shot("ada");
await page.goto(url); await page.getByRole("button", { name: "Save notice" }).waitFor(); await shot("notice");
await page.getByRole("button", { name: "Save notice" }).click(); await page.goto("https://ada-bees.vercel.app/notices.html"); await page.waitForTimeout(1000); await shot("saved");
// What happens when one beekeeper is not asked: the page without AI, Tomas declined.
await page.goto("https://before-you-spray.vercel.app/"); await page.locator(".partner-card").first().waitFor(); await page.waitForTimeout(1500);
for (const [id, b2] of [["ada", "allow"], ["june", "allow"], ["tomas", "decline"]]) { await page.locator(`.partner-card[data-partner-id="${id}"] .btn-${b2}`).click(); await page.waitForTimeout(500); }
await page.addStyleTag({ content: "html{scroll-behavior:auto!important} .chat-panel>h2{font-size:40px}" });
await page.evaluate(() => { document.querySelectorAll("#agent-app details").forEach((d) => d.removeAttribute("open")); scrollTo(0, document.querySelector(".desk").getBoundingClientRect().top + scrollY + 76); }); await page.waitForTimeout(900); await shot("declined");
await browser.close();
