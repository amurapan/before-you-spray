// Before You Spray — Farmer's Desk application controller.
// Shared between the page UI ("Check without AI") and the AI assistant actions (site-actions.js).
// Outgoing payload: coarse cell ID (~5x5 km), date, start, duration. Weather uses cell center only.

import { FIELD_CONFIG } from "./config.js";
import { REGION, REGION_LABEL, ROWS, COLS, cellIdOf, cellToRect, inRegion, isValidCellId, parseId } from "./lib/grid.mjs";
import { computeTermsDigest, isValidIsoDate, isValidTimeHHMM, validateTerms, verifyTermsMatch } from "./lib/terms.mjs";
import { addDays, computeCommonWindows, evaluateBeekeeper, evaluateException, formatLocalDate } from "./lib/windows.mjs";
import { fetchCellForecast } from "./lib/weather.mjs";
import { buildBeekeeperSiteZip } from "./lib/generator.mjs";

function makeRequestId() {
  const rnd = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `R-${Date.now().toString(36).slice(-4).toUpperCase()}${rnd}`;
}

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

/** Turn "friday", "tomorrow" or "in 3 days" into a date. The model never does calendar math. */
export function resolveDay(text, today) {
  const t = String(text).trim().toLowerCase();
  if (isValidIsoDate(t)) return t;
  if (t === "today") return today;
  if (t === "tomorrow") return addDays(today, 1);
  if (t === "day after tomorrow") return addDays(today, 2);
  if (t === "next week") return addDays(today, 7);
  const n = t.match(/^in (\d{1,2}) days?$/);
  if (n) return addDays(today, Number(n[1]));
  const wd = WEEKDAYS.indexOf(t.replace(/^(next|this|on) /, ""));
  if (wd < 0) return null;
  const ahead = (wd - new Date(`${today}T00:00:00Z`).getUTCDay() + 7) % 7 || 7;
  return addDays(today, ahead);
}

const HOUR_WORDS = {
  noon: 12, midday: 12, mediodía: 12, mediodia: 12, midnight: 0, medianoche: 0,
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12,
};

/** Did the farmer name this hour, in digits or words? Counts of days, hours or km are not times. */
export function namesHour(text, hhmm) {
  const hour = Number(String(hhmm).split(":")[0]);
  const words = Object.keys(HOUR_WORDS).join("|");
  const t = String(text).toLowerCase()
    .replace(/\d{4}-\d{2}-\d{2}/g, " ")
    .replace(new RegExp(`(?<![\\p{L}\\d:.])(\\d+|${words})[ -]*(days?|hours?|hrs?|minutes?|mins?|km|días?|dias?|minutos?)(?![\\p{L}])`, "gu"), " ");
  for (const m of t.matchAll(new RegExp(`(?<![\\p{L}\\d:.])(?:(\\d{1,2})(?!\\d)|(${words})(?![\\p{L}]))`, "gu"))) {
    const said = m[1] !== undefined ? Number(m[1]) : HOUR_WORDS[m[2]];
    if (said === hour || (said <= 12 && said % 12 === hour % 12)) return true;
  }
  return false;
}

/** A model once turned "I can start before dawn" into "not before 05:00". Keep that limit only if the farmer named the hour. */
export function dropInventedStart(patch, farmerText) {
  if (!patch?.notBefore || !farmerText || namesHour(farmerText, patch.notBefore)) return { patch, note: null };
  const { notBefore, ...rest } = patch;
  return { patch: rest, note: `notBefore ${notBefore} was not used: the farmer named no such hour. Go on without it.` };
}

export function prettyDate(iso) {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
}

export class FieldApp {
  static page = null;

  constructor(config) {
    this.config = config;
    const firstDay = addDays(formatLocalDate(Date.now(), config.timezone), 3);
    this.plan = {
      requestId: makeRequestId(),
      cell: config.defaultCell,
      date: firstDay,
      start: "14:00",
      durationMin: 60,
      limits: { notBefore: null, finishBy: null },
      thresholds: {
        maxWindKmh: 15,
        maxPrecipMm: 0.1,
        maxPrecipProb: 30,
      },
    };
    this.weather = null;
    this.weatherError = null;
    this.mapFullRegion = false;
    this.partnerState = {};
    for (const p of config.partners) {
      this.partnerState[p.id] = {
        decision: "awaiting",
        consentedInTurn: false,
        askedException: false,
        exceptionId: null,
        terms: null,
        answer: null,
        lastError: null,
      };
    }
    this.receipts = [];
    this.lastResult = null;
  }

  static init(config = FIELD_CONFIG) {
    const app = new FieldApp(config);
    FieldApp.page = app;
    app.syncInputsFromPlan();
    app.render();
    app.bindEvents();
    app.listenForNoticePopups();
    app.loadWeather().catch(() => {});
    return app;
  }

  syncInputsFromPlan() {
    if (typeof document === "undefined") return;
    const setVal = (sel, v) => {
      const el = document.querySelector(sel);
      if (el) el.value = String(v);
    };
    setVal("#plan-cell", this.plan.cell);
    setVal("#plan-date", this.plan.date);
    setVal("#plan-start", this.plan.start);
    setVal("#plan-duration", this.plan.durationMin);
    setVal("#plan-not-before", this.plan.limits.notBefore || "");
    setVal("#plan-finish-by", this.plan.limits.finishBy || "");
    setVal("#thr-wind", this.plan.thresholds.maxWindKmh);
    setVal("#thr-rain", this.plan.thresholds.maxPrecipMm);
  }

  async loadWeather() {
    if (!isValidCellId(this.plan.cell)) return;
    this.weatherError = null;
    try {
      this.weather = await fetchCellForecast(this.plan.cell);
    } catch (err) {
      this.weather = null;
      this.weatherError = String(err?.message || err);
    }
    this.recomputeAndRender();
  }

  getOutgoingPayload() {
    return {
      requestId: this.plan.requestId,
      cell: this.plan.cell,
      date: this.plan.date,
      start: this.plan.start,
      durationMin: this.plan.durationMin,
    };
  }

  /** The exact words a beekeeper gets. Code writes them, so the farmer's reasons and limits never slip in. */
  askText() {
    const p = this.plan;
    return `${p.requestId} cell ${p.cell}, ${p.date}, start ${p.start}, ${p.durationMin} min. Does this fit your rule?`;
  }

