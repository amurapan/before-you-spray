# Devpost Submission — Before You Spray

**Tagline:** Ask the beekeepers. Without asking where the bees are.

**Elevator pitch (first 20 seconds):**
Before spraying a field, farmers are encouraged to warn nearby beekeepers — but many beekeepers do not want to publish exact hive coordinates online. **Before You Spray** lets a farmer query three independent beekeeper websites after explicit consent, combine their timing rules with live Open-Meteo wind data, and save a notice — with zero hive or field coordinates ever leaving either device.

---

## Live Demo Links (4 Separate Origins)

- **Farmer Desk (main submission URL):** https://before-you-spray.vercel.app
- **Ada's Apiary (fictional peer — sunset + 30 min):** https://ada-bees.vercel.app
- **Tomas's Clover & Hive (fictional peer — 24h notice):** https://tomas-bees.vercel.app
- **June's Ridge Apiaries (fictional peer — east ridge, often not affected):** https://june-bees.vercel.app

*The product label and local law come first.*

---

## What It Does

1. **Try in 30 seconds without a key:** Click **Check without AI**. Three consent cards appear (Ada, Tomas, June) showing exactly what will leave the page: coarse cell ID (`21:32`), date, start time, and duration. Nothing hits a partner site before you click **Allow check**.
2. **Real-time coordination ribbon:** As each beekeeper responds, the pure JS engine (`packages/core`) intersects their rules with live **Open-Meteo** hourly wind/rain and sunset data (fetched strictly by cell center) and highlights the earliest common window on a vertical 24-hour ribbon.
3. **Silence is never consent:** Declining a card, timeouts, 404s, malformed JSON, wrong `requestId`, missing weather, or terms older than 30 days always yield `unknown` — never "all agreed".
4. **Two-way agentic sites:** Each beekeeper site runs its own independent Open Agentic Web network with `Notices` storage (`localStorage` demo) and answers *"Is anyone planning to spray near me?"*. Opening a notice window returns only a reference code (`ADA-XXXXXX`).
5. **Community tool (`Make your own bee site`):** Any beekeeper can enter their apiary name, private location (inside the demo region), and rules to generate a **ready-to-deploy conformant static ZIP** completely inside the browser — zero coordinates enter the archive.

---

## Key Engineering Decision: Real Privacy Under Browser Execution

In the Open Agentic Web, partner code and published files execute inside the farmer's browser. Telling an AI agent *"don't reveal the coordinates"* is not security if the coordinates exist in a published file.

- **Coarse 3×3 cell blocks (≥5×5 km per cell):** Tested across `1,101,439` points (`333,980` within 3 miles of 12 hives including corners/edges) -> **`0` missed** (`eval/results/grid_eval.json`).
- **Indistinguishability:** `5,000 / 5,000` locations inside a single cell produce the exact same published 9-cell block.
- **Deterministic math:** `1,200 / 1,200` randomized window problems match an independent minute-by-minute brute-force solver (`0` mismatches), including DST spring-forward (23h) and fall-back (25h) (`eval/results/windows_eval.json`).
- **Authoritative verification:** AI-relayed answers are checked against each consented partner's public `terms.json` digest (`termsDigest`), preventing distorted or prompt-injected answers from loosening spray windows (`12 / 12` injection tests defended).
- **Honest limits:** Single hive blocks reveal an ~25.4 km² center cell (not a point); ~69.68% of flagged block area lies outside 3 miles (false positives); demo grid covers `39–41°N, −98…−94°E`; notices are browser-local demo storage.

---

## Verification & Conformance

All 4 production sites **PASS** the official `conformance/check_site.mjs` (files + headless Chrome page check; reports in `eval/results/conformance_*.json`).

The generated bee site ZIP also **PASSES** `check_site.mjs --local-site` after extraction with zero coordinates inside.

---

## Media Assets

- Cover image (1500×1000): `submission/cover.png`
- Screenshots (1440×900):
  1. `submission/01-hero-consent.png` — Farmer desk & 3 consent cards before Allow
  2. `submission/02-ribbon-result.png` — Live Open-Meteo 24h ribbon & coarse SVG grid map
  3. `submission/03-beekeeper-ada.png` — Ada's Apiary showing `terms.json` (cells only, no pin)
  4. `submission/04-notice-saved.png` — Saved spray notice on Ada's `Notices` page
  5. `submission/05-generator.png` — Local in-browser `Make your own bee site` ZIP generator
- Silent screen recording (1920×1080, 1:44.8, bottom subtitle bar): `submission/screen.mp4`
- Owner voiceover script (< 1:45): `submission/VOICE_SCRIPT.md`
