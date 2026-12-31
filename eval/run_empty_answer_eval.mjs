// Ada's agent goes silent when it is asked for an exception. Does the farmer still get the right time?
// The farmer's model is real. Only the last answer of Ada's agent is replaced with an empty one.
// Pick a DAY with calm, dry weather before dawn, or the right answer is "no time".
// LOCAL=1 serves this folder under the real addresses. Usage: MODEL_KEY=... node eval/run_empty_answer_eval.mjs
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { openChat } from "./chat_driver.mjs";

const HOSTS = { "before-you-spray.vercel.app": "field", "ada-bees.vercel.app": "ada", "tomas-bees.vercel.app": "tomas", "june-bees.vercel.app": "june" };
const TYPES = { html: "text/html", js: "text/javascript", mjs: "text/javascript", css: "text/css", json: "application/json", woff2: "font/woff2" };
const local = (context) => context.route(/https:\/\/[a-z-]+\.vercel\.app\//, (route) => {
  const u = new URL(route.request().url()), f = path.join("sites", HOSTS[u.host] || "none", u.pathname === "/" ? "index.html" : u.pathname);
  if (!existsSync(f)) return route.fulfill({ status: 404, body: "" });
  return route.fulfill({ status: 200, headers: { "content-type": TYPES[f.split(".").pop()] || "application/octet-stream", "access-control-allow-origin": "*" }, body: readFileSync(f) });
});
const silent = (body) => (body.tools || []).some((t) => t.function.name === "website_ask_exception") && body.messages.at(-1).role === "tool" && JSON.stringify(body.messages).includes("Can you make an exception?");
const chat = await openChat({ blank: silent, ...(process.env.LOCAL ? { onContext: local } : {}) });
await chat.page.locator("#ns-msgs").waitFor({ timeout: 20000 });
const a = await chat.say(`I want to spray ${process.env.DAY || "in 3 days"} at 2 pm for an hour. The sprayer goes back at 8 pm. I can start before dawn.`);
const b = await chat.say("Yes, please ask Ada.");
const out = { date: new Date().toISOString(), model: chat.stats.model, blankedAnswers: chat.stats.blanked || 0, ok: /Time found/.test(b.banner) && (chat.stats.blanked || 0) > 0, cardsInSecondTurn: b.cards.length, tools: chat.stats.tools, calls: chat.stats.calls, providerErrors: chat.stats.providerErrors, first: { reply: a.reply, banner: a.banner }, second: { reply: b.reply, banner: b.banner } };
writeFileSync("eval/results/empty_answer_eval.json", JSON.stringify(out, null, 2) + "\n");
console.log(JSON.stringify(out, null, 1));
await chat.browser.close();