  exceptionText() {
    const p = this.plan;
    return `${p.requestId} cell ${p.cell}, ${p.date}, ${p.durationMin} min. Can you make an exception?`;
  }

  /**
   * True only if a request holds nothing but this plan's id, cell, date, start and duration plus
   * plain question words. Any other word or number, such as a reason, a limit or a position, fails.
   */
  isPreparedText(text) {
    const p = this.plan;
    let rest = String(text).slice(0, 400);
    for (const known of [p.requestId, p.date, p.start, p.cell, `${p.durationMin} min`]) rest = rest.split(known).join(" ");
    const plain = new Set("a an at can cell check date does duration exception fit fits for id is make minutes on please request requestid rule rules start the this time you your".split(" "));
    return (rest.toLowerCase().match(/[\p{L}\p{N}]+/gu) || []).every((word) => plain.has(word));
  }

  partnerByHost(host) {
    return this.config.partners.find((p) => new URL(p.origin).host === host);
  }

  isAlwaysAllowed(host) {
    const p = this.partnerByHost(host);
    return Boolean(p && this.partnerState[p.id].always);
  }

  noteBlockedRequest(host) {
    this.blockedRequests = (this.blockedRequests || 0) + 1;
    console.info(`Blocked a request to ${host}: it was not the prepared text.`);
  }

  evaluate(st) {
    const q = {
      cell: this.plan.cell,
      date: this.plan.date,
      durationMin: this.plan.durationMin,
      terms: st.terms,
      weather: this.weather,
      requestId: this.plan.requestId,
    };
    return st.exceptionId ? evaluateException({ ...q, exceptionId: st.exceptionId }) : evaluateBeekeeper(q);
  }

  getCompactPlanState() {
    return {
      today: prettyDate(formatLocalDate(Date.now(), this.config.timezone)),
      requestId: this.plan.requestId,
      cell: this.plan.cell,
      date: this.plan.date,
      weekday: prettyDate(this.plan.date),
      start: this.plan.start,
      durationMin: this.plan.durationMin,
      notBefore: this.plan.limits.notBefore,
      finishBy: this.plan.limits.finishBy,
      maxWindKmh: this.plan.thresholds.maxWindKmh,
      maxPrecipMm: this.plan.thresholds.maxPrecipMm,

    };
  }

  getPlanState() {
    return this.getCompactPlanState();
  }

  setPlan(patch) {
    if (!patch || typeof patch !== "object") {
      return { ok: false, reason: "Plan update must be an object." };
    }
    const nextCell = patch.cell !== undefined ? String(patch.cell).trim() : this.plan.cell;
    if (!isValidCellId(nextCell)) {
      return { ok: false, reason: "That is not a field cell. Cells look like P27." };
    }
    const wantedDay = patch.day ?? patch.date;
    const today = formatLocalDate(Date.now(), this.config.timezone);
    const nextDate = wantedDay !== undefined ? resolveDay(wantedDay, today) || "" : this.plan.date;
    if (!isValidIsoDate(nextDate)) {
      return { ok: false, reason: 'I could not read that day. Use a weekday, "tomorrow", "in 3 days" or YYYY-MM-DD.' };
    }
    const nextStart = patch.start !== undefined ? String(patch.start).trim() : this.plan.start;
    if (!isValidTimeHHMM(nextStart)) {
      return { ok: false, reason: "Invalid start time (expected HH:MM)." };
    }
    if (nextDate < today || nextDate > addDays(today, 9)) {
      return { ok: false, reason: `The forecast covers ${today} to ${addDays(today, 9)}. Pick a day in that range.` };
    }
    const nextLimits = { ...this.plan.limits };
    for (const key of ["notBefore", "finishBy"]) {
      if (patch[key] === undefined) continue;
      const v = patch[key] === null ? "" : String(patch[key]).trim();
      if (v !== "" && !isValidTimeHHMM(v)) return { ok: false, reason: `Invalid ${key} (expected HH:MM).` };
      nextLimits[key] = v || null;
    }
    const nextDur = patch.durationMin !== undefined ? Number(patch.durationMin) : this.plan.durationMin;
    if (!Number.isInteger(nextDur) || nextDur < 15 || nextDur > 720) {
      return { ok: false, reason: "Duration must be an integer between 15 and 720 minutes." };
    }
    const cellChanged = nextCell !== this.plan.cell;
    const queryChanged =
      cellChanged || JSON.stringify(nextLimits) !== JSON.stringify(this.plan.limits) || nextDate !== this.plan.date || nextStart !== this.plan.start || nextDur !== this.plan.durationMin;

    this.plan.cell = nextCell;
    this.plan.date = nextDate;
    this.plan.start = nextStart;
    this.plan.durationMin = nextDur;
    this.plan.limits = nextLimits;
    if (patch.maxWindKmh !== undefined) {
      const w = Number(patch.maxWindKmh);
      if (Number.isFinite(w) && w >= 0 && w <= 80) this.plan.thresholds.maxWindKmh = w;
    }
    if (patch.maxPrecipMm !== undefined) {
      const r = Number(patch.maxPrecipMm);
      if (Number.isFinite(r) && r >= 0 && r <= 50) this.plan.thresholds.maxPrecipMm = r;
    }

    if (queryChanged) {
      this.plan.requestId = makeRequestId();
      for (const p of this.config.partners) {
        const st = this.partnerState[p.id];
        st.exceptionId = null;
        st.askedException = false;
        if (st.decision === "allowed" && st.terms) {
          st.answer = this.evaluate(st);
        } else if (st.decision !== "declined") {
          st.answer = null;
        }
      }
    }

    this.syncInputsFromPlan();
    if (cellChanged) {
      this.loadWeather().catch(() => {});
    } else {
      this.recomputeAndRender();
    }
    return {
      ok: true,
      plan: this.getCompactPlanState(),
      askText: this.askText(),
      exceptionText: this.exceptionText(),
      nextStep: this.nextStepAfterPlan(),
    };
  }

  markConsent(partnerOrigin, decision) {
    const p = this.config.partners.find((x) => {
      try { return new URL(x.origin).host === partnerOrigin || x.origin === partnerOrigin; }
      catch { return false; }
    });
    if (!p) return;
    const st = this.partnerState[p.id];
    if (decision === "allow" || decision === "always") {
      st.consentedInTurn = true;
      st.decision = "allowed";
      st.always = st.always || decision === "always";
      if (this.lastResult?.blockers.includes(p.id)) st.askedException = true;
      // Update map & ribbon live immediately after explicit visitor consent (post-consent only)
      this.allowPartner(p.id).catch(() => {});
    } else if (decision === "decline") {
      st.consentedInTurn = false;
      st.decision = "declined";
      st.terms = null;
      st.answer = { status: "unknown", reason: "Declined by visitor." };
      this.recomputeAndRender();
    }
  }

