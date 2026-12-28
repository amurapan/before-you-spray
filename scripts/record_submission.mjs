// Captures submission cover (1500x1000), 5 crisp screenshots, readme-hero.png,
// and records 1920x1080 silent submission/screen.mp4 synced to submission/VOICE_SCRIPT.md
// with a clean subtitle bar rendered at the bottom. Zero AI voice.

import { chromium } from "playwright-core";
import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

const FIELD_URL = "https://before-you-spray.vercel.app/";
const ADA_URL = "https://ada-bees.vercel.app/";
const TOMAS_URL = "https://tomas-bees.vercel.app/";
const JUNE_URL = "https://june-bees.vercel.app/";
const SUB_DIR = path.resolve("submission");
const TMP_DIR = "/tmp/bys_recording";

mkdirSync(SUB_DIR, { recursive: true });
rmSync(TMP_DIR, { recursive: true, force: true });
mkdirSync(TMP_DIR, { recursive: true });

const SUBTITLES = [
  { start: 0, end: 4, text: "Before you spray a field, you should warn nearby beekeepers." },
  { start: 4, end: 8, text: "Minnesota Dept. of Agriculture recommends checking hives within 2–3 miles." },
  { start: 8, end: 12, text: "But who do I ask — and where are the hives, if owners keep them private?" },
  { start: 12, end: 17, text: "This is Before You Spray. Four independent websites on separate origins." },
  { start: 17, end: 23, text: "Check without AI shows three consent cards: Ada, Tomas, and June." },
  { start: 23, end: 30, text: "Nothing leaves until you allow each card. Only cell, date, and time are sent." },
  { start: 30, end: 38, text: "Ada allows spraying after sunset. Tomas needs 24 hours advance notice." },
  { start: 38, end: 44, text: "June's block is farther east, so she returns not affected." },
  { start: 44, end: 55, text: "Code combines those rules with live Open-Meteo wind data and updates the day ribbon." },
  { start: 55, end: 63, text: "Partner code runs in my browser — so hiding coordinates in a prompt is not real privacy." },
  { start: 63, end: 75, text: "Ada's published terms.json has zero coordinates: only a 3×3 block of ≥5×5 km cells." },
  { start: 75, end: 82, text: "Pick a common window and confirm on Ada's own page — only a notice code returns." },
  { start: 82, end: 88, text: "Demo: saved in this browser. No message was sent to a person." },
  { start: 88, end: 98, text: "Make your own bee site builds a conformant ZIP locally with zero coordinates inside." },
  { start: 98, end: 105, text: "Before You Spray. The product label and local law come first." },
];

