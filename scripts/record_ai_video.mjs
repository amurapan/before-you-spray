// Records submission/screen.mp4 (1920x1080, 1:45, bottom subtitle bar, NO AI voice)
// showing REAL LIVE AI CHAT against production sites with openai/gpt-oss-120b.
// Dummy key in browser; real GROQ_API_KEY injected only at Playwright network route.
// Settings/key panel is explicitly collapsed & scrolled out of frame for every shot.

import { chromium } from "playwright-core";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

const FIELD_URL = "https://before-you-spray.vercel.app/";
const ADA_URL = "https://ada-bees.vercel.app/";
const SUB_DIR = path.resolve("submission");
const TMP_DIR = "/tmp/bys_ai_recording";
const CHROME = process.env.CHROME || "/run/current-system/sw/bin/google-chrome-stable";
const DUMMY_KEY = "gsk_dummy_key_for_video_only_0000000000000000000000000000";

function loadApiKey() {
  if (process.env.GROQ_API_KEY) return process.env.GROQ_API_KEY.trim();
  const envFile = process.env.ENV_FILE || "";
  if (envFile && existsSync(envFile)) {
    const txt = readFileSync(envFile, "utf8");
    const m = txt.match(/^GROQ_API_KEY=["']?([^"'\r\n]+)/m);
    if (m) return m[1].trim();
  }
  throw new Error("Set GROQ_API_KEY or ENV_FILE.");
}

mkdirSync(SUB_DIR, { recursive: true });
rmSync(TMP_DIR, { recursive: true, force: true });
mkdirSync(TMP_DIR, { recursive: true });

// Exact 10-slot storyboard matching submission/VOICE_SCRIPT.md (105s total)
const SUBTITLES = [
  { start: 0, end: 10, text: "Before spraying a field, farmers warn nearby beekeepers — but many keep hive locations private." },
  { start: 10, end: 18, text: "Here, a farmer types a simple request into the AI chat: spray tomorrow at two." },
  { start: 18, end: 35, text: "Consent cards show only a 5 km cell, date, and time before each call. [Waiting time cut]" },
  { start: 35, end: 48, text: "Each site answers from its own rules: Ada after sunset, Tomas 24h notice, June not affected." },
  { start: 48, end: 60, text: "Code intersects rules with live Open-Meteo wind data — zoomed map and ribbon show the common window." },
  { start: 60, end: 68, text: "The AI chat returns one short reply, verified against each site's public terms.json. [Waiting time cut]" },
  { start: 68, end: 82, text: "Partner code runs in your browser, so Ada's site stores only nine coarse cells — zero coordinates." },
  { start: 82, end: 92, text: "After confirming on Ada's own page, only a notice code returns. Demo notices stay in this browser." },
  { start: 92, end: 100, text: "Any beekeeper can generate a conformant site ZIP locally without uploading hive coordinates." },
  { start: 100, end: 105, text: "Before You Spray. The product label and local law come first." },
];

async function run() {
  const apiKey = loadApiKey();
  const browser = await chromium.launch({
    executablePath: CHROME,
    headless: true,
    args: ["--no-sandbox", "--disable-gpu"],
  });

  try {
    const ctx = await browser.newContext({ viewport: { width: 1920, height: 990 } });
    const page = await ctx.newPage();

    await page.route("https://api.groq.com/**", async (route) => {
      const req = route.request();
      if (req.method() === "OPTIONS") {
        return route.fulfill({
          status: 204,
          headers: {
            "access-control-allow-origin": "*",
            "access-control-allow-headers": "*",
            "access-control-allow-methods": "GET, POST, OPTIONS",
          },
        });
      }
      if (req.method() === "GET") {
        const r = await fetch(req.url(), { headers: { authorization: `Bearer ${apiKey}` } });
        return route.fulfill({
          status: r.status,
          headers: { "access-control-allow-origin": "*", "content-type": "application/json" },
          body: await r.text(),
        });
      }
      const bodyText = req.postData() || "{}";
      for (let attempt = 0; attempt < 7; attempt++) {
        const r = await fetch(req.url(), {
          method: "POST",
          headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
          body: bodyText,
        });
        const text = await r.text();
        if (r.status === 429 && attempt < 6) {
          const w = Math.min(30, Number(r.headers.get("retry-after") || 10) + 1);
          console.log(`429 — waiting ${w}s`);
          await new Promise((res) => setTimeout(res, w * 1000));
          continue;
        }
        return route.fulfill({
          status: r.status,
          headers: {
            "access-control-allow-origin": "*",
            "content-type": r.headers.get("content-type") || "application/json",
          },
          body: text,
        });
      }
    });

    const shot = (name) => path.join(TMP_DIR, name);

    // 1. Hero (0:00–0:10) — zoomed map right next to headline!
    await page.goto(FIELD_URL, { waitUntil: "networkidle" });
    await page.waitForTimeout(1800);
    await page.screenshot({ path: shot("s01_hero.png") });
    await page.screenshot({ path: path.join(SUB_DIR, "readme-hero.png") });
    await page.screenshot({ path: path.join(SUB_DIR, "01-hero-consent.png") });

    // Configure dummy key + Groq model, then COLLAPSE & HIDE settings slot so no key field ever appears in frame!
    const app = page.locator("#agent-app");
    if (!(await app.locator("#ns-key").isVisible())) {
      await app.locator("summary", { hasText: /AI model settings/i }).first().click();
    }
    await app.locator("#ns-key").fill(DUMMY_KEY);
    if (!(await app.locator("#ns-router").isVisible())) {
      await app.locator("summary", { hasText: /Advanced settings/i }).first().click();
    }
    await app.locator("#ns-router").fill("https://api.groq.com/openai/v1");
    await app.locator("#ns-model").fill("openai/gpt-oss-120b");
    await app.locator("#ns-apply").click();
    await page.waitForTimeout(800);
    // Hide the entire settings slot visually for recording so key/key field never appear on screen
    await page.evaluate(() => {
      const s = document.querySelector('#agent-app [data-ns-slot="settings"]');
      if (s) s.style.display = "none";
    });

    // 2. Farmer types prompt into AI chat (0:10–0:18)
    await page.locator("#assistant").scrollIntoViewIfNeeded();
    await app.locator("#ns-input").fill("I want to spray cell 21:32 tomorrow at 2 pm for 60 minutes. Ask all three beekeepers.");
    await page.waitForTimeout(300);
    await page.screenshot({ path: shot("s02_chat_input.png") });
    await app.locator("#ns-send").click();

    // 3. Wait for real consent card(s) & capture (0:18–0:35)
    let capturedConsent = false;
    const deadline = Date.now() + 210000;
    let lastChat = "";
    let lastChange = Date.now();
    while (Date.now() < deadline) {
      const cards = await app.locator(".ns-consent:not(.ns-resolved)").all();
      if (cards.length > 0 && !capturedConsent) {
        await page.waitForTimeout(300);
        await page.locator("#assistant").scrollIntoViewIfNeeded();
        await page.screenshot({ path: shot("s03_consent.png") });
        capturedConsent = true;
      }
      for (const card of cards) {
        const btn = card.locator("button", { hasText: /^Allow$/i }).first();
        if (await btn.count()) await btn.click().catch(() => {});
      }
      await page.waitForTimeout(600);
      const chatText = await app.locator('[data-ns-slot="chat"]').innerText().catch(() => "");
      if (chatText !== lastChat) {
        lastChat = chatText;
        lastChange = Date.now();
      }
      const pending = await app.locator(".ns-consent:not(.ns-resolved)").count().catch(() => 0);
      const sendEnabled = await app.locator("#ns-send").isEnabled().catch(() => false);
      const statusHidden = await app.locator("#ns-status").isHidden().catch(() => true);
      if (capturedConsent && pending === 0 && sendEnabled && statusHidden && Date.now() - lastChange > 3500) {
        break;
      }
      if (Date.now() - lastChange > 65000) break;
    }

    // Fallback: if model answered without consent card (rare), still grab screenshot cleanly
    if (!capturedConsent) {
      await page.screenshot({ path: shot("s03_consent.png") });
    }

    // 6. Capture FINAL AI chat reply (1:00–1:08)
    await page.locator("#assistant").scrollIntoViewIfNeeded();
    await page.evaluate(() => {
      const msgs = document.querySelector("#ns-msgs");
      if (msgs) msgs.scrollTop = msgs.scrollHeight;
    });
    await page.waitForTimeout(400);
    await page.screenshot({ path: shot("s06_chat_reply.png") });
    await page.screenshot({ path: path.join(SUB_DIR, "06-ai-chat.png") });

    // Ensure all 3 partner cards are populated on page for scenes 4 & 5
    for (const id of ["ada", "tomas", "june"]) {
      const pill = await page.locator(`.partner-card[data-partner-id="${id}"] .pill`).innerText().catch(() => "");
      if (/awaiting|unknown/i.test(pill)) {
        await page.locator(`.partner-card[data-partner-id="${id}"] .btn-allow`).click();
      }
    }
    await page.waitForTimeout(2000);

    // 4. Three beekeeper response cards (0:35–0:48)
    await page.locator("#consent-area").scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
    await page.screenshot({ path: shot("s04_responses.png") });

    // 5. Zoomed map + collapsed ribbon + BOTH 14:00 & 17:37–22:30 window visible (0:48–1:00)
    await page.locator(".workspace-grid").scrollIntoViewIfNeeded();
    await page.waitForTimeout(500);
    await page.screenshot({ path: shot("s05_map_ribbon.png") });
    await page.screenshot({ path: path.join(SUB_DIR, "02-ribbon-result.png") });

    // 7. Ada's Apiary: cells only, no pin (1:08–1:22)
    await page.goto(ADA_URL, { waitUntil: "networkidle" });
    await page.click("#bk-toggle-terms-json");
    await page.waitForTimeout(500);
    await page.screenshot({ path: shot("s07_ada_terms.png") });
    await page.screenshot({ path: path.join(SUB_DIR, "03-beekeeper-ada.png") });

    // 8. Notice saved on Ada's Notices page (1:22–1:32)
    await page.goto(`${ADA_URL}index.html?leave_notice=1&cell=21:32&date=2026-12-30&start=18:00&end=19:00&durationMin=60&requestId=DEMO-AI`, { waitUntil: "networkidle" });
    await page.click("button.bk-btn-primary");
    await page.waitForTimeout(500);
    await page.goto(`${ADA_URL}notices.html`, { waitUntil: "networkidle" });
    await page.waitForTimeout(400);
    await page.screenshot({ path: shot("s08_ada_notice.png") });
    await page.screenshot({ path: path.join(SUB_DIR, "04-notice-saved.png") });

    // 9. Make your own bee site (1:32–1:40)
    await page.goto(FIELD_URL, { waitUntil: "networkidle" });
    await page.locator("#make-site").scrollIntoViewIfNeeded();
    await page.fill("#gen-name", "Prairie Creek Bees");
    await page.fill("#gen-lat", "39.8824");
    await page.fill("#gen-lon", "-95.7341");
    await Promise.all([
      page.waitForEvent("download", { timeout: 20000 }).catch(() => null),
      page.click("#btn-gen-zip"),
    ]);
    await page.waitForTimeout(700);
    await page.screenshot({ path: shot("s09_generator.png") });
    await page.screenshot({ path: path.join(SUB_DIR, "05-generator.png") });

    // 10. Closing card (1:40–1:45)
    await page.setContent(`<!doctype html><html><body style="margin:0;width:1920px;height:990px;background:#f5f0e4;color:#1f4531;font-family:Georgia,serif;display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center;">
      <div style="font-family:monospace;font-size:22px;letter-spacing:.1em;text-transform:uppercase;color:#4e564a;margin-bottom:20px;">Open Agentic Web Challenge</div>
      <h1 style="font-size:96px;margin:0 0 18px;">Before You Spray</h1>
      <p style="font-size:40px;color:#9a6212;margin:0 0 36px;">Ask the beekeepers. Without asking where the bees are.</p>
      <div style="font-family:monospace;font-size:24px;color:#1f4531;border:2px solid #1f4531;background:#e3eee5;padding:12px 26px;">The product label and local law come first.</div>
      <p style="font-family:monospace;font-size:22px;color:#4e564a;margin-top:36px;">before-you-spray.vercel.app · ada-bees · tomas-bees · june-bees</p>
    </body></html>`);
    await page.screenshot({ path: shot("s10_closing.png") });
    await ctx.close();

    // Render crisp 1920x90 subtitle bars
    const subPage = await browser.newPage({ viewport: { width: 1920, height: 90 } });
    const subSegments = [];
    for (let i = 0; i < SUBTITLES.length; i++) {
      const s = SUBTITLES[i];
      const p = shot(`sub_${String(i).padStart(2, "0")}.png`);
      await subPage.setContent(`<!doctype html><html><body style="margin:0;width:1920px;height:90px;background:#1a211b;color:#f5f0e4;font-family:system-ui,sans-serif;font-size:28px;font-weight:600;display:flex;align-items:center;justify-content:center;text-align:center;padding:0 44px;box-sizing:border-box;border-top:3px solid #9a6212;">${s.text}</body></html>`);
      await subPage.screenshot({ path: p });
      subSegments.push({ path: p, dur: s.end - s.start });
    }
    await subPage.close();

    const scenes = [
      { path: shot("s01_hero.png"), dur: 10 },
      { path: shot("s02_chat_input.png"), dur: 8 },
      { path: shot("s03_consent.png"), dur: 17 },
      { path: shot("s04_responses.png"), dur: 13 },
      { path: shot("s05_map_ribbon.png"), dur: 12 },
      { path: shot("s06_chat_reply.png"), dur: 8 },
      { path: shot("s07_ada_terms.png"), dur: 14 },
      { path: shot("s08_ada_notice.png"), dur: 10 },
      { path: shot("s09_generator.png"), dur: 8 },
      { path: shot("s10_closing.png"), dur: 5 },
    ];

    const topConcat = path.join(TMP_DIR, "top.txt");
    const subConcat = path.join(TMP_DIR, "sub.txt");
    writeFileSync(topConcat, scenes.map((f) => `file '${f.path}'\nduration ${f.dur}`).join("\n") + `\nfile '${scenes[scenes.length - 1].path}'\n`);
    writeFileSync(subConcat, subSegments.map((s) => `file '${s.path}'\nduration ${s.dur}`).join("\n") + `\nfile '${subSegments[subSegments.length - 1].path}'\n`);

    const outMp4 = path.join(SUB_DIR, "screen.mp4");
    execFileSync("ffmpeg", [
      "-y",
      "-f", "concat", "-safe", "0", "-i", topConcat,
      "-f", "concat", "-safe", "0", "-i", subConcat,
      "-filter_complex", "[0:v][1:v]vstack=inputs=2,format=yuv420p",
      "-r", "15",
      "-c:v", "libx264",
      "-preset", "fast",
      "-crf", "23",
      "-t", "105",
      "-movflags", "+faststart",
      outMp4,
    ], { stdio: "inherit" });

    // Extract 5-second review frames + contact sheet
    const reviewDir = path.join(TMP_DIR, "review_frames");
    mkdirSync(reviewDir, { recursive: true });
    execFileSync("ffmpeg", ["-y", "-i", outMp4, "-vf", "fps=1/5", path.join(reviewDir, "frame_%02d.png")], { stdio: "ignore" });
    execFileSync("ffmpeg", ["-y", "-i", path.join(reviewDir, "frame_%02d.png"), "-vf", "scale=480:270,tile=4x6", path.join(TMP_DIR, "contact_sheet.png")], { stdio: "ignore" });
    console.log("AI video + screenshots ready:", outMp4);
  } finally {
    await browser.close();
  }
}

run().catch((err) => {
  console.error("Recording failed:", err.message);
  process.exit(1);
});