  async findWindowsAuthoritative(claimedAnswers = []) {
    const claimsById = new Map();
    if (Array.isArray(claimedAnswers)) {
      for (const entry of claimedAnswers) {
        if (!entry || typeof entry !== "object") continue;
        const p = this.config.partners.find(
          (x) => x.id === entry.partnerId || x.name === entry.partnerId || x.shortName === entry.partnerId
        );
        if (p) claimsById.set(p.id, entry);
      }
    }

    for (const p of this.config.partners) {
      const st = this.partnerState[p.id];
      const claim = claimsById.get(p.id) || null;

      if (st.decision !== "allowed" && !st.consentedInTurn) {
        if (st.decision !== "declined") {
          st.answer = { status: "unknown", reason: "Awaiting consent." };
        }
        continue;
      }

      if (claim && claim.requestId && claim.requestId !== this.plan.requestId) {
        st.answer = { status: "unknown", reason: `requestId mismatch (${claim.requestId}).` };
        continue;
      }

      if (claim && claim.status === "unknown") {
        st.answer = { status: "unknown", reason: claim.reason || "Partner did not answer." };
        continue;
      }

      if (!st.terms) {
        try {
          const res = await fetch(p.termsUrl, { cache: "no-store", credentials: "omit" });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const raw = await res.json();
          const v = validateTerms(raw);
          if (!v.ok) {
            st.decision = "error";
            st.answer = { status: "unknown", reason: `Invalid terms.json: ${v.errors.join(" ")}` };
            continue;
          }
          st.terms = v.terms;
        } catch (err) {
          st.decision = "error";
          st.answer = { status: "unknown", reason: `Could not reach ${p.shortName}: ${err.message}` };
          continue;
        }
      }

      const authoritativeDigest = computeTermsDigest(st.terms);
      if (claim && claim.termsDigest && claim.termsDigest !== authoritativeDigest) {
        st.answer = { status: "unknown", reason: "termsDigest mismatch vs published terms.json." };
        continue;
      }
      if (claim && claim.terms) {
        const check = verifyTermsMatch(claim.terms, st.terms);
        if (!check.match) {
          st.answer = { status: "unknown", reason: check.reason };
          continue;
        }
      }

      st.answer = this.evaluate(st);
    }

    return this.compactVerdict(this.recomputeAndRender());
  }

  /**
   * Use an exception the beekeeper published in advance, after the visitor agreed to ask for it.
   * The id is looked up in the public terms: the model cannot make one up.
   */
  useException(partnerId, exceptionId) {
    const p = this.config.partners.find((x) => x.id === partnerId);
    const st = p && this.partnerState[p.id];
    if (!st?.terms || st.decision !== "allowed") return { ok: false, reason: "Ask this beekeeper first." };
    if (!st.askedException && !st.always) {
      return { ok: false, reason: `Ask ${p.shortName} for the exception first, so the farmer can agree to contact them.` };
    }
    const x = st.terms.exceptions.find((e) => e.id === exceptionId);
    if (!x) {
      return { ok: false, reason: `${p.shortName} never agreed to that. Published: ${st.terms.exceptions.map((e) => e.id).join(", ") || "none"}.` };
    }
    const before = st.exceptionId;
    st.exceptionId = x.id;
    st.answer = this.evaluate(st);
    const r = this.recomputeAndRender();
    if (r.commonWindows.length === 0) {
      const why = st.answer.status === "windows" ? "it still does not fit the farmer's limits, the weather or another beekeeper" : st.answer.reason;
      st.exceptionId = before;
      st.answer = this.evaluate(st);
      this.recomputeAndRender();
      return { ok: false, reason: `"${x.label}" does not solve it: ${why}.` };
    }
    const { cell, date, durationMin, requestId } = this.plan;
    const others = st.terms.exceptions
      .filter((e) => e.id !== x.id)
      .map((e) => {
        const a = evaluateException({ exceptionId: e.id, terms: st.terms, weather: this.weather, cell, date, durationMin, requestId });
        return { exception: e.label, why: a.status === "windows" ? "also possible" : a.reason };
      });
    return {
      ok: true,
      works: `${prettyDate(date)}, ${r.nearestWindow.startLocal}-${r.nearestWindow.endLocal}`,
      exception: `${p.shortName}: ${x.label}`,
      otherExceptions: others,
      nextStep: "Tell the farmer works, exception and otherExceptions in plain words. Add no other reasons.",
    };
  }

  nextStepAfterPlan() {
    const r = this.lastResult;
    const b = r?.allResponded && this.config.partners.find((p) => r.blockers.includes(p.id) && this.partnerState[p.id].terms?.exceptions.length);
    if (b) return `If the farmer agreed to ask for an exception, now ask ${b.networkName} with exactly exceptionText.`;
    return "Now ask all three beekeepers with exactly askText.";
  }

  nextStepFor(r) {
    const notAsked = this.config.partners.filter((p) => this.partnerState[p.id].decision === "awaiting");
    if (notAsked.length) return `Not finished: still ask ${notAsked.map((p) => p.networkName).join(", ")} with askText, then call find_windows again.`;
    const b = this.config.partners.find((p) => r.blockers.includes(p.id) && this.partnerState[p.id].terms?.exceptions.length);
    if (r.overallStatus === "no_window" && b) {
      return `Tell the farmer that ${b.shortName}'s rule clashes with their limits and ask if you may ask ${b.shortName} for an exception. If they agree, ask ${b.networkName} with exactly exceptionText.`;
    }
    return r.overallStatus === "no_window" ? "Tell the farmer why and suggest another day." : "Tell the farmer the result.";
  }