async function makeCover(browser) {
  const page = await browser.newPage({ viewport: { width: 1500, height: 1000 } });
  const html = `<!doctype html>
  <html><head><meta charset="utf-8"><style>
    body { margin:0; width:1500px; height:1000px; background:#f5f0e4; color:#1a211b; font-family:Georgia,serif; display:flex; flex-direction:column; justify-content:space-between; padding:74px 86px; box-sizing:border-box; border-top:18px solid #1f4531; }
    .top { display:flex; justify-content:space-between; align-items:center; font-family:monospace; font-size:20px; letter-spacing:.08em; text-transform:uppercase; color:#4e564a; }
    .rule { background:#e3eee5; border:2px solid #1f4531; color:#1f4531; padding:8px 18px; font-weight:700; font-size:18px; text-transform:none; letter-spacing:0; }
    .main { display:grid; grid-template-columns:1.15fr 0.85fr; gap:56px; align-items:center; }
    h1 { font-size:96px; line-height:1.02; margin:0 0 22px; color:#1f4531; }
    .slogan { font-size:40px; line-height:1.25; color:#9a6212; margin:0 0 28px; }
    .facts { font-family:system-ui,sans-serif; font-size:24px; line-height:1.5; color:#2b332d; margin:0; }
    .card { background:#fffdf7; border:2px solid #c5baa4; padding:26px; font-family:monospace; font-size:18px; }
    .grid { display:grid; grid-template-columns:repeat(6, 1fr); gap:6px; margin-bottom:20px; }
    .cell { height:54px; background:#ece5d4; border:1px solid #c5baa4; }
    .ada { background:rgba(138,82,16,.35); border-color:#8a5210; }
    .tom { background:rgba(38,78,61,.32); border-color:#264e3d; }
    .both { background:rgba(31,69,49,.65); border:3px solid #1f4531; color:#fff; display:flex; align-items:center; justify-content:center; font-weight:700; }
    .jun { background:rgba(122,59,36,.32); border-color:#7a3b24; }
    .row { display:flex; justify-content:space-between; padding:8px 0; border-bottom:1px solid #dfd7c5; }
    .bottom { display:flex; justify-content:space-between; align-items:center; border-top:2px solid #1f4531; padding-top:22px; font-family:monospace; font-size:20px; color:#4e564a; }
  </style></head><body>
    <div class="top">
      <span>Open Agentic Web Challenge · 4 Independent Origins</span>
      <span class="rule">The product label and local law come first.</span>
    </div>
    <div class="main">
      <div>
        <h1>Before You<br/>Spray</h1>
        <p class="slogan">Ask the beekeepers.<br/>Without asking where the bees are.</p>
        <p class="facts">Independent apiary sites publish 3×3 coarse cell blocks (≥5×5 km each) and timing rules — never exact hive coordinates. Live Open-Meteo wind data computes common windows locally after consent.</p>
      </div>
      <div class="card">
        <div class="grid">
          <div class="cell"></div><div class="cell ada"></div><div class="cell ada"></div><div class="cell ada"></div><div class="cell"></div><div class="cell jun"></div>
          <div class="cell"></div><div class="cell ada"></div><div class="cell both">21:32</div><div class="cell ada"></div><div class="cell"></div><div class="cell jun"></div>
          <div class="cell"></div><div class="cell tom"></div><div class="cell tom"></div><div class="cell tom"></div><div class="cell"></div><div class="cell jun"></div>
          <div class="cell"></div><div class="cell tom"></div><div class="cell tom"></div><div class="cell tom"></div><div class="cell"></div><div class="cell"></div>
        </div>
        <div class="row"><span>Ada's Apiary</span><strong>sunset + 30 min</strong></div>
        <div class="row"><span>Tomas's Clover</span><strong>24h notice</strong></div>
        <div class="row"><span>June's Ridge</span><strong>not affected</strong></div>
        <div class="row"><span>Hive coordinates published</span><strong>0</strong></div>
      </div>
    </div>
    <div class="bottom">
      <span>before-you-spray.vercel.app</span>
      <span>ada-bees · tomas-bees · june-bees</span>
    </div>
  </body></html>`;
  await page.setContent(html);
  await page.screenshot({ path: path.join(SUB_DIR, "cover.png") });
  await page.close();
}

