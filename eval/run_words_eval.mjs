// Do the farmer's own words become the right limits? One model call per phrase (SET=words tunes, SET=words_heldout reports).
import { readFileSync, writeFileSync } from "node:fs";
import { openChat } from "./chat_driver.mjs";

const { cases, note } = JSON.parse(readFileSync(`eval/${process.env.SET || "words_heldout"}.json`, "utf8"));
const results = [];
for (const c of cases) {
  const chat = await openChat();
  const plan = () => chat.page.evaluate(async () => {
    const { FieldApp } = await import("./app.js");
    const { formatLocalDate } = await import("./lib/windows.mjs");
    const p = FieldApp.page.plan;
    const today = formatLocalDate(Date.now(), FieldApp.page.config.timezone);
    return { inDays: Math.round((Date.parse(p.date) - Date.parse(today)) / 864e5), start: p.start, durationMin: p.durationMin, cell: p.cell, ...p.limits };
  });
  const done = () => chat.stats.tools.includes("website_set_plan");
  await chat.say(c.say, { until: async () => done() || chat.stats.providerErrors.length > 0, maxSec: 200 });
  await chat.page.waitForTimeout(1200);
  const got = await plan();
  const wrong = Object.entries(c.expect).filter(([k, v]) => got[k] !== v).map(([k, v]) => `${k}: expected ${v}, got ${got[k]}`);
  const outcome = done() ? (wrong.length ? "wrong" : "right") : chat.stats.providerErrors.length ? "provider_error" : "no_plan";
  results.push({ id: c.id, outcome, wrong, got });
  console.log(c.id, outcome, wrong.join("; "));
  await chat.browser.close();
}
const count = (o) => results.filter((r) => r.outcome === o).length;
writeFileSync(`eval/results/${process.env.SET || "words_heldout"}_eval.json`, JSON.stringify({
  date: new Date().toISOString(), model: process.env.MODEL || "openai/gpt-oss-120b", note,
  total: results.length, right: count("right"), wrong: count("wrong"), noPlan: count("no_plan"), providerError: count("provider_error"), results,
}, null, 2) + "\n");
