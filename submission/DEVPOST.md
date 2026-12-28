# Devpost

**Name:** Before You Spray

**Tagline:** Ask the beekeepers. Without asking where the bees are.

**Site:** https://before-you-spray.vercel.app
**Code:** https://github.com/amurapan/before-you-spray
**Beekeepers' sites:** https://ada-bees.vercel.app · https://tomas-bees.vercel.app · https://june-bees.vercel.app

---

## The problem

Spray a field while bees are flying and you can kill them. In November 2025, beekeepers in several parts of Uruguay [reported dead bees and empty hives](https://www.gub.uy/ministerio-ganaderia-agricultura-pesca/comunicacion/noticias/comunicado-chda-mortandad-abejas); at the time, the cause had not been established. Local guidance asks farmers to [warn nearby beekeepers 48 hours ahead](https://www.urupov.org.uy/consideraciones-aplicaciones-insecticidas-flores-cultivo-soja/).

But whom do you warn, if a beekeeper does not want to publish where the hives are?

## What it does

A farmer writes: *"I want to spray on Thursday at 2 pm. The sprayer goes back at 8 pm. I can start before dawn."*

The farmer's agent asks three beekeepers. Each has their own website, rules and agent. Ada only allows spraying after sunset, so there is no common time. With the farmer's permission the agent goes back to Ada and asks for an exception. Ada's agent offers two. One needs five days' notice. The other is before sunrise, while the bees are still inside. The farmer's agent picks the second and says why. Code checks it against Ada's published rules, the forecast and the other beekeepers.

The farmer leaves a notice on Ada's site. Ada sees the day, the time and which exception it was agreed under.

## Why it needs the open agentic web

There is no central database of hives here, and no company in the middle. Every beekeeper keeps their own site and changes their own rules. The farmer's agent can talk to all of them because they publish the same kind of agent network.

## The part we got wrong first

Our first idea was to let the beekeeper's agent keep the location secret. That cannot work: a partner site's code runs in the visitor's browser, so the visitor can open every file. So the location is in no file at all. A beekeeper's device turns the spot into nine squares of about 5×5 km and forgets it.

Then a model surprised us. In a test it tried to pass the farmer's private reasons on to Ada. Instructions were not enough, so now code blocks any question that holds more than the field cell, day, time and duration.

## How we built it

Four static websites with the challenge's browser runtime, unchanged. The agents read words and choose whom to ask. Plain JavaScript computes every date, time and window, and refuses anything that is not in a beekeeper's published rules. The forecast comes from Open-Meteo.

Beekeepers can also make their own agentic site in the farmer's desk. It comes as a ZIP, the spot is not in it, and the result passes the conformance check.

## What we checked

- All four live sites pass the conformance check.
- The nine squares cover every one of 336,509 test points within 3 miles of a hive.
- 1,200 of 1,200 time calculations match a separate minute-by-minute search.
- 8 of 8 new made-up farmer phrases became the right limits, one of them in Spanish (one run, qwen3.8-27b).

## Limits

No farmer or beekeeper has tried it yet. The beekeepers are fictional and listed in advance. A hive's 25 km² square stays visible. Notices stay in the browser and reach no person. The smaller model gpt-oss-20b did not finish the conversation. The product label and local law come first.

## What's next

Put it in front of one real beekeeper. Then notices that reach a phone, and a way to find neighbours' sites.

**Built with:** JavaScript, HTML, CSS, Open Agentic Web runtime, Open-Meteo, Vercel, Playwright. Built with AI coding agents.