  compactVerdict(r) {
    const best = r.nearestWindow ? `${r.nearestWindow.startLocal}-${r.nearestWindow.endLocal}` : null;
    return {
      verdict: r.overallStatus,
      nextStep: this.nextStepFor(r),
      ...(this.partnerState && r.blockers.length ? { exceptionText: this.exceptionText() } : { askText: this.askText() }),
      desiredWorks: r.overallStatus === "ok",
      farmerLimits: r.limits,
      standsInTheWay: r.blockers.map((id) => ({
        id,
        rule: this.partnerState[id].answer.reason,
        hasExceptions: this.partnerState[id].terms.exceptions.length > 0,
      })),
      desired: `${r.desiredStartLocal}-${r.desiredEndLocal}`,
      cell: r.cell,
      date: r.date,
      weekday: prettyDate(r.date),
      bestWindow: best,
      windows: r.commonWindows.slice(0, 3).map((w) => `${w.startLocal}-${w.endLocal}`),
      summary: r.summary,
      sunset: r.sunsetLocal,
      beekeepers: this.config.partners.map((p) => {
        const a = this.partnerState[p.id].answer || { status: "unknown", reason: "No response." };
        const w0 = a.windows?.[0];
        return {
          id: p.id,
          name: p.shortName,
          status: a.status,
          window: w0 ? (w0.durationMin >= 1440 ? "any hour" : `${w0.startLocal}-${w0.endLocal}`) : null,
          reason: String(a.reason || "").slice(0, 110),
          url: p.origin,
        };
      }),
      disclaimer: "The product label and local law come first.",
    };
  }

  async allowPartner(partnerId) {
    const p = this.config.partners.find((x) => x.id === partnerId);
    if (!p) return;
    const st = this.partnerState[p.id];
    st.decision = "allowed";
    st.consentedInTurn = true;
    st.lastError = null;
    st.answer = { status: "unknown", reason: `Loading terms from ${p.origin}…` };
    this.render();

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 10000);
      const res = await fetch(p.termsUrl, {
        cache: "no-store",
        credentials: "omit",
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const raw = await res.json();
      const v = validateTerms(raw);
      if (!v.ok) {
        st.decision = "error";
        st.terms = null;
        st.answer = { status: "unknown", reason: `Invalid terms schema: ${v.errors.join(" ")}` };
      } else {
        st.terms = v.terms;
        st.answer = this.evaluate(st);
      }
    } catch (err) {
      st.decision = "error";
      st.terms = null;
      st.lastError = String(err?.message || err);
      st.answer = { status: "unknown", reason: `Unreachable (${st.lastError}). Silence is not consent.` };
    }
    this.recomputeAndRender();
  }

  declinePartner(partnerId) {
    const p = this.config.partners.find((x) => x.id === partnerId);
    if (!p) return;
    const st = this.partnerState[p.id];
    st.decision = "declined";
    st.consentedInTurn = false;
    st.terms = null;
    st.answer = { status: "unknown", reason: "Declined by you. Silence is not consent." };
    this.recomputeAndRender();
  }

  recomputeAndRender() {
    const beekeepers = this.config.partners.map((p) => ({
      id: p.id,
      name: p.shortName,
      answer: this.partnerState[p.id].answer || { status: "unknown", reason: "Awaiting consent." },
    }));

    this.lastResult = computeCommonWindows({
      cell: this.plan.cell,
      date: this.plan.date,
      desiredStartLocal: this.plan.start,
      durationMin: this.plan.durationMin,
      weather: this.weather,
      thresholds: this.plan.thresholds,
      beekeepers,
      limits: this.plan.limits,
    });
    this.render();
    return this.lastResult;
  }

  render() {
    if (typeof document === "undefined") return;
    this.renderOutgoing();
    this.renderBanner();
    this.renderPartnerCards();
    this.renderGridMap();
    this.renderRibbon();
    this.renderCommonWindows();
  }

  renderOutgoing() {
    const pre = document.querySelector("#outgoing-payload-pre");
    if (pre) pre.textContent = JSON.stringify(this.getOutgoingPayload(), null, 2);
  }

  renderBanner() {
    const banner = document.querySelector("#overall-banner");
    const tag = document.querySelector("#overall-tag");
    const headline = document.querySelector("#overall-headline");
    const detail = document.querySelector("#overall-detail");
    if (!banner || !tag || !headline || !detail) return;

    const r = this.lastResult;
    banner.className = "status-banner";
    if (!r) {
      tag.textContent = "NOT ASKED YET";
      headline.textContent = "Nobody has been asked yet";
      detail.textContent = "";
      return;
    }

    const allAwaiting = this.config.partners.every((p) => this.partnerState[p.id].decision === "awaiting");
    if (allAwaiting) {
      tag.textContent = "NOT ASKED YET";
      headline.textContent = "Nobody has been asked yet";
      detail.textContent = `${prettyDate(this.plan.date)}. No beekeeper is contacted until you allow it.`;
      return;
    }

    if (r.overallStatus === "ok") {
      banner.classList.add("status-ok");
      tag.textContent = "TIME FOUND";
      headline.textContent = `${r.desiredStartLocal}–${r.desiredEndLocal}, ${prettyDate(r.date)}`;
      detail.textContent = "It fits every beekeeper's rule and your weather limits.";
    } else if (r.overallStatus === "reschedule") {
      banner.classList.add("status-ok");
      const used = this.config.partners.find((p) => this.partnerState[p.id].exceptionId);
      tag.textContent = "TIME FOUND";
      headline.textContent = `${r.nearestWindow.startLocal}–${r.nearestWindow.endLocal}, ${prettyDate(r.date)}`;
      detail.textContent = used
        ? `${used.shortName}'s exception: ${this.partnerState[used.id].answer.exceptionLabel}.`
        : `${r.desiredStartLocal} does not fit. ${r.desiredConflicts.join(" · ")}`;
    } else if (r.overallStatus === "no_window") {
      banner.classList.add("status-no_window");
      const blocker = this.config.partners.find((p) => r.blockers.includes(p.id));
      tag.textContent = "NO COMMON TIME";
      headline.textContent = `No common time, ${prettyDate(r.date)}`;
      detail.textContent =
        (r.limits.finishBy ? `You must finish by ${r.limits.finishBy}. ` : "") +
        (r.limits.notBefore ? `You cannot start before ${r.limits.notBefore}. ` : "") +
        r.desiredConflicts.join(" · ") +
        (blocker && this.partnerState[blocker.id].terms?.exceptions.length ? `. ${blocker.shortName} lists exceptions: ask with AI, or see ${blocker.shortName}'s site.` : "");
    } else {
      tag.textContent = "UNCONFIRMED";
      headline.textContent = r.summary;
      detail.textContent = this.weatherError
        ? `Weather unavailable (${this.weatherError}).`
        : "No answer is never a yes.";
    }
  }

