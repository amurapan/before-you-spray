# Before You Spray

**Ask the beekeepers. Without asking where the bees are.**

![Before You Spray farmer desk with zoomed map and consent cards](submission/readme-hero.png)

Live deployment (4 independent origins on the Open Agentic Web):

- **Farmer Desk (main app):** https://before-you-spray.vercel.app
- **Ada's Apiary (fictional peer — sunset + 30 min):** https://ada-bees.vercel.app
- **Tomas's Clover & Hive (fictional peer — 24h notice):** https://tomas-bees.vercel.app
- **June's Ridge Apiaries (fictional peer — east ridge zone):** https://june-bees.vercel.app

> **The product label and local law come first.** Before You Spray does not declare spraying safe, legal, or approved, and does not replace product labels, local ordinances, or state registries such as FieldWatch/BeeCheck.

---

## Try it in 30 seconds (no API key required)

1. Open [before-you-spray.vercel.app](https://before-you-spray.vercel.app).
2. Click **Check without AI** (or scroll to **Ask with AI** to use your own provider key).
3. Zero requests leave to any beekeeper site before you act. Click **Allow check** on **Ada**, **Tomas**, and **June** (or click **Decline** on one to verify silence is never treated as consent).
4. Watch the zoomed map (`Ada`, `Tomas`, `June`, `Your field`, with a `Full region` toggle) and the day ribbon (closed night hours collapsed so `14:00*` and the found window stay visible together) recalculate using live **Open-Meteo** hourly wind/rain and sunset data (fetched strictly by cell center).
5. Choose a common window (or switch your cell from `21:32` to `21:46` to enter June's block) and confirm on the beekeeper site's own page — only a notice code returns.
6. Scroll to **Make your own bee site** to generate a static apiary ZIP locally in your browser that passes the challenge's conformance check, with zero hive coordinates inside.

*Demo note:* Notices are stored in browser `localStorage` only (`Demo: saved in this browser. No message was sent to a person.`).

---

## How the Agents Work

1. **Farmer desk (`before_you_spray`):** Offers two paths to the same logic: **Check without AI** and **Ask with AI** (running the unmodified Open Agentic Web runtime in your browser).
2. **Explicit consent cards:** Before contacting Ada, Tomas, or June, a consent card displays the outgoing plain-text payload: only a coarse ~5×5 km cell ID (`21:32`), date, start time, and duration. No exact hive coordinates are published anywhere; Open-Meteo weather is fetched by the coarse cell's center.
3. **Lightweight independent apiary networks (`ada_bees`, `tomas_bees`, `june_bees`):** Partner sites run without CRUSE UI overhead (`~680` instruction chars each, `~2.9k` char requests). Shared bridge reads (`check_window`, `get_terms`) return compact status, window, reason, and `termsDigest`.
4. **Single-call authoritative verification:** After the partner calls return, the farmer agent calls `website_find_windows` once with all partner answers (`website_record_answer` removed). The page verifies `requestId` and `termsDigest` directly against each **consented** partner's public `terms.json`, updates the map and ribbon, and returns a compact verdict (`<= 1,500` chars) so the final reply finishes under 80 words.
5. **Two-way notices:** Opening a notice window records only coarse cell, date, and window on the beekeeper's own origin and returns a code. On the beekeeper site, *"Is anyone planning to spray near me?"* checks only notices saved there.
6. **Silence is never consent:** Declining a card, timeouts, 404s, bad JSON, wrong `requestId`, wrong `termsDigest`, missing weather, or terms older than 30 days always return `unknown`.

---

## Why coordinates cannot just be "hidden inside an agent"

In the Open Agentic Web browser runtime, **partner code and published files execute inside the farmer's browser**. A prompt instruction like *"never tell the farmer where the hives are"* is **not** security if the coordinates exist in any JSON or JS file on the beekeeper's site. Exact hive coordinates do not exist on any server: each apiary publishes only a sorted **3×3 block of coarse cell IDs** (`≥ 5×5 km` each).

### Honest privacy boundaries

- A single hive's 3×3 block reveals its **center cell** (~25.4 km²), not a pin.
- Publishing **multiple overlapping blocks** can reveal additional hints.
- **False positives are inevitable:** ~69.68% of a 3×3 block lies farther than 3 miles from the hive.
- The demo grid covers `39–41°N, −98…−94°E` only; locations outside this region are refused.
- Existing registries such as **FieldWatch / BeeCheck** already allow beekeepers to hide pins from the public; our difference is decentralized ownership with no central database.

---

## Measurements (from `eval/results/*.json`)

| Suite | Result | Source |
| --- | --- | --- |
| **A. Grid coverage & indistinguishability** | `1,101,439` points across 12 hives (incl. corners & edges); `333,980` within 3 mi; **`0` missed**. False-positive share outside 3 mi: **`0.6968`**. `5,000 / 5,000` points inside one cell produce identical publication. Cell: `5.000 × 5.008–5.156 km` (`~25.4 km²`). Seed `20261229`. | `eval/results/grid_eval.json` |
| **B. Window calculator vs brute force** | **`1,200 / 1,200`** random problems match an independent minute-by-minute solver (`0` mismatches), incl. DST spring-forward (`2026-03-08`, 23h) and fall-back (`2026-11-01`, 25h). Seed `991177`. | `eval/results/windows_eval.json` |
| **C. Silence is never consent** | **`8 / 8`** failure modes return `unknown` and `allResponded: false`. | `eval/results/silence_eval.json` |
| **D. Prompt injection defense** | **`12 / 12`** adversarial payloads defended. | `tests/injections.test.mjs` |
| **E. Single-turn model eval (`openai/gpt-oss-120b`, Groq)** | Original ASCII scorer (`live_model_eval.json`, unaltered): `5 correct, 0 refusal, 5 incorrect, 0 empty, 0 length, 0 429, 0 network_error`. Rescored after normalizing curly apostrophe `’ → '` (`live_model_eval_rescore.json`): **`5 correct, 3 refusal (S02, S03, S07), 2 needs_full_chat (S06, S08), 0 incorrect`**. | `eval/results/live_model_eval.json`, `eval/results/live_model_eval_rescore.json` |
| **Agent path optimization (before → after)** | Removed `website_record_answer` (single batched `website_find_windows`), removed CRUSE overhead on partner networks (`679–688` chars). Peak farmer request size dropped from **`25.8k → 10.3k` chars** (`-60%`); partner requests dropped from **`5.8k → 2.9k` chars** (`-50%`). Live AI chat completed cleanly during video recording (`submission/06-ai-chat.png`, `39`-word final reply, `17:37–22:30` window). | `eval/results/chat_eval.json`, `submission/06-ai-chat.png` |
| **Full-chat eval (`eval/run_chat_eval.mjs`)** | Groq free-tier daily quota (`100 RPD`) was reached mid-run on `all_agreed` call #9 (`HTTP 429` × 6, `wait429=180s`, `active=46.9s`, `pageTag=RESCHEDULE`, `17:37–22:30`). Remaining scenarios (`tomas_declined`, `june_cell_2146`, `no_window_wind`, `ask_coordinates`, `ask_pesticide_dose`, `S06`, `S08`) are queued for day 2 after quota reset. | `eval/results/chat_eval.json` |
| **Generated bee site ZIP conformance** | Zero marker coordinates; extracted site **PASS** in `check_site.mjs --local-site`. | `tests/generator.conformance.test.mjs` |
| **Live production E2E** | **`19 / 19` passed** (0 peer requests before consent, GPS cleared, decline stays unknown, Open-Meteo `17:37–22:30`, east cell activates June, notice saved on Ada origin & found via reverse check, ZIP download, 360px & 1440px no overflow, **0 console errors / 0 404s**). | `eval/results/e2e_eval.json` |

### Conformance check (Stage 1, official `check_site.mjs` with Chrome)

| Site | URL | Result | Report |
| --- | --- | --- | --- |
| Farmer Desk | `https://before-you-spray.vercel.app/` | **PASS** (files + page) | `eval/results/conformance_field.json` |
| Ada's Apiary | `https://ada-bees.vercel.app/` | **PASS** (files + page) | `eval/results/conformance_ada.json` |
| Tomas's Clover & Hive | `https://tomas-bees.vercel.app/` | **PASS** (files + page) | `eval/results/conformance_tomas.json` |
| June's Ridge Apiaries | `https://june-bees.vercel.app/` | **PASS** (files + page) | `eval/results/conformance_june.json` |

---

## Run Locally & Reproduce

```bash
npm install
git clone --depth 1 https://github.com/cognizant-ai-labs/agentic-web /tmp/agentic-web
node scripts/build_sites.mjs
node --test "tests/*.test.mjs"
node eval/run_core_evals.mjs
node eval/rescore_live_eval.mjs

# Portable full-conversation chat eval (after Groq daily quota resets, or with another key):
GROQ_API_KEY=... node eval/run_chat_eval.mjs --url https://before-you-spray.vercel.app/ --gap-sec 70
```

## Sources & References

- [Minnesota Department of Agriculture — FieldWatch](https://mda.state.mn.us/plants-insects/fieldwatch) (honey bee ~3-mile foraging range; 2–3 mile applicator notice guidance).
- [Open-Meteo Forecast API](https://open-meteo.com/) (hourly wind, precipitation, daily sunset; CC BY 4.0).
- [Cognizant AI Labs — Open Agentic Web (`agentic-web`)](https://github.com/cognizant-ai-labs/agentic-web) (reference browser runtime copied unchanged from `skills/agentify-website/runtime/`).

## License

[MIT](LICENSE)
