# Zyrelyx Global AI Hackathon: text for Devpost

**Name:** Before You Spray
**Tagline:** Four agents with four different owners agree on one time, and nobody gives away their secret.

---

## The situation

A farmer wants to spray a field on Saturday at 2 pm. Spraying while bees are flying can kill them, so the farmer has to agree on a time with three beekeepers nearby. The beekeepers have different rules, and they may not want to tell strangers where their hives are.

## What it does

The farmer writes one sentence. The farmer's agent asks three beekeepers' agents, each on its owner's own website. In our recorded run there was no common time: Ada allows spraying only after sunset, and the sprayer had to be back by 8 pm. With the farmer's permission the agent went back to Ada, asked for an exception, chose the one that fits and explained why the other does not. The result was Saturday, 04:00-05:45.

Most multi-agent systems have one owner. Here every agent has its own owner, who can say no.

## Architecture

The model reads words, chooses whom to ask and explains the result. Code does everything that must be right: dates, notice periods, wind, common windows, and the check of each answer against the beekeeper's published rules.

- **Permission:** each request to another site shows its exact text and waits for the farmer.
- **State:** a changed plan gets a new request id, so an old answer cannot confirm it.
- **Failure:** a declined, broken or missing answer is never a yes.
- **Guardrails:** code blocks private details in outgoing questions, limits the farmer never named, and exceptions nobody published. The first two came from real mistakes a model made in our tests.

Diagram, failure table and timings: ARCHITECTURE.md.

## Why not one prompt?

We gave the same model all the rules, the forecast and the clock in one prompt: 9 made-up cases, 3 runs each. When the wished time already fitted, it was right 6 of 6 times. When a time had to be calculated or refused, it was right 11 of 21 times. When a beekeeper had not answered, it offered a time anyway in 3 of 3 runs.

## Who would pay

**Spraying contractors and farmers who must warn beekeepers.** In Chile this is now law. Since January 26, 2026, anyone using a pesticide labelled toxic to bees must [warn nearby beekeepers 48 hours ahead](https://minagri.gob.cl/noticia/sag-llama-a-informarse-ante-nueva-obligacion-de-avisar-aplicaciones-de-plaguicidas-toxicos-para-las-abejas/) (Law 21.489); in April the rule was [extended to moderately toxic ones](https://www.portalagrochile.cl/2026/06/23/sag-recuerda-la-obligacion-de-avisar-la-aplicacion-de-plaguicidas-toxicos-para-las-abejas/). The state offers a contact list. It does not send the warning, so that work stays with the person who sprays.

**Our plan, not tested with a customer:** free for beekeepers, a yearly subscription for contractors who spray many fields. A similar service already finds money in this field: FieldWatch in the US relied in 2021 on [state funding, fees from registered applicators, software partnerships and industry sponsors](https://www.dtnpf.com/agriculture/web/ag/crops/article/2021/03/30/fieldwatch-looks-expand-mapping-use).

**What is missing before anyone could pay:** warnings that reach a real beekeeper, a dated record of them, and Chile's region and rules. Today the demo covers south-west Uruguay and keeps notices in the browser.

A new beekeeper needs only a static site, and the farmer's desk makes one as a ZIP. The pattern may fit other cases where independent owners share a schedule but not their secrets. We have built and tested only spraying.

## Try it without a key

1. Open https://before-you-spray.vercel.app and press **Watch a real AI run** (a recording, marked as one).
2. Press **Check without AI**, set **Must finish by** to 20:00 and allow the three beekeepers. Then change the time and watch the answer change.

## What we checked

- 0 of 336,509 test points within 3 miles of a hive are missed by the warning zone.
- 1,200 of 1,200 time calculations match a separate minute-by-minute search.
- 21 of 21 browser checks pass on the live sites.

## Limits and disclosure

- No farmer or beekeeper has tried it yet. The three beekeepers are fictional and listed in advance. The forecast is real.
- Notices stay in the browser and reach no person.
- The live chat needs your own AI key. We tested the full conversation with one model family (Qwen); a smaller model, gpt-oss-20b, did not finish it. In one of our last three tries Ada's agent sent an empty answer. The page then offered no time.
- The code was written on December 28-30, 2026, with AI coding agents. The browser runtime that runs the agents is open source from cognizant-ai-labs/agentic-web, unchanged. We are also entering this project in the Open Agentic Web Challenge.
- The product label and local law come first.

**Links:** https://github.com/amurapan/before-you-spray · https://ada-bees.vercel.app · https://tomas-bees.vercel.app · https://june-bees.vercel.app

**Built with:** JavaScript, HTML, CSS, Open Agentic Web runtime, Open-Meteo, Vercel, Playwright
