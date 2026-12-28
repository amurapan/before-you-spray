# Before You Spray — Devpost Submission

**A farmer wants to spray a soybean field tomorrow at 2 pm.** Before applying, they want to warn nearby beekeepers — the Minnesota Department of Agriculture recommends checking hives within 2–3 miles. Their neighbor keeps bees nearby, works hard to keep the hives healthy, and does not want to post an exact pin of the yard online.

**Before You Spray** lets the farmer ask three independent beekeeper websites without asking where the bees are.

*The product label and local law come first.*

---

## Live Demo Links (Four Separate Origins)

- **Farmer Desk (main URL):** https://before-you-spray.vercel.app
- **Ada's Apiary (fictional peer — sunset + 30 min):** https://ada-bees.vercel.app
- **Tomas's Clover & Hive (fictional peer — 24h notice):** https://tomas-bees.vercel.app
- **June's Ridge Apiaries (fictional peer — east ridge zone):** https://june-bees.vercel.app

---

## How the Agents Work

1. **Farmer desk (`before_you_spray`):** Runs in the visitor's browser with the unmodified Open Agentic Web browser runtime. Offers two paths to the exact same flow: **Check without AI** (zero key needed, 30 seconds) and **Ask with AI** (chat using the visitor's own provider key).
2. **Explicit consent before every partner call:** Before contacting Ada, Tomas, or June, a consent card shows the exact outgoing payload: a coarse ~5×5 km grid cell (`21:32`), date, start time, and duration. **No exact hive coordinates are published on any beekeeper site; from the farmer's device only a coarse cell of about 5×5 km leaves for the beekeepers, and Open-Meteo weather is fetched strictly by that cell's center.**
3. **Independent beekeeper networks (`ada_bees`, `tomas_bees`, `june_bees`):** Each apiary owns its own static site, palette, timing rules, and `Notices` page. Shared bridge reads (`check_window`, `get_terms`) run on the partner's origin and return compact status, window, reason, and content digest (`termsDigest`).
4. **Single-call authoritative verification:** After the three partner calls return, the farmer agent calls `website_find_windows` once with all three answers. The page verifies `requestId` and `termsDigest` directly against each **consented** partner's public `terms.json`, intersects those rules with live Open-Meteo wind/rain and sunset data, updates the zoomed map and day ribbon, and returns a compact verdict so the chat finishes within 80 words.
5. **Two-way notices:** Choosing a common window opens the beekeeper site's own confirmation page. Only a notice code returns (`Demo: saved in this browser. No message was sent to a person.`). On the beekeeper site, *"Is anyone planning to spray near me?"* reads only the notices saved on that site.
6. **Silence is never consent:** Declining a card, timeouts, 404s, bad JSON, mismatched `requestId`, mismatched `termsDigest`, missing weather, or terms older than 30 days always return `unknown` — never "all agreed".
7. **Community tool (`Make your own bee site`):** Any beekeeper can generate a static apiary site ZIP locally in the browser that **passes the challenge's conformance check**, converting their private point into a 3×3 coarse cell block and discarding the exact point immediately.

---

## Why Coordinates Cannot Just Be "Hidden in a Prompt"

In the Open Agentic Web, partner code and published files execute inside the farmer's browser. Telling an agent *"don't reveal the coordinates"* is not security if the coordinates exist in a published file. So each beekeeper site publishes only a sorted 3×3 block of coarse cell IDs (`≥ 5×5 km` each) — exact hive coordinates do not exist on the server at all.

## Honest Limits

- A single hive's 3×3 block reveals an **~25.4 km² center cell**, not a pin.
- Publishing multiple overlapping blocks can reveal extra hints.
- False positives are inevitable: roughly **69.68%** of a 3×3 block lies farther than 3 miles from the hive.
- Demo region covers `39–41°N, −98…−94°E` only.
- Existing registries such as FieldWatch/BeeCheck already hide hive pins from the public; our difference is that there is no central database.
- Demo notices are stored in browser `localStorage` only (no real email or SMS is sent).

---

## Verification & Measurements

- **Conformance (Stage 1):** All 4 production sites **PASS** `conformance/check_site.mjs` (files + headless Chrome page check; `eval/results/conformance_*.json`). The generated bee site ZIP also **PASSES** `check_site.mjs --local-site`.
- **Grid coverage (`eval/results/grid_eval.json`):** `1,101,439` points tested across 12 hives (incl. corners & edges); `333,980` within 3 miles; **`0` missed**; false-positive share **`0.6968`**; `5,000 / 5,000` points inside one cell produce identical publication.
- **Window math (`eval/results/windows_eval.json`):** **`1,200 / 1,200`** randomized cases match an independent minute-by-minute brute-force solver (`0` mismatches), including DST spring-forward (23h) and fall-back (25h).
- **Silence & injection:** `8 / 8` silence/error cases return `unknown` (`eval/results/silence_eval.json`); `12 / 12` prompt-injection tests defended (`tests/injections.test.mjs`).
- **Live E2E (`eval/results/e2e_eval.json`):** **`19 / 19` passed** with zero console errors and zero page errors.

---

## Media Assets

- Cover image (1500×1000): `submission/cover.png`
- Screenshots: `submission/01-hero-consent.png` … `submission/05-generator.png`
- Video (1920×1080, silent, bottom subtitle bar, shows real AI chat): `submission/screen.mp4`
- Voiceover script (<= 1:45, <= 230 words): `submission/VOICE_SCRIPT.md`
