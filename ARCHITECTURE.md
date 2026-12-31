# Architecture

Four agents, four owners, four websites. No server of ours runs between them.

```mermaid
flowchart TB
  F([Farmer]) -->|own words| D
  subgraph desk[before-you-spray.vercel.app]
    D[Farmer's agent] <--> P[Page code: plan, dates, windows, checks]
    P <--> S[(State: plan, answers, consent)]
  end
  P --> G{Farmer allows this exact text?}
  G -->|yes| A[Ada's agent + Ada's rules]
  G -->|yes| T[Tomas's agent + rules]
  G -->|yes| J[June's agent + rules]
  A & T & J -->|answer + digest of the rules| P
  W[Open-Meteo forecast] --> P
```

## Who decides what

| Step | Model | Code | Where |
| --- | --- | --- | --- |
| Turn words into limits | reads the text | turns "Friday" into a date, drops a start limit the farmer never named | `sites/field/app.js`: `resolveDay`, `dropInventedStart` |
| Ask the beekeepers | chooses whom to ask, all three at once | blocks any text except the prepared question | `isPreparedText` |
| Check an answer | passes it on | compares request id and rules digest with the beekeeper's published `terms.json` | `findWindowsAuthoritative` |
| Find a time | does not calculate | intersects rules, notice periods, wind, rain and the farmer's limits | `packages/core/windows.mjs` |
| Ask for an exception | picks one and explains it | refuses one that is not published or does not fit, and rolls back | `useException` |

## State

The plan, its request id, each beekeeper's answer and each permission live in the page. Changing the plan makes a new request id and cancels an agreed exception, so an old answer cannot confirm a new plan. A notice is saved in the browser under the beekeeper's own address. Nothing is stored on a server.

## When something fails

| What happens | What the page does |
| --- | --- |
| Permission declined, site down, error, old or invalid rules | that beekeeper stays "unconfirmed", so no time is offered |
| Answer belongs to an older request, or the digest differs | the answer is ignored |
| No forecast | no time is offered |
| Model adds the farmer's private reasons to a question | the request is blocked and the model gets a hint |
| Model invents "not before 05:00" | the limit is dropped (`tests/field.app.test.mjs`) |
| Model proposes an exception nobody published | refused |
| Ada's agent sends an empty answer about an exception | code reads the exceptions from her published rules and checks them for this plan |
| Endless calls | the runtime stops at 4 partner calls per message and 90 seconds |

## Speed

In a run we timed (qwen3.8-27b, free tier, Dec 29) the first message took 10 model calls and 15 seconds of work, the second 7 calls and 16 seconds. Waiting for the free tier's rate limit is not included.

## Adding another beekeeper

A beekeeper's site is static files plus one `terms.json`. The farmer's desk can generate one as a ZIP. Hosting costs the desk owner nothing extra, because each beekeeper hosts their own site and each visitor's own key pays for the model. Finding unknown beekeepers is not solved: today's three are listed in advance.

## What is ours and what is not

The files in each `runtime/` folder come from [cognizant-ai-labs/agentic-web](https://github.com/cognizant-ai-labs/agentic-web), unchanged. They run the agents in the browser and draw the chat and permission cards. Everything else was written on December 28-30, 2026 with AI coding agents.
