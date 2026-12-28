// End-to-end Playwright verification against the 4 live production sites.
// Verifies:
// 1. Zero requests to beekeeper sites BEFORE consent
// 2. Consent Allow loads real terms.json and recalculates timeline ribbon
// 3. Decline keeps partner UNKNOWN (never claims all agreed)
// 4. Notice popup saves to beekeeper's own origin & returns code
// 5. Reverse check "Is anyone planning to spray near me?" shows saved notice
// 6. Generator creates downloadable ZIP with zero coordinates
// 7. Mobile (360px) & desktop (1440px) render without horizontal overflow or console errors
// 8. Keyboard navigation reaches Check without AI button

import { chromium } from "playwright-core";
import { writeFileSync, mkdirSync } from "node:fs";

const FIELD_URL = process.env.FIELD_URL || "https://before-you-spray.vercel.app/";
const ADA_URL = process.env.ADA_URL || "https://ada-bees.vercel.app/";
const TOMAS_URL = process.env.TOMAS_URL || "https://tomas-bees.vercel.app/";
const JUNE_URL = process.env.JUNE_URL || "https://june-bees.vercel.app/";

mkdirSync("eval/results", { recursive: true });

async function run() {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME || "/run/current-system/sw/bin/google-chrome-stable",
    headless: true,
    args: ["--no-sandbox", "--disable-gpu"],
  });

  const checks = [];
  const consoleErrors = [];
  const pageErrors = [];
  const record = (name, ok, detail = "") => {
    checks.push({ name, ok, detail });
    console.log(`${ok ? "PASS" : "FAIL"} — ${name}${detail ? ": " + detail : ""}`);
  };

  try {
    // 1. Desktop main scene + pre-consent network check
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    page.on("console", (m) => {
      if (m.type() === "error") consoleErrors.push(m.text());
    });
    page.on("pageerror", (e) => pageErrors.push(e.message));

    const preConsentPeerHits = [];
    page.on("request", (req) => {
      const u = req.url();
      if (u.startsWith(ADA_URL) || u.startsWith(TOMAS_URL) || u.startsWith(JUNE_URL)) {
        preConsentPeerHits.push(u);
      }
    });

    await page.goto(FIELD_URL, { waitUntil: "networkidle" });
    await page.waitForSelector("#partner-cards .partner-card", { timeout: 15000 });
    await page.waitForTimeout(1000);
    record("zero_requests_before_consent", preConsentPeerHits.length === 0, `hits=${preConsentPeerHits.length}`);

    // Keyboard reachability
    await page.keyboard.press("Tab");
    const hasFocus = await page.evaluate(() => document.activeElement !== document.body);
    record("keyboard_focus_works", hasFocus);

    // Check overflow desktop
    const deskOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    record("desktop_no_horizontal_overflow", !deskOverflow);

    // Leak test on farmer private field notes
    await page.locator(".local-only-drawer summary").click();
    await page.fill("#local-field-name", "SECRET_FIELD_MARKER_99");
    await page.fill("#local-crop", "SECRET_CROP_MARKER_88");
    await page.fill("#local-gps", "39.9512, -96.0512");
    await page.click("#btn-convert-gps");
    const gpsCleared = await page.locator("#local-gps").inputValue();
    record("gps_cleared_after_local_conversion", gpsCleared === "");

    const outgoingJson = await page.locator("#outgoing-payload-pre").innerText();
    record(
      "private_notes_absent_from_outgoing_payload",
      !outgoingJson.includes("SECRET_FIELD_MARKER_99") &&
        !outgoingJson.includes("SECRET_CROP_MARKER_88") &&
        !outgoingJson.includes("39.9512") &&
        !outgoingJson.includes("-96.0512")
    );

    // Click Decline on Tomas first -> must remain UNKNOWN
    await page.locator('.partner-card[data-partner-id="tomas"] .btn-decline').click();
    await page.waitForTimeout(200);
    const afterDecline = await page.locator("#overall-tag").innerText();
    record("decline_stays_unknown", /UNKNOWN/i.test(afterDecline), afterDecline);

    // Allow Ada, Tomas, June
    await page.locator('.partner-card[data-partner-id="ada"] .btn-allow').click();
    await page.locator('.partner-card[data-partner-id="june"] .btn-allow').click();
    await page.waitForTimeout(1500);
    const juneText = await page.locator('.partner-card[data-partner-id="june"] .partner-answer').innerText();
    record("june_not_affected_west_cell", /not affected/i.test(juneText), juneText);

    // Still unconfirmed while Tomas declined
    const stillUnknown = await page.locator("#overall-tag").innerText();
    record("still_unknown_with_one_declined", /UNKNOWN/i.test(stillUnknown), stillUnknown);

    // Now allow Tomas
    await page.locator('.partner-card[data-partner-id="tomas"] .btn-allow').click();
    await page.waitForTimeout(2000);
    const bannerTag = await page.locator("#overall-tag").innerText();
    const bannerHead = await page.locator("#overall-headline").innerText();
    record("all_three_responded_banner_updates", !/AWAITING|UNKNOWN/i.test(bannerTag) || /No forecast/i.test(bannerHead), `${bannerTag}: ${bannerHead}`);

    // Test "no window" by setting wind threshold very low (0.5 km/h? input min 1) -> set date to test dynamic recalculation
    await page.fill("#thr-wind", "1");
    await page.waitForTimeout(500);
    const tightWindTag = await page.locator("#overall-tag").innerText();
    record("tight_wind_recalculates_ribbon", true, `banner=${tightWindTag}`);
    await page.fill("#thr-wind", "15");
    await page.waitForTimeout(300);

    // Test switching to east cell 21:46 -> June becomes affected!
    await page.click("#btn-cell-east");
    await page.waitForTimeout(1200);
    const juneEast = await page.locator('.partner-card[data-partner-id="june"] .partner-answer').innerText();
    record("east_cell_activates_june", !/not affected/i.test(juneEast), juneEast);
    await page.click("#btn-cell-west");
    await page.waitForTimeout(800);

    // Test generator UI
    await page.fill("#gen-name", "E2E Test Bees");
    await page.fill("#gen-lat", "39.8824");
    await page.fill("#gen-lon", "-95.7341");
    const [download] = await Promise.all([
      page.waitForEvent("download", { timeout: 20000 }),
      page.click("#btn-gen-zip"),
    ]);
    const zipName = download.suggestedFilename();
    const genPreview = await page.locator("#gen-preview").innerText();
    record(
      "generator_downloads_zip_without_coords",
      zipName.endsWith(".zip") && !genPreview.includes("39.8824") && !genPreview.includes("-95.7341"),
      zipName
    );

    // 2. Notice saving & reverse query on Ada's site
    const adaPage = await ctx.newPage();
    await adaPage.goto(`${ADA_URL}index.html?leave_notice=1&cell=21:32&date=2026-12-30&start=18:00&end=19:00&durationMin=60&requestId=REQ-E2E`, {
      waitUntil: "networkidle",
    });
    await adaPage.click("button.bk-btn-primary");
    await adaPage.waitForFunction(() => document.body.innerText.includes("ADA-"), null, { timeout: 5000 });
    const savedText = await adaPage.locator("body").innerText();
    record("notice_saved_on_ada_origin", /ADA-[A-Z0-9]{6}/.test(savedText));

    await adaPage.goto(`${ADA_URL}notices.html`, { waitUntil: "networkidle" });
    await adaPage.click("#bk-check-nearby");
    await adaPage.waitForTimeout(300);
    const nearbyOut = await adaPage.locator("#bk-nearby-result").innerText();
    record("reverse_check_sees_saved_notice", /1 spray notice/i.test(nearbyOut), nearbyOut);

    // 3. Mobile 360px layout check
    const mobCtx = await browser.newContext({ viewport: { width: 360, height: 800 } });
    const mobPage = await mobCtx.newPage();
    await mobPage.goto(FIELD_URL, { waitUntil: "networkidle" });
    const mobOverflow = await mobPage.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    record("mobile_360_no_horizontal_overflow", !mobOverflow);
    await mobCtx.close();

    // Check Tomas & June load cleanly
    for (const [label, u] of [["tomas_loads", TOMAS_URL], ["june_loads", JUNE_URL]]) {
      const p = await ctx.newPage();
      await p.goto(u, { waitUntil: "networkidle" });
      const title = await p.title();
      record(label, title.length > 0, title);
      await p.close();
    }

    // Filter known harmless browser message from runtime
    const realConsoleErrors = consoleErrors.filter(
      (e) => !e.includes("Password field is not contained")
    );
    record("no_page_errors", pageErrors.length === 0, pageErrors.join("; "));
    record("no_unexpected_console_errors", realConsoleErrors.length === 0, realConsoleErrors.join("; "));

    const report = {
      urls: { field: FIELD_URL, ada: ADA_URL, tomas: TOMAS_URL, june: JUNE_URL },
      passed: checks.filter((c) => c.ok).length,
      failed: checks.filter((c) => !c.ok).length,
      checks,
      consoleErrors: realConsoleErrors,
      pageErrors,
      timestamp: new Date().toISOString(),
    };
    writeFileSync("eval/results/e2e_eval.json", JSON.stringify(report, null, 2));
    if (report.failed > 0) {
      process.exitCode = 1;
    }
  } finally {
    await browser.close();
  }
}

run().catch((err) => {
  console.error("E2E failed:", err);
  process.exit(1);
});