  renderPartnerCards() {
    const host = document.querySelector("#partner-cards");
    if (!host) return;
    const payload = this.getOutgoingPayload();
    const cards = this.config.partners.map((p) => {
      const st = this.partnerState[p.id];
      const card = document.createElement("article");
      card.className = "partner-card";
      card.dataset.partnerId = p.id;
      card.style.setProperty("--card-accent", p.color);

      const top = document.createElement("div");
      top.className = "partner-card-top";
      const titleBox = document.createElement("div");
      const h3 = document.createElement("h3");
      h3.textContent = p.name;
      const hostSpan = document.createElement("div");
      hostSpan.className = "partner-host";
      hostSpan.textContent = p.origin;
      titleBox.append(h3, hostSpan);

      const pill = document.createElement("span");
      const status = st.decision === "awaiting" ? "awaiting" : st.answer?.status || "unknown";
      pill.className = `pill pill-${status}`;
      pill.textContent = { awaiting: "not asked", windows: st.exceptionId ? "exception" : "answered", no_window: "no time", not_affected: "not affected", unknown: "no answer" }[status];
      top.append(titleBox, pill);

      const payDiv = document.createElement("div");
      payDiv.className = "consent-payload";
      payDiv.textContent = `Sends only: field cell ${payload.cell}, ${prettyDate(payload.date)}, ${payload.start}, ${payload.durationMin} min`;

      const ansDiv = document.createElement("div");
      ansDiv.className = "partner-answer";
      if (st.decision === "awaiting") {
        ansDiv.textContent = "Not contacted.";
      } else if (st.answer) {
        if (st.answer.status === "windows" && st.answer.windows?.[0]) {
          ansDiv.textContent = `${st.answer.windows[0].durationMin >= 1440 ? "Any hour" : `${st.answer.windows[0].startLocal}–${st.answer.windows[0].endLocal}`}: ${st.answer.reason}.`;
        } else if (st.answer.status === "not_affected") {
          ansDiv.textContent = "Not affected. Your field is outside this notice zone.";
        } else {
          ansDiv.textContent = st.answer.reason || st.answer.status;
        }
      }

      const btns = document.createElement("div");
      btns.className = "partner-btns";
      const allowBtn = document.createElement("button");
      allowBtn.type = "button";
      allowBtn.className = "btn-allow";
      allowBtn.textContent = st.decision === "allowed" ? "Check again" : "Allow";
      allowBtn.addEventListener("click", () => this.allowPartner(p.id));

      const declineBtn = document.createElement("button");
      declineBtn.type = "button";
      declineBtn.className = "btn-decline";
      declineBtn.textContent = "Decline";
      declineBtn.addEventListener("click", () => this.declinePartner(p.id));

      const siteLink = document.createElement("a");
      siteLink.href = p.noticesUrl;
      siteLink.target = "_blank";
      siteLink.rel = "noopener noreferrer";
      siteLink.className = "btn-chip";
      siteLink.style.textDecoration = "none";
      siteLink.textContent = `${p.shortName}'s site`;

      btns.append(allowBtn, declineBtn, siteLink);
      card.append(top, payDiv, ansDiv, btns);
      return card;
    });
    host.replaceChildren(...cards);
  }

  getMapViewBox(W, H) {
    if (this.mapFullRegion) {
      return { x: 0, y: 0, w: W, h: H, scale: 1 };
    }
    let minC = 10;
    let maxC = 27;
    let minR = 21;
    let maxR = 30;
    if (isValidCellId(this.plan.cell)) {
      const [r, c] = parseId(this.plan.cell);
      minR = Math.min(minR, r - 3);
      maxR = Math.max(maxR, r + 4);
      minC = Math.min(minC, c - 4);
      maxC = Math.max(maxC, c + 4);
    }
    for (const p of this.config.partners) {
      const st = this.partnerState[p.id];
      if (!st.terms || st.decision !== "allowed") continue;
      for (const cid of st.terms.cells) {
        if (!isValidCellId(cid)) continue;
        const [r, c] = parseId(cid);
        minR = Math.min(minR, r - 2);
        maxR = Math.max(maxR, r + 3);
        minC = Math.min(minC, c - 2);
        maxC = Math.max(maxC, c + 3);
      }
    }
    minR = Math.max(0, minR);
    maxR = Math.min(ROWS, maxR);
    minC = Math.max(0, minC);
    maxC = Math.min(COLS, maxC);
    const x = (minC / COLS) * W;
    const w = ((maxC - minC) / COLS) * W;
    const y = ((ROWS - maxR) / ROWS) * H;
    const h = ((maxR - minR) / ROWS) * H;
    return { x, y, w, h, scale: Math.min(W / w, H / h) };
  }

