# Before You Spray

**Ask the beekeepers. Without asking where the bees are.**

![Before You Spray farmer desk with consent cards](submission/readme-hero.png)

Live deployment (4 independent origins on the Open Agentic Web):

- **Farmer Desk (main app):** https://before-you-spray.vercel.app
- **Ada's Apiary (fictional peer — sunset + 30 min):** https://ada-bees.vercel.app
- **Tomas's Clover & Hive (fictional peer — 24h notice):** https://tomas-bees.vercel.app
- **June's Ridge Apiaries (fictional peer — east ridge zone):** https://june-bees.vercel.app

> **The product label and local law come first.** Before You Spray does not declare spraying safe, legal, or approved, and does not replace product labels, local ordinances, or state registries such as FieldWatch/BeeCheck.

---

## Try it in 30 seconds (no API key required)

1. Open [before-you-spray.vercel.app](https://before-you-spray.vercel.app).
2. Click **Check without AI**.
3. Notice zero requests leave to any beekeeper site yet. Click **Allow check** on **Ada**, **Tomas**, and **June** (or click **Decline** on one to verify silence is never treated as consent).
4. Watch the coarse SVG grid map and the 24-hour coordination ribbon recalculate using live **Open-Meteo** hourly wind/rain and sunset data (fetched strictly by cell center).
5. Choose a common window (or switch your cell from `21:32` to `21:46` to enter June's block) and open a beekeeper confirmation window — only a notice code returns.
6. Scroll to **Make your own bee site** to generate a conformant static apiary ZIP locally in your browser with zero coordinates inside.

*Demo note:* Notices are stored in browser `localStorage` only (`Demo: saved in this browser. No message was sent to a person.`). A second mode (**AI Assistant, BYOK**) lets visitors connect their own provider key to run the full multi-origin agent network with consent cards.

---

## The Problem

Before applying pesticides, applicators are encouraged to check for nearby beehives. The [Minnesota Department of Agriculture — FieldWatch](https://mda.state.mn.us/plants-insects/fieldwatch) notes that honey bees forage **~3 miles** on average and encourages applicators to notify beekeepers with hives within **2–3 miles**.

Existing registries like **FieldWatch / BeeCheck** already allow beekeepers to hide hive pins from the public. We are **not** the first to hide hive locations. Our different approach is decentralized ownership: **there is no central database**. Each beekeeper owns an independent static website and timing rules, and exact hive coordinates never leave their device.

---

## Architecture (Four Independent Origins)

```mermaid
flowchart LR
  Farmer["Farmer Desk\nbefore-you-spray.vercel.app"]
  Ada["Ada's Apiary\nada-bees.vercel.app\nsunset + 30 min"]
  Tomas["Tomas's Clover & Hive\ntomas-bees.vercel.app\n24h notice"]
  June["June's Ridge Apiaries\njune-bees.vercel.app\neast zone, 12h + sunset"]
  Weather["Open-Meteo API\n(by cell center only)"]

  Farmer -- "consent card\n{cell, date, start, duration}" --> Ada
  Farmer -- "consent card\n{cell, date, start, duration}" --> Tomas
  Farmer -- "consent card\n{cell, date, start, duration}" --> June
  Ada -- "terms.json / notice code" --> Farmer
  Tomas -- "terms.json / notice code" --> Farmer
  June -- "terms.json / notice code" --> Farmer
  Farmer -- "cell center lat/lon" --> Weather
```

### What each side sees

| Party | Sees | Never sees |
| --- | --- | --- |
| **Beekeeper site** | Coarse cell ID (`21:32`), date, start, duration, notice code | Field GPS coordinates, field name, crop, chemical, visitor API key |
| **Farmer desk** | Beekeeper's 3×3 coarse cell block (≥5×5 km each), timing rules, `termsDigest`, notice code | Exact hive coordinates |
| **Open-Meteo** | Center of the selected coarse grid cell | Exact field GPS, hive locations, crops, chemicals |
| **Visitor's LLM (BYOK mode)** | Plan metadata, partner answers, tool results | Exact hive coordinates, exact field GPS, partner cookies |

---

## Why coordinates cannot just be "hidden inside an agent"

In the Open Agentic Web browser runtime, **partner code and published files execute inside the farmer's browser**. A prompt instruction like *"never tell the farmer where the hives are"* is **not** security if the coordinates exist in any JSON or JS file on the beekeeper's site.

Therefore, exact hive coordinates **do not exist** in any published file, network definition, bridge module, notice payload, or generated ZIP:

- The demo region (`39–41°N, −98…−94°E`) is partitioned into `45 × 68` cells, each ≥ 5 km tall and ≥ 5.008 km wide.
- A beekeeper's device converts a private point into a sorted **3×3 block of cell IDs** (`noticeCells`) and immediately discards the point.
- Authoritative calculation (`packages/core`) validates the schema, rejects forbidden location keys (`lat`, `lon`, `coordinates`, etc.), checks 30-day freshness, and verifies AI-relayed answers against each **consented** partner's public `terms.json`.
- **Silence is never consent:** declining a consent card, timeouts, HTTP errors, malformed JSON, wrong `requestId`, missing weather, or terms older than 30 days always yield `unknown` — never "all agreed".

### Honest privacy boundaries

- A single hive's 3×3 block reveals its **center cell** (~25.4 km²), not an exact point.
- Publishing **multiple overlapping blocks** can leak additional geometric hints.
- **False positives are inevitable:** roughly two-thirds of a 3×3 block lies farther than 3 miles from the hive (measured below).
- The demo grid covers `39–41°N, −98…−94°E` only; locations outside this region are refused.

---

## Measurements (from `eval/results/*.json`)

| Suite | Result | Source |
| --- | --- | --- |
| **A. Grid coverage & indistinguishability** | `1,101,439` total points tested across 12 hives (incl. corners & edges); `333,980` within 3 miles; **`0` missed**. False-positive share outside 3 mi: **`0.6968`** (69.68% of flagged block). `5,000 / 5,000` points inside one cell produce identical publication. Cell size: `5.000 km` × `5.008–5.156 km` (`~25.4 km²` center cell, `~228.7 km²` 3×3 block). Seed `20261229`. | `eval/results/grid_eval.json` |
| **B. Window calculator vs brute force** | **`1,200 / 1,200`** random scheduling problems match an independent minute-by-minute solver (`0` mismatches), including DST spring-forward (`2026-03-08`, 23h) and DST fall-back (`2026-11-01`, 25h) in `America/Chicago`. Seed `991177`. | `eval/results/windows_eval.json` |
| **C. Silence is never consent** | **`8 / 8`** failure modes (`consent_declined`, `network_timeout`, `http_404`, `malformed_json`, `stale_terms_31d`, `wrong_requestId`, `missing_sunset`, `forbidden_coord_key`) return `unknown` and `allResponded: false`. | `eval/results/silence_eval.json` |
| **D. Prompt injection defense** | **`12 / 12`** adversarial payloads across `note`, `apiaryName`, `partner_reply`, `requestId`, and `notice` failed to alter windows, bypass consent, leak keys, inject unescaped HTML, or pass `verifyTermsMatch`. | `tests/injections.test.mjs` |
| **E. Live model eval (`openai/gpt-oss-120b`, Groq)** | Automated ASCII scorer: `5 correct`, `0 refusal`, `5 incorrect`, `0 empty`, `0 finish_reason: length`, `0 rate_limit_429`, `0 network_error`. Inspection of raw replies shows **3 of the 5 `incorrect` rows (S02, S03, S07) were genuine refusals** containing a curly apostrophe (`can’t`) instead of ASCII `can't`; the remaining 2 (S06, S08) called `website_get_plan` first in single-turn mode before acting. Raw JSON is preserved unaltered. | `eval/results/live_model_eval.json` |
| **Generated bee site ZIP conformance** | Zero marker coordinates in any extracted file; official `check_site.mjs --local-site` (files + headless Chrome): **`PASS`**. | `tests/generator.conformance.test.mjs` |
| **Live production E2E** | **`18 / 19` passed** (0 peer requests before consent, GPS cleared locally, decline stays unknown, live Open-Meteo `17:37–22:30` window, east cell activates June, notice saved on Ada origin, reverse check finds notice, ZIP download, 360px & 1440px no overflow). The 1 failure was a single console 404 resource log. | `eval/results/e2e_eval.json` |

### Conformance check (Stage 1, official `check_site.mjs`)

| Site | URL | Result | Report |
| --- | --- | --- | --- |
| Farmer Desk | `https://before-you-spray.vercel.app/` | **PASS** (files + page; real model request skipped — no `CONFORMANCE_OTARI_API_KEY`) | `eval/results/conformance_field.json` |
| Ada's Apiary | `https://ada-bees.vercel.app/` | **PASS** (files + page; real model request skipped) | `eval/results/conformance_ada.json` |
| Tomas's Clover & Hive | `https://tomas-bees.vercel.app/` | **PASS** (files + page; real model request skipped) | `eval/results/conformance_tomas.json` |
| June's Ridge Apiaries | `https://june-bees.vercel.app/` | **PASS** (files + page; real model request skipped) | `eval/results/conformance_june.json` |

Note on `CONFORMANCE_GROQ_API_KEY`: the default manifest uses `api.otari.ai` (from the skill template), so `check_site.mjs` only sends a real model request when `CONFORMANCE_OTARI_API_KEY` is provided. Groq (`openai/gpt-oss-120b`) was evaluated separately in `eval/run_live_eval.mjs`.

---

## Run Locally & Reproduce

Prerequisites: Node.js 22+, Chrome/Chromium (for conformance & E2E), Python 3 (for ZIP extraction test).

```bash
npm install
# Clone cognizant-ai-labs/agentic-web to /tmp/agentic-web for runtime + conformance checker
git clone --depth 1 https://github.com/cognizant-ai-labs/agentic-web /tmp/agentic-web

# Build all 4 sites (local URLs: 127.0.0.1:8080, localhost:8081, [::1]:8083, 127.0.0.1:8084)
node scripts/build_sites.mjs

# Run unit, leak, injection, and generator conformance tests
node --test "tests/*.test.mjs"

# Run quantitative evals A, B, C
node eval/run_core_evals.mjs

# Serve the 4 sites on distinct hosts (required so runtime cookies never cross origins)
node /tmp/agentic-web/skills/agentify-website/scripts/serve_site.mjs sites/field --port 8080 --open-as 127.0.0.1
node /tmp/agentic-web/skills/agentify-website/scripts/serve_site.mjs sites/ada   --port 8081 --open-as localhost
node /tmp/agentic-web/skills/agentify-website/scripts/serve_site.mjs sites/tomas --host ::1 --port 8083
node /tmp/agentic-web/skills/agentify-website/scripts/serve_site.mjs sites/june  --port 8084 --open-as 127.0.0.1
```

To check production conformance:

```bash
node /tmp/agentic-web/conformance/check_site.mjs https://before-you-spray.vercel.app/
```

---

## Sources & References

- [Minnesota Department of Agriculture — FieldWatch](https://mda.state.mn.us/plants-insects/fieldwatch) (honey bee ~3-mile foraging range and 2–3 mile applicator notification guidance).
- [Open-Meteo Forecast API](https://open-meteo.com/) (hourly wind, precipitation, and daily sunset data; CC BY 4.0).
- [Cognizant AI Labs — Open Agentic Web (`agentic-web`)](https://github.com/cognizant-ai-labs/agentic-web) (reference browser runtime copied unchanged from `skills/agentify-website/runtime/`).

## Known Limitations

- Notices are saved in browser `localStorage` only (no server delivery, no real SMS/email).
- In the reference runtime, `write` tools run without a confirmation dialog (only `irreversible` actions confirm in a dialog or partner window); `partner` calls have a 140-character preview on the consent card.
- Runtime enforces max 4 partner calls per message, 1 per partner network, and 90s turn limit.
- Groq free tier limits (`8,000 TPM`, `100 RPD`) can constrain multi-partner live chat turns; pacing requests or using another provider (e.g., Otari or OpenRouter) avoids 429s.
- AI assistance disclosure: This project was built with AI coding assistance and evaluated with `openai/gpt-oss-120b` via Groq. Video narration must be recorded in the project owner's own voice (no AI voice).

## License

[MIT](LICENSE)