async function captureScreenshots(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();

  // 1. Hero + consent cards before Allow
  await page.goto(FIELD_URL, { waitUntil: "networkidle" });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(SUB_DIR, "01-hero-consent.png"), fullPage: false });

  // 2. Allow all 3 -> Ribbon + SVG map
  await page.locator('.partner-card[data-partner-id="ada"] .btn-allow').click();
  await page.locator('.partner-card[data-partner-id="tomas"] .btn-allow').click();
  await page.locator('.partner-card[data-partner-id="june"] .btn-allow').click();
  await page.waitForTimeout(2500);
  await page.locator(".workspace-grid").scrollIntoViewIfNeeded();
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(SUB_DIR, "02-ribbon-result.png") });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(SUB_DIR, "readme-hero.png") });

  // 3. Generator preview
  await page.locator("#make-site").scrollIntoViewIfNeeded();
  await page.fill("#gen-name", "Prairie Creek Bees");
  await page.fill("#gen-lat", "39.8824");
  await page.fill("#gen-lon", "-95.7341");
  await Promise.all([
    page.waitForEvent("download", { timeout: 20000 }).catch(() => null),
    page.click("#btn-gen-zip"),
  ]);
  await page.waitForTimeout(1000);
  await page.screenshot({ path: path.join(SUB_DIR, "05-generator.png") });

  // 4. Ada's site with terms.json expanded
  await page.goto(ADA_URL, { waitUntil: "networkidle" });
  await page.click("#bk-toggle-terms-json");
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(SUB_DIR, "03-beekeeper-ada.png") });

  // 5. Save a demo notice & screenshot Notices page
  await page.goto(`${ADA_URL}index.html?leave_notice=1&cell=21:32&date=2026-12-30&start=18:00&end=19:00&durationMin=60&requestId=DEMO-01`, { waitUntil: "networkidle" });
  await page.click("button.bk-btn-primary");
  await page.waitForTimeout(600);
  await page.goto(`${ADA_URL}notices.html`, { waitUntil: "networkidle" });
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(SUB_DIR, "04-notice-saved.png") });

  await ctx.close();
}