  renderGridMap() {
    const containers = [
      document.querySelector("#grid-map-container"),
      document.querySelector("#hero-map-container"),
    ].filter(Boolean);
    if (containers.length === 0) return;

    const toggleBtn = document.querySelector("#btn-toggle-map-zoom");
    if (toggleBtn) {
      toggleBtn.textContent = this.mapFullRegion ? "Zoom to zones" : "Full region";
    }

    const W = 560;
    const H = 310;
    const vb = this.getMapViewBox(W, H);
    const ns = "http://www.w3.org/2000/svg";
    const fontScale = vb.w / W;

    for (const container of containers) {
      const isHero = container.id === "hero-map-container";
      const svg = document.createElementNS(ns, "svg");
      svg.setAttribute("viewBox", `${vb.x.toFixed(1)} ${vb.y.toFixed(1)} ${vb.w.toFixed(1)} ${vb.h.toFixed(1)}`);
      svg.setAttribute("role", "img");
      svg.setAttribute("aria-label", "Coarse 5km grid showing Your field and beekeeper notice zones");
      svg.classList.add("svg-grid-map");
      if (isHero) svg.classList.add("svg-hero-map");

      const step = this.mapFullRegion ? 4 : 1;
      for (let r = 0; r <= ROWS; r += step) {
        const y = (r / ROWS) * H;
        if (y < vb.y - 10 || y > vb.y + vb.h + 10) continue;
        const l = document.createElementNS(ns, "line");
        l.setAttribute("x1", String(vb.x)); l.setAttribute("x2", String(vb.x + vb.w));
        l.setAttribute("y1", String(y)); l.setAttribute("y2", String(y));
        l.setAttribute("stroke", "#b5a990");
        l.setAttribute("stroke-opacity", this.mapFullRegion ? "0.35" : "0.42");
        l.setAttribute("stroke-width", String(0.8 * fontScale));
        svg.appendChild(l);
      }
      for (let c = 0; c <= COLS; c += step) {
        const x = (c / COLS) * W;
        if (x < vb.x - 10 || x > vb.x + vb.w + 10) continue;
        const l = document.createElementNS(ns, "line");
        l.setAttribute("x1", String(x)); l.setAttribute("x2", String(x));
        l.setAttribute("y1", String(vb.y)); l.setAttribute("y2", String(vb.y + vb.h));
        l.setAttribute("stroke", "#b5a990");
        l.setAttribute("stroke-opacity", this.mapFullRegion ? "0.35" : "0.42");
        l.setAttribute("stroke-width", String(0.8 * fontScale));
        svg.appendChild(l);
      }

      for (const p of this.config.partners) {
        const st = this.partnerState[p.id];
        if (!st.terms || st.decision !== "allowed") continue;
        let sumX = 0, minY = Infinity, maxY = -Infinity, count = 0;
        for (const cid of st.terms.cells) {
          if (!isValidCellId(cid)) continue;
          const rect = cellToRect(cid, W, H);
          const el = document.createElementNS(ns, "rect");
          el.setAttribute("x", rect.x.toFixed(2));
          el.setAttribute("y", rect.y.toFixed(2));
          el.setAttribute("width", rect.w.toFixed(2));
          el.setAttribute("height", rect.h.toFixed(2));
          el.setAttribute("fill", p.color);
          el.setAttribute("fill-opacity", "0.26");
          el.setAttribute("stroke", p.color);
          el.setAttribute("stroke-width", String(1.1 * fontScale));
          const t = document.createElementNS(ns, "title");
          t.textContent = `${p.name} notice cell ${cid}`;
          el.appendChild(t);
          svg.appendChild(el);
          sumX += rect.x + rect.w / 2;
          minY = Math.min(minY, rect.y);
          maxY = Math.max(maxY, rect.y + rect.h);
          count++;
        }
        if (count > 0) {
          const cx = sumX / count;
          const ly = p.id === "tomas" ? maxY + 13 * fontScale : minY - 4 * fontScale;
          const lbl = document.createElementNS(ns, "text");
          lbl.setAttribute("x", String(cx));
          lbl.setAttribute("y", String(ly));
          lbl.setAttribute("text-anchor", "middle");
          lbl.setAttribute("font-size", String(13 * fontScale));
          lbl.setAttribute("font-family", "system-ui, sans-serif");
          lbl.setAttribute("font-weight", "700");
          lbl.setAttribute("fill", p.color);
          lbl.textContent = p.shortName;
          svg.appendChild(lbl);
        }
      }

      if (isValidCellId(this.plan.cell)) {
        const rect = cellToRect(this.plan.cell, W, H);
        const sel = document.createElementNS(ns, "rect");
        sel.setAttribute("x", rect.x.toFixed(2));
        sel.setAttribute("y", rect.y.toFixed(2));
        sel.setAttribute("width", rect.w.toFixed(2));
        sel.setAttribute("height", rect.h.toFixed(2));
        sel.setAttribute("fill", "#1f4531");
        sel.setAttribute("fill-opacity", "0.42");
        sel.setAttribute("stroke", "#1f4531");
        sel.setAttribute("stroke-width", String(2.8 * fontScale));
        const title = document.createElementNS(ns, "title");
        title.textContent = `Your field cell: ${this.plan.cell} (>=5x5 km)`;
        sel.appendChild(title);
        svg.appendChild(sel);

        const hasAllowedWest = this.config.partners.some(
          (p) => (p.id === "ada" || p.id === "tomas") && this.partnerState[p.id].decision === "allowed"
        );
        const lblOffsetX = hasAllowedWest && !this.mapFullRegion ? rect.w * 2.15 : rect.w + 5 * fontScale;
        const lbl = document.createElementNS(ns, "text");
        lbl.setAttribute("x", String(rect.x + lblOffsetX));
        lbl.setAttribute("y", String(rect.y + rect.h * 0.65));
        lbl.setAttribute("font-size", String(12 * fontScale));
        lbl.setAttribute("font-family", "ui-monospace, monospace");
        lbl.setAttribute("font-weight", "700");
        lbl.setAttribute("fill", "#1a211b");
        lbl.setAttribute("stroke", "#f5f0e4");
        lbl.setAttribute("stroke-width", String(4 * fontScale));
        lbl.setAttribute("paint-order", "stroke");
        lbl.textContent = `Your field, ${this.plan.cell}`;
        svg.appendChild(lbl);
      }

      svg.addEventListener("click", (ev) => {
        const box = svg.getBoundingClientRect();
        const px = vb.x + ((ev.clientX - box.left) / box.width) * vb.w;
        const py = vb.y + ((ev.clientY - box.top) / box.height) * vb.h;
        const lon = REGION.west + (px / W) * (REGION.east - REGION.west);
        const lat = REGION.north - (py / H) * (REGION.north - REGION.south);
        if (inRegion(lat, lon)) {
          this.setPlan({ cell: cellIdOf(lat, lon) });
        }
      });

      container.replaceChildren(svg);
    }
  }

