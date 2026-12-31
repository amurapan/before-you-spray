// Drives the real farmer page and its chat with a real model.
// The page only ever sees a dummy key: this process adds MODEL_KEY to each model request.
// Free tiers make us wait on 429. That waiting is taken off the page's clock and reported separately.
import { chromium } from "playwright-core";

export async function openChat({
  url = process.env.FIELD_URL || "https://before-you-spray.vercel.app/",
  model = process.env.MODEL || "openai/gpt-oss-120b",
  base = process.env.MODEL_BASE || "https://api.groq.com/openai/v1",
  viewport = { width: 1440, height: 1000 },
  contextOptions = {},
  beforeAllow = async () => {},
  onContext = async () => {},
  blank = () => false, // return true to replace this model answer with an empty one
} = {}) {
  const key = process.env.MODEL_KEY;
  if (!key) throw new Error("Set MODEL_KEY.");
  const browser = await chromium.launch({ executablePath: process.env.CHROME || "/run/current-system/sw/bin/google-chrome-stable" });
  const context = await browser.newContext({ viewport, ...contextOptions });
  await onContext(context);
  const page = await context.newPage();
  const startedAt = Date.now();
  const stats = { model, calls: 0, waitedSec: 0, tokens: 0, tools: [], keyLeaks: 0, providerErrors: [] };
  await page.addInitScript(() => {
    window.__skew = 0;
    const now = Date.now.bind(Date);
    const perf = performance.now.bind(performance);
    Date.now = () => now() - window.__skew;
    performance.now = () => perf() - window.__skew;
  });
  page.on("request", (r) => {
    if (!r.url().startsWith(base) && /dummy_key/.test(r.headers().authorization || "")) stats.keyLeaks++;
  });
  const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
  await page.route(`${base}/**`, async (route) => {
    const req = route.request();
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    if (req.method() === "GET") return route.fulfill({ status: 200, headers: { ...cors, "content-type": "application/json" }, body: JSON.stringify({ object: "list", data: [{ id: model, object: "model" }] }) });
    stats.calls++;
    if (blank(JSON.parse(req.postData()))) {
      stats.blanked = (stats.blanked || 0) + 1;
      const part = (delta, fin) => `data: ${JSON.stringify({ id: "blank", object: "chat.completion.chunk", created: 1, model, choices: [{ index: 0, delta, finish_reason: fin }] })}\n\n`;
      return route.fulfill({ status: 200, headers: { ...cors, "content-type": "text/event-stream" }, body: `${part({ role: "assistant", content: "" }, null)}${part({}, "stop")}data: [DONE]\n\n` });
    }
    for (let tries = 0; ; tries++) {
      const res = await fetch(req.url(), { method: "POST", headers: { authorization: `Bearer ${key}`, "content-type": "application/json" }, body: req.postData() });
      const body = await res.text();
      const wait = Number(res.headers.get("retry-after") || 8) + 0.5;
      if (res.status === 429 && tries < 12 && wait < 90) {
        const t = Date.now();
        await new Promise((r) => setTimeout(r, wait * 1000));
        await page.evaluate((ms) => { window.__skew += ms; }, Date.now() - t).catch(() => {});
        stats.waitedSec += wait;
        continue;
      }
      if (!res.ok) stats.providerErrors.push(res.status);
      for (const m of body.matchAll(/"name":"([a-z_]+)"/gi)) stats.tools.push(m[1]);
      stats.tokens += Number(body.match(/"total_tokens":(\d+)/)?.[1] || 0);
      return route.fulfill({ status: res.status, headers: { ...cors, "content-type": res.headers.get("content-type") || "application/json" }, body }).catch(() => {});
    }
  });
  await page.goto(url, { waitUntil: "load" });
  const app = page.locator("#agent-app");
  await page.locator("#ns-key").fill("gsk_dummy_key_for_test_only_0000000000000000000000000000");
  await page.waitForTimeout(700);
  await page.locator("#ns-model").evaluate((el) => { for (let d = el.closest("details"); d; d = d.parentElement?.closest("details")) d.open = true; });
  await page.locator("#ns-model").fill(model);
  await page.locator("#ns-router").fill(base);
  await app.getByRole("button", { name: "Save and start" }).click();
  await page.waitForTimeout(1000);

  /** Send one message, allow every permission card, and wait for the answer. `until` can stop early. */
  async function say(text, { until = async () => false, maxSec = 600 } = {}) {
    const started = Date.now();
    const before = { calls: stats.calls, waited: stats.waitedSec };
    const cards = [];
    await page.locator("#ns-input").fill(text);
    await app.getByRole("button", { name: "Send", exact: true }).click();
    let idle = 0;
    while (Date.now() - started < maxSec * 1000) {
      if (await until()) break;
      const allow = app.getByRole("button", { name: "Allow", exact: true });
      if (await allow.count()) {
        cards.push(await page.locator("#ns-msgs .ns-consent").last().innerText());
        await beforeAllow(page);
        await allow.first().click().catch(() => {});
        idle = 0;
      }
      const ready = await app.getByRole("button", { name: "Send", exact: true }).isVisible().catch(() => false);
      idle = ready && Date.now() - started > 2500 ? idle + 1 : 0;
      if (idle >= 5) break;
      await page.waitForTimeout(350);
    }
    const waited = stats.waitedSec - before.waited;
    return {
      farmer: text,
      cards,
      reply: (await page.locator("#ns-msgs .ns-msg.bot").allInnerTexts()).at(-1),
      calls: stats.calls - before.calls,
      waitedFor429Sec: Math.round(waited),
      workingSec: Math.round((Date.now() - started) / 1000 - waited),
      banner: (await page.locator("#overall-banner").innerText()).replace(/\s+/g, " "),
    };
  }
  return { page, context, browser, stats, say, startedAt };
}
