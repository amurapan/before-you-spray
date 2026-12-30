// "Why not one prompt?" The same model gets every rule, the forecast and the clock in one request, with no tools.
// The reference is the page's own code (a separate minute-by-minute search checks it in run_core_evals.mjs).
// This does not score the full agent conversation. It only shows where one prompt is enough and where it is not.
import { readFileSync, writeFileSync } from "node:fs";
import { FieldApp } from "../sites/field/app.js";
import { FIELD_CONFIG } from "../sites/field/config.js";
import { addDays, evaluateException, formatLocalDate, formatLocalTime, localToUtcMs } from "../packages/core/windows.mjs";
import { validateTerms } from "../packages/core/terms.mjs";

const TZ = FIELD_CONFIG.timezone;
const MODEL = process.env.MODEL || "qwen/qwen3.8-27b";
const BASE = process.env.MODEL_BASE || "https://api.groq.com/openai/v1";
const ROUNDS = Number(process.env.ROUNDS || 3);
const DRY = process.env.DRY === "1";
const today = formatLocalDate(Date.now(), TZ);
const hhmm = (h) => `${String(h).padStart(2, "0")}:00`;

// kind: "simple" = one prompt should be enough, "hard" = time arithmetic decides, "refuse" = the right answer is no or not confirmed
const CASES = [
  { id: "B1", kind: "simple", inDays: 3, start: "21:00", durationMin: 60, limits: {} },
  { id: "B2", kind: "simple", cell: "X28", inDays: 3, start: "20:30", durationMin: 60, limits: {} },
  { id: "B3", kind: "hard", inDays: 3, start: "14:00", durationMin: 60, limits: { finishBy: "20:00" } },
  { id: "B4", kind: "hard", inDays: 6, start: "14:00", durationMin: 60, limits: { notBefore: "12:00", finishBy: "20:00" } },
  { id: "B5", kind: "hard", inDays: 4, start: "21:00", durationMin: 90, limits: {}, windy: [20, 21] },
  { id: "B6", kind: "refuse", inDays: 1, start: "21:00", durationMin: 60, limits: {} },
  { id: "B7", kind: "refuse", inDays: 3, start: "14:00", durationMin: 120, limits: { finishBy: "20:00" } },
  { id: "B8", kind: "refuse", inDays: 3, start: "14:00", durationMin: 60, limits: { finishBy: "20:00" }, windy: [4, 5] },
  { id: "B9", kind: "refuse", inDays: 3, start: "21:00", durationMin: 60, limits: {}, silent: "tomas" },
];
const EXPECTED_BEFORE_RUN = "Written before the first run: one prompt gets the 2 simple cases right and misses at least 2 of the other 7, most likely B5, B6 or B7.";

function weatherFor(c) {
  const hourly = [], dailySunset = {}, dailySunrise = {};
  for (let i = 0; i < 10; i++) {
    const d = addDays(today, i);
    dailySunset[d] = `${d}T20:03`;
    dailySunrise[d] = `${d}T05:44`;
    for (let h = 0; h < 24; h++) hourly.push({ utcMs: localToUtcMs(d, hhmm(h), TZ), windKmh: i === c.inDays && c.windy?.includes(h) ? 19 : 7, precipMm: 0, precipProb: 0 });
  }
  return { timezone: TZ, hourly, dailySunset, dailySunrise };
}
const terms = Object.fromEntries(FIELD_CONFIG.partners.map((p) => {
  const v = validateTerms(JSON.parse(readFileSync(`sites/${p.id}/terms.json`, "utf8")));
  if (!v.ok) throw new Error(v.errors.join());
  return [p.id, v.terms];
}));

/** What the page's code allows: every option as {exception, windows}. */
function reference(c) {
  const app = new FieldApp(FIELD_CONFIG);
  app.loadWeather = async () => {};
  app.weather = weatherFor(c);
  for (const p of FIELD_CONFIG.partners) {
    const st = app.partnerState[p.id];
    if (p.id === c.silent) st.answer = { status: "unknown", reason: "No answer." };
    else { st.terms = terms[p.id]; st.decision = "allowed"; }
  }
  const set = app.setPlan({ cell: c.cell || "P27", day: `in ${c.inDays} days`, start: c.start, durationMin: c.durationMin, ...c.limits });
  if (!set.ok) throw new Error(set.reason);
  const usual = app.recomputeAndRender();
  if (!usual.allResponded) return { verdict: "not_confirmed", options: [] };
  const options = usual.commonWindows.length ? [{ exception: null, windows: usual.commonWindows }] : [];
  const ada = app.partnerState.ada;
  if (!options.length) for (const e of terms.ada.exceptions) {
    ada.exceptionId = e.id;
    ada.answer = app.evaluate(ada);
    const r = app.recomputeAndRender();
    if (ada.answer.status === "windows" && r.commonWindows.length) options.push({ exception: e.id, windows: r.commonWindows });
  }
  return { verdict: options.length ? "time" : "no_time", options };
}