  renderRibbon() {
    const body = document.querySelector("#ribbon-body");
    const weatherMeta = document.querySelector("#weather-meta");
    if (!body) return;

    if (weatherMeta) {
      if (this.weather) {
        const sun = this.weather.dailySunset?.[this.plan.date]?.slice(11, 16) || "n/a";
        weatherMeta.textContent = `Open-Meteo · Sunset ${sun} (${this.weather.timezone})`;
      } else if (this.weatherError) {
        weatherMeta.textContent = `Forecast unavailable: ${this.weatherError}`;
      } else {
        weatherMeta.textContent = "Loading Open-Meteo forecast…";
      }
    }

    const r = this.lastResult;
    if (!r || !r.timeline) {
      body.replaceChildren();
      return;
    }

    const sunsetHour = r.sunsetLocal ? r.sunsetLocal.slice(0, 2) : null;
    const isCollapsible = (slot) =>
      !slot.isDesired &&
      !slot.common &&
      !(sunsetHour && slot.localHour.startsWith(sunsetHour + ":")) &&
      r.allResponded &&
      r.weatherOk &&
      this.config.partners.every((p) => {
        const st = slot.beekeepers[p.id];
        return st === "blocked" || st === "not_affected";
      });

    const rows = [];
    let firstCommonEl = null;
    let i = 0;
    while (i < r.timeline.length) {
      const slot = r.timeline[i];
      if (isCollapsible(slot)) {
        let j = i;
        while (j + 1 < r.timeline.length && isCollapsible(r.timeline[j + 1])) j++;
        if (j - i >= 2) {
          const collapsed = document.createElement("div");
          collapsed.className = "ribbon-row ribbon-collapsed";
          const span = document.createElement("span");
          span.textContent = `${r.timeline[i].localHour} to ${r.timeline[j].localHour}: no`;
          collapsed.appendChild(span);
          rows.push(collapsed);
          i = j + 1;
          continue;
        }
      }

      const row = document.createElement("div");
      row.className = "ribbon-row";
      if (slot.isDesired) row.classList.add("is-desired");
      if (sunsetHour && slot.localHour.startsWith(sunsetHour + ":")) row.classList.add("is-sunset");
      if (slot.common) {
        row.classList.add("is-common");
        if (!firstCommonEl) firstCommonEl = row;
      }

      const hCell = document.createElement("span");
      hCell.className = "rb-hour";
      hCell.textContent = slot.isDesired ? `${slot.localHour}*` : slot.localHour;
      row.appendChild(hCell);

      for (const p of this.config.partners) {
        const b = document.createElement("span");
        const st = slot.beekeepers[p.id] || "unknown";
        b.className = `rb-band band-${st}`;
        b.textContent =
          st === "open" ? "yes" : st === "partial" ? "part" : st === "blocked" ? "no" : st === "not_affected" ? "free" : "?";
        row.appendChild(b);
      }

      const windCell = document.createElement("span");
      windCell.className = "rb-wind";
      if (slot.windKmh === null || slot.windKmh === undefined) {
        windCell.textContent = "n/a";
      } else {
        windCell.textContent = `${Math.round(slot.windKmh)} km/h`;
        if (slot.weatherOk === false) windCell.classList.add("wind-bad");
      }

      const resCell = document.createElement("span");
      if (!r.allResponded || !r.weatherOk) {
        resCell.className = "rb-result res-unknown";
        resCell.textContent = "?";
      } else if (slot.common) {
        resCell.className = "rb-result res-common";
        resCell.textContent = "OK";
      } else if (slot.isDesired) {
        resCell.className = "rb-result res-desired-bad";
        resCell.textContent = "your wish";
      } else if (!slot.withinLimits) {
        resCell.className = "rb-result res-no";
        resCell.textContent = "not you";
      } else {
        resCell.className = "rb-result res-no";
        resCell.textContent = "—";
      }

      row.append(windCell, resCell);
      rows.push(row);
      i++;
    }

    body.replaceChildren(...rows);
    const desiredEl = body.querySelector(".is-desired");
    const focusEl = firstCommonEl || desiredEl;
    if (focusEl) {
      body.scrollTop = Math.max(0, focusEl.offsetTop - body.offsetTop - 30);
    }
  }

  renderCommonWindows() {
    const list = document.querySelector("#common-windows-list");
    const recEl = document.querySelector("#sent-receipts");
    if (!list) return;

    const r = this.lastResult;
    if (!r || !r.allResponded || !r.weatherOk) {
      const p = document.createElement("p");
      p.className = "meta";
      p.textContent = "Times appear here once every beekeeper has answered.";
      list.replaceChildren(p);
    } else if (r.commonWindows.length === 0) {
      const p = document.createElement("p");
      p.className = "partner-answer";
      p.textContent = `No common time on ${prettyDate(r.date)}.`;
      list.replaceChildren(p);
    } else {
      const nodes = r.commonWindows.map((w) => {
        const box = document.createElement("div");
        box.className = "window-choice";
        const time = document.createElement("strong");
        time.textContent = `${w.startLocal}–${w.endLocal}`;
        const sub = document.createElement("span");
        sub.className = "meta";
        sub.textContent = `${prettyDate(r.date)}, any ${r.durationMin} minutes in it`;
        const sendRow = document.createElement("div");
        sendRow.className = "partner-btns";
        for (const p of this.config.partners) {
          const st = this.partnerState[p.id];
          if (st.answer?.status === "not_affected") continue;
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "btn-allow";
          btn.textContent = `Leave a notice for ${p.shortName}`;
          btn.addEventListener("click", () => this.openNoticeWindow(p, w));
          sendRow.appendChild(btn);
        }
        if (sendRow.children.length === 0) {
          const na = document.createElement("span");
          na.className = "meta";
          na.textContent = "No beekeeper needs a notice for this cell.";
          sendRow.appendChild(na);
        }
        box.append(time, sub, sendRow);
        return box;
      });
      list.replaceChildren(...nodes);
    }

    if (recEl) {
      recEl.replaceChildren(
        ...this.receipts.map((rc) => {
          const div = document.createElement("div");
          div.className = "receipt-item";
          div.textContent = `${rc.partnerName} saved your notice: ${rc.code}. Demo only, no person was messaged.`;
          return div;
        })
      );
    }
  }

  openNoticeWindow(partner, win) {
    const url = new URL("./index.html", partner.origin);
    url.searchParams.set("leave_notice", "1");
    url.searchParams.set("cell", this.plan.cell);
    url.searchParams.set("date", this.plan.date);
    url.searchParams.set("start", win.startLocal);
    url.searchParams.set("end", win.endLocal);
    url.searchParams.set("durationMin", String(this.plan.durationMin));
    url.searchParams.set("requestId", this.plan.requestId);
    const used = this.partnerState[partner.id].exceptionId;
    if (used) url.searchParams.set("exception", used);
    window.open(url.toString(), `bys_notice_${partner.id}`, "width=540,height=560");
  }

  listenForNoticePopups() {
    window.addEventListener("message", (ev) => {
      const partner = this.config.partners.find((p) => p.origin === ev.origin);
      if (!partner) return;
      if (ev.data?.type === "bys_notice_saved" && ev.data.code) {
        this.receipts.unshift({
          partnerId: partner.id,
          partnerName: partner.name,
          code: String(ev.data.code),
          savedAt: new Date().toISOString(),
        });
        this.renderCommonWindows();
      }
    });
  }

