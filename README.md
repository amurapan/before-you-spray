# Before You Spray

**Ask the beekeepers. Without asking where the bees are.**

![The farmer's desk: the chat and the agreed time side by side](submission/03-time-found.png)

Spray a field while bees are flying and you can kill them. So farmers are asked to warn beekeepers nearby. Guidance in Uruguay says [48 hours ahead, and to spray at night or early in the morning](https://www.urupov.org.uy/consideraciones-aplicaciones-insecticidas-flores-cultivo-soja/). But a beekeeper may not want to tell strangers where the hives are.

Here a farmer agrees on a time with three beekeepers. Each beekeeper has their own website, their own rules and their own agent. No website holds the exact spot of a hive.

| Site | Whose it is |
| --- | --- |
| [before-you-spray.vercel.app](https://before-you-spray.vercel.app) | the farmer's desk |
| [ada-bees.vercel.app](https://ada-bees.vercel.app) | Ada: from 30 minutes after sunset, with exceptions she agrees to in advance |
| [tomas-bees.vercel.app](https://tomas-bees.vercel.app) | Tomas: any hour, with 48 hours' notice |
| [june-bees.vercel.app](https://june-bees.vercel.app) | June: further east, often not affected |

Ada, Tomas and June are fictional. The forecast is real. The product label and local law come first.

## Try it in 30 seconds, without a key

1. Open [before-you-spray.vercel.app](https://before-you-spray.vercel.app) and press **Watch a real AI run**: a saved conversation with a real model, marked as a recording.
2. Or press **Check without AI**. Set **Must finish by** to 20:00 and allow the three beekeepers. There is no common time, because Ada's rule starts after sunset.

With your own AI key, say it in the chat: *"I want to spray in 3 days at 2 pm for an hour. The sprayer goes back at 8 pm. I can start before dawn."*

## What the agents do, and what code does

1. The farmer's agent turns loose words into limits: the day, a wished start, "must be done by 20:00".
2. It asks the three beekeepers' agents at once. Each question needs the farmer's permission, on a card that shows the exact text.
3. Every beekeeper's agent answers from its own site.
4. If nothing fits, the farmer's agent says whose rule clashes with which limit, and offers to ask that one beekeeper for an exception.
5. Ada's agent answers with the exceptions she published. The farmer's agent picks the one that fits what the farmer said and explains why the other does not.

**Code checks every result.** It computes all dates and times, compares each answer with the beekeeper's published rules, and refuses an exception that is not in them. A farmer could get the same time by filling in the form and reading Ada's page. The agents save that work; they do not get to decide the facts.

Three rules the model cannot break, because code enforces them:

- **Only the prepared question leaves the page.** In a test run a model tried to send the farmer's reasons to Ada. The page now blocks any request that holds more than the field cell, day, time and duration.
- **No invented start limit.** In one run a model turned "I can start before dawn" into "not before 05:00" and turned down a good time. Code now keeps that limit only if the farmer named the hour.
- **No answer is never a yes.** A declined card, an error, old rules or a missing forecast stay "unconfirmed".

## Why the hive's spot is on no website

On the open agentic web, a partner site's code and data run in *your* browser. Telling an agent "do not reveal the location" protects nothing if the location is in a file you can open.

So it is in no file. The beekeeper's page turns the spot into nine squares of about 5×5 km, on the beekeeper's own device, and forgets it. Any spot inside the middle square gives exactly the same nine squares.

```mermaid
flowchart LR
  F["Farmer's desk"] -- "field cell, day, time (after permission)" --> A["Ada's site"]
  F -- "same" --> T["Tomas's site"]
  F -- "same" --> J["June's site"]
  A -- "rule, exceptions, nine squares" --> F
  W["Open-Meteo forecast"] -- "for the middle of the field cell" --> F
```

| | Learns | Does not learn |
| --- | --- | --- |
| Beekeeper | field cell, day, time, duration | the farmer's limits, reasons, crop, product, exact field |
| Farmer | rules, exceptions, nine squares | where the hives are inside them |
| The farmer's AI provider | the chat and tool results | exact field or hive positions, unless the farmer types one |

## A tool for others: make your own bee site

The farmer's desk has a form for beekeepers. It builds a complete agentic website as a ZIP, in the browser. The spot is not in the ZIP, and the unpacked site passes the challenge's conformance check (`tests/generator.conformance.test.mjs`).

## What we measured

| Check | Result | What it does not show |
| --- | --- | --- |
| Conformance check, 4 live sites | 4 of 4 PASS | |
| Points within 3 miles of a hive that the nine squares miss | 0 of 336,509 | 72% of the warned area is farther than 3 miles, so some warnings are not needed |
| Time calculation against a separate minute-by-minute search | 1,200 of 1,200 agree | |
| Farmer's words turned into the right limits, held-out phrases | 8 of 8 (qwen3.8-27b) | made-up phrases, one run. On the 8 tuning phrases the first run got 6. Run before the invented-limit check was added |
| Live conversation with an exception, start to finish | recorded in the video | one model family. A smaller model, gpt-oss-20b, did not finish the scene |
| Browser test on the live sites | 21 of 21 | |

Raw results are in [`eval/results/`](eval/results). We used a free AI tier, so the test takes the waiting time for its rate limit off the page's clock and reports it separately.

## Limits

- No farmer or beekeeper has tested this yet.
- One hive still shows which 25 km² square it is in. Several hives show more.
- The three beekeepers are listed in advance. Finding unknown neighbours is not solved.
- Exceptions are public rules, not secret bargaining.
- Notices stay in your browser. No person is messaged.
- The demo covers south-west Uruguay only.
- [FieldWatch](https://mda.state.mn.us/plants-insects/fieldwatch) and similar registries already hide hive pins from the public. The difference here is that there is no central database.

## Run it

Needs Node.js 22 and Chrome.

```bash
git clone --depth 1 https://github.com/cognizant-ai-labs/agentic-web /tmp/agentic-web
npm install
node scripts/build_sites.mjs      # local addresses
node scripts/serve_local.mjs      # then open http://127.0.0.1:18080
npm test
MODEL_KEY=... node eval/run_words_eval.mjs   # any OpenAI-compatible provider, see eval/chat_driver.mjs
```

Built during the Open Agentic Web Challenge with AI coding agents. The browser runtime in each `runtime/` folder is the challenge's own, copied unchanged. Weather: [Open-Meteo](https://open-meteo.com/) (CC BY 4.0). [MIT License](LICENSE).