async function renderVideoWithSubtitles(browser) {
  // Capture 1920x1080 deterministic scene frames + overlay subtitle band -> encode H.264 105s mp4
  const scenes = [
    { id: "s01", dur: 12, action: "field_hero" },
    { id: "s02", dur: 18, action: "consent_cards" },
    { id: "s03", dur: 25, action: "ribbon_live" },
    { id: "s04", dur: 20, action: "ada_terms" },
    { id: "s05", dur: 13, action: "notice_saved" },
    { id: "s06", dur: 10, action: "generator" },
    { id: "s07", dur: 7, action: "closing" },
  ];

  const ctx = await browser.newContext({ viewport: { width: 1920, height: 990 } });
  const page = await ctx.newPage();

  const framePaths = [];
  for (const sc of scenes) {
    const outPng = path.join(TMP_DIR, `${sc.id}.png`);
    if (sc.action === "field_hero") {
      await page.goto(FIELD_URL, { waitUntil: "networkidle" });
      await page.waitForTimeout(1200);
      await page.screenshot({ path: outPng });
    } else if (sc.action === "consent_cards") {
      await page.locator("#consent-area").scrollIntoViewIfNeeded();
      await page.waitForTimeout(400);
      await page.screenshot({ path: outPng });
    } else if (sc.action === "ribbon_live") {
      await page.locator('.partner-card[data-partner-id="ada"] .btn-allow').click();
      await page.locator('.partner-card[data-partner-id="tomas"] .btn-allow').click();
      await page.locator('.partner-card[data-partner-id="june"] .btn-allow').click();
      await page.waitForTimeout(2400);
      await page.locator(".workspace-grid").scrollIntoViewIfNeeded();
      await page.waitForTimeout(500);
      await page.screenshot({ path: outPng });
    } else if (sc.action === "ada_terms") {
      await page.goto(ADA_URL, { waitUntil: "networkidle" });
      await page.click("#bk-toggle-terms-json");
      await page.waitForTimeout(600);
      await page.screenshot({ path: outPng });
    } else if (sc.action === "notice_saved") {
      await page.goto(`${ADA_URL}index.html?leave_notice=1&cell=21:32&date=2026-12-30&start=18:00&end=19:00&durationMin=60&requestId=VID-01`, { waitUntil: "networkidle" });
      await page.click("button.bk-btn-primary");
      await page.waitForTimeout(600);
      await page.goto(`${ADA_URL}notices.html`, { waitUntil: "networkidle" });
      await page.waitForTimeout(500);
      await page.screenshot({ path: outPng });
    } else if (sc.action === "generator") {
      await page.goto(FIELD_URL, { waitUntil: "networkidle" });
      await page.locator("#make-site").scrollIntoViewIfNeeded();
      await page.fill("#gen-name", "Prairie Creek Bees");
      await page.fill("#gen-lat", "39.8824");
      await page.fill("#gen-lon", "-95.7341");
      await Promise.all([
        page.waitForEvent("download", { timeout: 20000 }).catch(() => null),
        page.click("#btn-gen-zip"),
      ]);
      await page.waitForTimeout(800);
      await page.screenshot({ path: outPng });
    } else {
      await page.setContent(`<!doctype html><html><body style="margin:0;width:1920px;height:990px;background:#f5f0e4;color:#1f4531;font-family:Georgia,serif;display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center;">
        <div style="font-family:monospace;font-size:22px;letter-spacing:.1em;text-transform:uppercase;color:#4e564a;margin-bottom:20px;">Open Agentic Web Challenge</div>
        <h1 style="font-size:96px;margin:0 0 18px;">Before You Spray</h1>
        <p style="font-size:40px;color:#9a6212;margin:0 0 36px;">Ask the beekeepers. Without asking where the bees are.</p>
        <div style="font-family:monospace;font-size:24px;color:#1f4531;border:2px solid #1f4531;background:#e3eee5;padding:12px 26px;">The product label and local law come first.</div>
        <p style="font-family:monospace;font-size:22px;color:#4e564a;margin-top:36px;">before-you-spray.vercel.app · ada-bees · tomas-bees · june-bees</p>
      </body></html>`);
      await page.screenshot({ path: outPng });
    }
    framePaths.push({ path: outPng, dur: sc.dur });
  }
  await ctx.close();

  // Render crisp 1920x90 subtitle bars via Chromium
  const subPage = await browser.newPage({ viewport: { width: 1920, height: 90 } });
  const subSegments = [];
  for (let i = 0; i < SUBTITLES.length; i++) {
    const s = SUBTITLES[i];
    const p = path.join(TMP_DIR, `sub_${String(i).padStart(2, "0")}.png`);
    await subPage.setContent(`<!doctype html><html><body style="margin:0;width:1920px;height:90px;background:#1a211b;color:#f5f0e4;font-family:system-ui,sans-serif;font-size:30px;font-weight:600;display:flex;align-items:center;justify-content:center;text-align:center;padding:0 48px;box-sizing:border-box;border-top:3px solid #9a6212;">${s.text}</body></html>`);
    await subPage.screenshot({ path: p });
    subSegments.push({ path: p, dur: s.end - s.start });
  }
  await subPage.close();

  // Build ffconcat playlists for top (1920x990) and bottom subtitle bar (1920x90)
  const topList = framePaths.map((f) => `file '${f.path}'\nduration ${f.dur}`).join("\n") + `\nfile '${framePaths[framePaths.length - 1].path}'\n`;
  const subList = subSegments.map((s) => `file '${s.path}'\nduration ${s.dur}`).join("\n") + `\nfile '${subSegments[subSegments.length - 1].path}'\n`;
  const topConcat = path.join(TMP_DIR, "top.txt");
  const subConcat = path.join(TMP_DIR, "sub.txt");
  writeFileSync(topConcat, topList);
  writeFileSync(subConcat, subList);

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

  // Extract review frames every 5 seconds for visual inspection
  const reviewDir = path.join(TMP_DIR, "review_frames");
  mkdirSync(reviewDir, { recursive: true });
  execFileSync("ffmpeg", [
    "-y", "-i", outMp4, "-vf", "fps=1/5", path.join(reviewDir, "frame_%02d.png"),
  ], { stdio: "ignore" });
  console.log("Generated:", outMp4);
}

const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/run/current-system/sw/bin/google-chrome-stable",
  headless: true,
  args: ["--no-sandbox", "--disable-gpu"],
});
try {
  await makeCover(browser);
  await captureScreenshots(browser);
  await renderVideoWithSubtitles(browser);
  console.log("All submission media generated.");
} finally {
  await browser.close();
}