  /** Show the saved log of a real conversation, for visitors without an AI key. */
  async showRecordedRun() {
    const dialog = document.querySelector("#run-dialog");
    const steps = document.querySelector("#run-steps");
    const meta = document.querySelector("#run-meta");
    dialog.showModal();
    try {
      const run = await (await fetch("./recorded-run.json")).json();
      meta.textContent = `Recorded on ${run.date} with ${run.model}. Waiting time removed. The rules and forecast were those of that day.`;
      steps.replaceChildren(
        ...run.steps.map((step) => {
          const el = document.createElement("div");
          el.className = `run-step run-${step.who}`;
          const who = document.createElement("strong");
          who.textContent = { farmer: "Farmer", assistant: "Assistant", card: "Permission card", page: "Checked by code" }[step.who] || step.who;
          const text = document.createElement("p");
          text.textContent = step.text;
          el.append(who, text);
          return el;
        })
      );
    } catch {
      meta.textContent = "The recording could not be loaded.";
    }
  }

  async runCheckWithoutAi() {
    document.querySelector("#consent-area")?.scrollIntoView({ behavior: "smooth", block: "start" });
    this.recomputeAndRender();
    document.querySelector("#partner-cards .btn-allow")?.focus();
  }

  async generateBeeSiteZip(formEl) {
    const statusEl = document.querySelector("#gen-status");
    const preEl = document.querySelector("#gen-preview");
    const name = formEl.querySelector("#gen-name").value;
    const lat = Number(formEl.querySelector("#gen-lat").value);
    const lon = Number(formEl.querySelector("#gen-lon").value);
    const minNoticeHours = Number(formEl.querySelector("#gen-notice").value);
    const sunsetRaw = formEl.querySelector("#gen-sunset").value.trim();
    const earliestAfterSunsetMin = sunsetRaw === "" ? null : Number(sunsetRaw);
    const latestLocal = formEl.querySelector("#gen-latest").value.trim() || null;
    const note = formEl.querySelector("#gen-note").value;

    try {
      if (statusEl) statusEl.textContent = "Packaging runtime files locally…";
      let runtimeFiles = [];
      try {
        const listRes = await fetch("./runtime-manifest.json");
        if (listRes.ok) {
          const paths = await listRes.json();
          runtimeFiles = await Promise.all(
            paths.map(async (rel) => {
              const r = await fetch(`./${rel}`);
              if (!r.ok) throw new Error(`Could not read ${rel}`);
              return { path: rel, content: new Uint8Array(await r.arrayBuffer()) };
            })
          );
        }
      } catch {
        // Proceed without runtime bundle if unavailable
      }
      const result = buildBeekeeperSiteZip({
        apiaryName: name,
        lat,
        lon,
        minNoticeHours,
        earliestAfterSunsetMin,
        latestLocal,
        note,
        farmerOrigin: this.config.origin,
        runtimeFiles,
      });
      const blob = new Blob([result.zipBytes], { type: "application/zip" });
      const href = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = href;
      a.download = `${result.networkName}.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(href), 3000);

      if (statusEl) {
        statusEl.textContent = `Downloaded ${result.networkName}.zip (${result.files.length} files, 0 coordinates inside).`;
      }
      if (preEl) {
        preEl.hidden = false;
        preEl.textContent = JSON.stringify(result.terms, null, 2);
      }
    } catch (err) {
      if (statusEl) statusEl.textContent = `Refused: ${err.message}`;
      if (preEl) preEl.hidden = true;
    }
  }

  bindEvents() {
    const q = (s) => document.querySelector(s);
    q("#btn-check-no-ai")?.addEventListener("click", () => this.runCheckWithoutAi());
    q("#btn-watch-run")?.addEventListener("click", () => this.showRecordedRun());
    q("#btn-close-run")?.addEventListener("click", () => q("#run-dialog").close());
    q("#btn-recheck-weather")?.addEventListener("click", () => this.loadWeather());
    q("#btn-toggle-map-zoom")?.addEventListener("click", () => {
      this.mapFullRegion = !this.mapFullRegion;
      this.renderGridMap();
    });
    q("#btn-cell-west")?.addEventListener("click", () => this.setPlan({ cell: this.config.defaultCell }));
    q("#btn-cell-east")?.addEventListener("click", () => this.setPlan({ cell: this.config.eastCell }));

    q("#plan-cell")?.addEventListener("change", (e) => this.setPlan({ cell: e.target.value }));
    q("#plan-date")?.addEventListener("change", (e) => this.setPlan({ date: e.target.value }));
    q("#plan-start")?.addEventListener("change", (e) => this.setPlan({ start: e.target.value }));
    q("#plan-duration")?.addEventListener("change", (e) => this.setPlan({ durationMin: Number(e.target.value) }));
    q("#plan-not-before")?.addEventListener("change", (e) => this.setPlan({ notBefore: e.target.value }));
    q("#plan-finish-by")?.addEventListener("change", (e) => this.setPlan({ finishBy: e.target.value }));
    q("#thr-wind")?.addEventListener("input", (e) => this.setPlan({ maxWindKmh: Number(e.target.value) }));
    q("#thr-rain")?.addEventListener("input", (e) => this.setPlan({ maxPrecipMm: Number(e.target.value) }));

    q("#btn-convert-gps")?.addEventListener("click", () => {
      const raw = q("#local-gps")?.value || "";
      const msg = q("#local-gps-msg");
      const m = raw.match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/);
      if (!m) {
        if (msg) msg.textContent = "Use this format: latitude, longitude";
        return;
      }
      const lat = Number(m[1]);
      const lon = Number(m[2]);
      if (!inRegion(lat, lon)) {
        if (msg) msg.textContent = `Outside the demo region (${REGION_LABEL}).`;
        return;
      }
      const cid = cellIdOf(lat, lon);
      q("#local-gps").value = "";
      this.setPlan({ cell: cid });
      if (msg) msg.textContent = `Turned into field cell ${cid} on this device, then cleared.`;
    });

    q("#gen-form")?.addEventListener("submit", (e) => {
      e.preventDefault();
      this.generateBeeSiteZip(e.target);
    });
  }
}

export const App = { page: null };
if (typeof window !== "undefined") {
  App.page = FieldApp.init(FIELD_CONFIG);
}