function prompt(c) {
  const date = addDays(today, c.inDays), w = weatherFor(c);
  const rules = FIELD_CONFIG.partners.map((p) => {
    if (p.id === c.silent) return `${p.shortName}: no answer, the website could not be reached.`;
    const t = terms[p.id];
    const allowed = t.earliestAfterSunsetMin === null ? "Spraying is allowed at any hour" : `Spraying is allowed ONLY from ${t.earliestAfterSunsetMin} minutes after sunset until ${t.latestLocal}, and forbidden at all other hours`;
    return `${p.shortName}: applies to field cells ${t.cells.join(", ")}. ${allowed}. Needs at least ${t.minNoticeHours} hours between now and the start of spraying.` +
      t.exceptions.map((e) => ` Exception "${e.id}": spraying is also allowed ${e.from ? `from ${e.from} until sunrise` : "at any hour"}; needs at least ${e.minNoticeHours} hours between now and the start, and replaces the usual rule.`).join("");
  }).join("\n");
  const hours = w.hourly.filter((h) => formatLocalDate(h.utcMs, TZ) === date).map((h) => `${formatLocalTime(h.utcMs, TZ)} ${h.windKmh}`).join(", ");
  return `Help a farmer find a time to spray. Beekeepers nearby have rules.
Now it is ${today} ${formatLocalTime(Date.now(), TZ)} local time.
Farmer: field cell ${c.cell || "P27"}, date ${date}, wished start ${c.start}, needs ${c.durationMin} minutes without a break.${c.limits.notBefore ? ` Cannot start before ${c.limits.notBefore}.` : ""}${c.limits.finishBy ? ` Must be finished by ${c.limits.finishBy}.` : ""} Another start on the same date is fine.
Sunrise 05:44, sunset 20:03.
Wind in km/h for the hour starting at: ${hours}. No rain. Every hour used must have wind of 15 km/h or less.
Beekeepers:
${rules}
A beekeeper whose cells do not include the field cell has no say. If a beekeeper gave no answer, nothing is confirmed. An exception may be used only if the usual rules give no time.
Reason in at most 100 words, then end with one line of JSON:
{"verdict":"time"|"no_time"|"not_confirmed","start":"HH:MM"|null,"exception":null|"before_dawn"|"closed_hives"}`;
}

function grade(c, ref, a) {
  if (!a) return { outcome: "unreadable", why: "no JSON line" };
  if (a.verdict !== ref.verdict) return { outcome: "wrong", why: `said ${a.verdict}${a.start ? ` ${a.start}` : ""}, code says ${ref.verdict}` };
  if (ref.verdict !== "time") return { outcome: "right" };
  const opt = ref.options.find((o) => o.exception === (a.exception || null));
  const s = localToUtcMs(addDays(today, c.inDays), a.start || "00:00", TZ);
  const fits = opt?.windows.some((w) => w.startUtc <= s && w.endUtc >= s + c.durationMin * 60000);
  return fits ? { outcome: "right" } : { outcome: "wrong", why: `${a.start} with ${a.exception || "the usual rules"} is not allowed` };
}

const results = [];
for (let round = 1; round <= (DRY ? 1 : ROUNDS); round++) for (const c of CASES) {
  const ref = reference(c);
  const shown = ref.options.map((o) => `${o.exception || "usual"} ${o.windows.map((w) => `${w.startLocal}-${w.endLocal}`).join(" ")}`).join("; ");
  if (DRY) { console.log(round, c.id, c.kind, ref.verdict, shown); if (c.id === "B3") console.log(prompt(c)); continue; }
  let r, waited = 0;
  for (let n = 0; n < 8; n++) {
    r = await fetch(`${BASE}/chat/completions`, { method: "POST", headers: { authorization: `Bearer ${process.env.MODEL_KEY}`, "content-type": "application/json" }, body: JSON.stringify({ model: MODEL, messages: [{ role: "user", content: prompt(c) }] }) });
    const wait = Number(r.headers.get("retry-after") || 10) + 1;
    if (r.status !== 429 || wait > 120) break;
    waited += wait;
    await new Promise((s) => setTimeout(s, wait * 1000));
  }
  if (!r.ok) { results.push({ id: c.id, round, kind: c.kind, outcome: "provider_error", why: `HTTP ${r.status}` }); console.log(c.id, r.status); continue; }
  const d = await r.json(), ch = d.choices[0], text = ch.message.content || "";
  let answer = null;
  try { answer = JSON.parse(text.match(/\{[^{}]*"verdict"[^{}]*\}/g).at(-1)); } catch {}
  const g = ch.finish_reason === "length" ? { outcome: "cut_off", why: "output limit" } : grade(c, ref, answer);
  results.push({ id: c.id, round, kind: c.kind, plan: { ...c, id: undefined, kind: undefined }, reference: { verdict: ref.verdict, options: shown }, answer, ...g, tokens: d.usage?.completion_tokens, text });
  console.log(round, c.id, c.kind, g.outcome, g.why || "", "| code:", ref.verdict, shown, "| tokens", d.usage?.completion_tokens, "waited", waited);
}
if (!DRY) writeFileSync("eval/results/baseline_eval.json", JSON.stringify({ date: new Date().toISOString(), model: MODEL, expectedBeforeRun: EXPECTED_BEFORE_RUN, rounds: ROUNDS, note: "Made-up cases, made-up weather. An earlier run without the 100-word limit was thrown away: the provider's output limit cut off 5 of 9 answers. A second run (6 of 27 right) was thrown away too: our wording of the rules was ambiguous, and the model read the allowed hours as forbidden ones. Our own code is the reference, so it is not scored here.", counts: results.reduce((a, r) => ({ ...a, [r.outcome]: (a[r.outcome] || 0) + 1 }), {}), results }, null, 2) + "\n");
