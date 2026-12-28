// Before You Spray — Farmer's Desk application controller.
// Shared between the page UI ("Check without AI") and the AI assistant actions (site-actions.js).
// Zero coordinates leave this page: weather uses cell center only; beekeepers receive cell/date/start/duration only.

import { FIELD_CONFIG } from "./config.js";
import { REGION, ROWS, COLS, cellIdOf, cellToRect, inRegion, isValidCellId } from "./lib/grid.mjs";
import { isValidIsoDate, isValidTimeHHMM, validateTerms, verifyTermsMatch } from "./lib/terms.mjs";
import { addDays, computeCommonWindows, evaluateBeekeeper, formatLocalDate } from "./lib/windows.mjs";
import { fetchCellForecast } from "./lib/weather.mjs";
import { buildBeekeeperSiteZip } from "./lib/generator.mjs";

function makeRequestId() {
  const rnd = Math.random().toString(36).slice(2, 8).toUpperCase();
  return `REQ-${Date.now().toString(36).toUpperCase()}-${rnd}`;
}

export class FieldApp {
  static page = null;

  constructor(config) {
    this.config = config;
    const tomorrow = addDays(formatLocalDate(Date.now(), config.timezone), 1);
    this.plan = {
      requestId: makeRequestId(),
      cell: config.defaultCell,
      date: tomorrow,
      start: "14:00",
      durationMin: 60,
      thresholds: {
        maxWindKmh: 15,
        maxPrecipMm: 0.1,
        maxPrecipProb: 30,
      },
    };
    this.weather = null;
    this.weatherError = null;
    // Partner states: awaiting | allowed | declined | error | stale
    this.partnerState = {};
    for (const p of config.partners) {
      this.partnerState[p.id] = {
        decision: "awaiting",
        consentedInTurn: false,
        terms: null,
        answer: null,
        lastError: null,
        claimedByAgent: null,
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
    // Pre-fetch live weather strictly by coarse cell center (never hits any beekeeper!)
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

  getPlanState() {
    return {
      ...this.getOutgoingPayload(),
      thresholds: { ...this.plan.thresholds },
      timezone: this.config.timezone,
      weatherLoaded: Boolean(this.weather),
      weatherFetchedAt: this.weather?.fetchedAt || null,
      weatherAttribution: this.weather?.attribution || null,
      partners: this.config.partners.map((p) => ({
        id: p.id,
        name: p.name,
        origin: p.origin,
        networkUrl: p.networkUrl,
        noticesUrl: p.noticesUrl,
        decision: this.partnerState[p.id].decision,
        status: this.partnerState[p.id].answer?.status || "unknown",
        reason: this.partnerState[p.id].answer?.reason || "Awaiting consent.",
      })),
      disclaimer: "The product label and local law come first.",
    };
  }

  setPlan(patch) {
    if (!patch || typeof patch !== "object") {
      return { ok: false, reason: "Plan update must be an object." };
    }
    const nextCell = patch.cell !== undefined ? String(patch.cell).trim() : this.plan.cell;
    if (!isValidCellId(nextCell)) {
      return { ok: false, reason: "Invalid cell ID (expected row:col, e.g. 21:32)." };
    }
    const nextDate = patch.date !== undefined ? String(patch.date).trim() : this.plan.date;
    if (!isValidIsoDate(nextDate)) {
      return { ok: false, reason: "Invalid date (expected YYYY-MM-DD)." };
    }
    const nextStart = patch.start !== undefined ? String(patch.start).trim() : this.plan.start;
    if (!isValidTimeHHMM(nextStart)) {
      return { ok: false, reason: "Invalid start time (expected HH:MM)." };
    }
    const nextDur = patch.durationMin !== undefined ? Number(patch.durationMin) : this.plan.durationMin;
    if (!Number.isInteger(nextDur) || nextDur < 15 || nextDur > 720) {
      return { ok: false, reason: "Duration must be an integer between 15 and 720 minutes." };
    }
    const cellChanged = nextCell !== this.plan.cell;
    const queryChanged =
      cellChanged || nextDate !== this.plan.date || nextStart !== this.plan.start || nextDur !== this.plan.durationMin;

    this.plan.cell = nextCell;
    this.plan.date = nextDate;
    this.plan.start = nextStart;
    this.plan.durationMin = nextDur;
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
      // Re-evaluate already-consented partners locally against the new cell/date without extra calls
      for (const p of this.config.partners) {
        const st = this.partnerState[p.id];
        if (st.decision === "allowed" && st.terms) {
          st.answer = evaluateBeekeeper({
            cell: this.plan.cell,
            date: this.plan.date,
            durationMin: this.plan.durationMin,
            terms: st.terms,
            weather: this.weather,
            requestId: this.plan.requestId,
          });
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
    return { ok: true, plan: this.getPlanState() };
  }

  /**
   * Mark visitor consent obtained for a partner (called by runtime onConsent hook).
   */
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
    } else if (decision === "decline") {
      st.consentedInTurn = false;
      st.decision = "declined";
      st.terms = null;
      st.answer = { status: "unknown", reason: "Visitor declined consent card." };
      this.recomputeAndRender();
    }
  }

  /**
   * Record a structured partner answer (called by website_record_answer).
   * Validates schema and requestId; rejects silently fabricated/mismatched entries as unknown.
   */
  recordAnswer(entry) {
    if (!entry || typeof entry !== "object") {
      return { ok: false, reason: "Answer must be an object." };
    }
    const partner = this.config.partners.find((p) => p.id === entry.partnerId || p.name === entry.partnerId);
    if (!partner) {
      return { ok: false, reason: `Unknown partnerId: ${String(entry.partnerId)}` };
    }
    const st = this.partnerState[partner.id];
    if (entry.requestId !== this.plan.requestId) {
      st.answer = {
        status: "unknown",
        reason: `Mismatched requestId (got ${String(entry.requestId)}, expected ${this.plan.requestId}).`,
      };
      this.recomputeAndRender();
      return { ok: false, reason: st.answer.reason, recordedStatus: "unknown" };
    }
    if (!["not_affected", "windows", "no_window", "unknown"].includes(entry.status)) {
      st.answer = { status: "unknown", reason: `Invalid partner status: ${String(entry.status)}.` };
      this.recomputeAndRender();
      return { ok: false, reason: st.answer.reason, recordedStatus: "unknown" };
    }
    st.claimedByAgent = {
      status: entry.status,
      reason: String(entry.reason || ""),
      requestId: entry.requestId,
      termsDigest: entry.termsDigest || null,
      claimedTerms: entry.terms || null,
    };
    if (entry.status === "unknown") {
      st.answer = { status: "unknown", reason: entry.reason || "Partner did not answer.", requestId: entry.requestId };
    }
    this.recomputeAndRender();
    return { ok: true, partnerId: partner.id, pendingVerification: true };
  }

  /**
   * Authoritative window calculation.
   * For AI-recorded partner claims, fetches each CONSENTED partner's public terms.json
   * to verify the model did not distort the partner's answer. Unconsented partners NEVER get fetched.
   */
  async findWindowsAuthoritative() {
    for (const p of this.config.partners) {
      const st = this.partnerState[p.id];
      if (st.decision !== "allowed" && !st.consentedInTurn) {
        if (st.decision !== "declined") {
          st.answer = { status: "unknown", reason: "Awaiting visitor consent." };
        }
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
          st.answer = { status: "unknown", reason: `Could not reach ${p.name}: ${err.message}` };
          continue;
        }
      }
      if (st.claimedByAgent && st.claimedByAgent.claimedTerms) {
        const check = verifyTermsMatch(st.claimedByAgent.claimedTerms, st.terms);
        if (!check.match) {
          st.answer = { status: "unknown", reason: check.reason };
          continue;
        }
      }
      st.answer = evaluateBeekeeper({
        cell: this.plan.cell,
        date: this.plan.date,
        durationMin: this.plan.durationMin,
        terms: st.terms,
        weather: this.weather,
        requestId: this.plan.requestId,
      });
    }
    return this.recomputeAndRender();
  }

  /**
   * Direct user consent action in "Check without AI" flow.
   * ZERO network request occurs before the visitor clicks Allow!
   */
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
        st.answer = evaluateBeekeeper({
          cell: this.plan.cell,
          date: this.plan.date,
          durationMin: this.plan.durationMin,
          terms: st.terms,
          weather: this.weather,
          requestId: this.plan.requestId,
        });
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
    st.answer = { status: "unknown", reason: "Declined by you. No request was sent. Silence is not consent." };
    this.recomputeAndRender();
  }

  recomputeAndRender() {
    const beekeepers = this.config.partners.map((p) => ({
      id: p.id,
      name: p.shortName,
      answer: this.partnerState[p.id].answer || { status: "unknown", reason: "Awaiting visitor consent." },
    }));

    this.lastResult = computeCommonWindows({
      cell: this.plan.cell,
      date: this.plan.date,
      desiredStartLocal: this.plan.start,
      durationMin: this.plan.durationMin,
      weather: this.weather,
      thresholds: this.plan.thresholds,
      beekeepers,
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
      tag.textContent = "AWAITING CONSENT";
      headline.textContent = 'Click "Check without AI" to review consent cards for Ada, Tomas, and June.';
      detail.textContent = "No requests have been sent to any beekeeper site yet. Silence is never consent.";
      return;
    }

    const allAwaiting = this.config.partners.every((p) => this.partnerState[p.id].decision === "awaiting");
    if (allAwaiting) {
      tag.textContent = "AWAITING CONSENT";
      headline.textContent = "Approve or decline each beekeeper card below to check windows.";
      detail.textContent = "Zero requests have been sent to beekeeper sites yet.";
      return;
    }

    if (r.overallStatus === "ok") {
      banner.classList.add("status-ok");
      tag.textContent = "WINDOW MATCHES";
      headline.textContent = r.summary;
      detail.textContent = `All 3 beekeeper sites responded. Forecast fetched for cell ${r.cell} center only.`;
    } else if (r.overallStatus === "reschedule") {
      tag.textContent = "RESCHEDULE SUGGESTED";
      headline.textContent = r.summary;
      detail.textContent = r.desiredConflicts.join(" · ");
    } else if (r.overallStatus === "no_window") {
      banner.classList.add("status-no_window");
      tag.textContent = "NO WINDOW";
      headline.textContent = "No safe window in this forecast";
      detail.textContent = r.desiredConflicts.join(" · ") || r.summary;
    } else {
      tag.textContent = "UNKNOWN / UNCONFIRMED";
      headline.textContent = r.summary;
      detail.textContent = this.weatherError
        ? `Weather unavailable (${this.weatherError}). Silence and missing forecasts are never treated as agreement.`
        : "Silence, declined cards, errors, stale terms (>30 days), and missing forecasts are never treated as agreement.";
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
      pill.textContent = status.replace("_", " ");
      top.append(titleBox, pill);

      const payDiv = document.createElement("div");
      payDiv.className = "consent-payload";
      payDiv.textContent = `Would send: cell=${payload.cell} · date=${payload.date} · start=${payload.start} · ${payload.durationMin}m`;

      const ansDiv = document.createElement("div");
      ansDiv.className = "partner-answer";
      if (st.decision === "awaiting") {
        ansDiv.textContent = "Waiting for your decision. No request sent yet.";
      } else if (st.answer) {
        if (st.answer.status === "windows" && st.answer.windows?.[0]) {
          ansDiv.textContent = `Allowed: ${st.answer.windows[0].startLocal}–${st.answer.windows[0].endLocal} (${st.answer.reason})`;
        } else if (st.answer.status === "not_affected") {
          ansDiv.textContent = "Not affected — cell is outside this apiary's notice block.";
        } else {
          ansDiv.textContent = st.answer.reason || st.answer.status;
        }
      }

      const btns = document.createElement("div");
      btns.className = "partner-btns";
      const allowBtn = document.createElement("button");
      allowBtn.type = "button";
      allowBtn.className = "btn-allow";
      allowBtn.textContent = st.decision === "allowed" ? "Re-check" : "Allow check";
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
      siteLink.textContent = "Notices ↗";

      btns.append(allowBtn, declineBtn, siteLink);
      card.append(top, payDiv, ansDiv, btns);
      return card;
    });
    host.replaceChildren(...cards);
  }

  renderGridMap() {
    const container = document.querySelector("#grid-map-container");
    if (!container) return;
    const W = 560;
    const H = 310;
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", "Interactive coarse 5km grid map of demo region 39 to 41N, -98 to -94E");
    svg.classList.add("svg-grid-map");

    // Grid lines
    for (let r = 0; r <= ROWS; r += 4) {
      const y = (r / ROWS) * H;
      const l = document.createElementNS(ns, "line");
      l.setAttribute("x1", "0"); l.setAttribute("x2", String(W));
      l.setAttribute("y1", String(y)); l.setAttribute("y2", String(y));
      l.setAttribute("stroke", "#b5a990"); l.setAttribute("stroke-opacity", "0.35");
      svg.appendChild(l);
    }
    for (let c = 0; c <= COLS; c += 4) {
      const x = (c / COLS) * W;
      const l = document.createElementNS(ns, "line");
      l.setAttribute("x1", String(x)); l.setAttribute("x2", String(x));
      l.setAttribute("y1", "0"); l.setAttribute("y2", String(H));
      l.setAttribute("stroke", "#b5a990"); l.setAttribute("stroke-opacity", "0.35");
      svg.appendChild(l);
    }

    // Draw each consented beekeeper's coarse 3x3 notice block ONLY after consent!
    for (const p of this.config.partners) {
      const st = this.partnerState[p.id];
      if (!st.terms || st.decision !== "allowed") continue;
      for (const cid of st.terms.cells) {
        if (!isValidCellId(cid)) continue;
        const rect = cellToRect(cid, W, H);
        const el = document.createElementNS(ns, "rect");
        el.setAttribute("x", rect.x.toFixed(1));
        el.setAttribute("y", rect.y.toFixed(1));
        el.setAttribute("width", Math.max(rect.w, 6).toFixed(1));
        el.setAttribute("height", Math.max(rect.h, 6).toFixed(1));
        el.setAttribute("fill", p.color);
        el.setAttribute("fill-opacity", "0.28");
        el.setAttribute("stroke", p.color);
        el.setAttribute("stroke-width", "0.8");
        const t = document.createElementNS(ns, "title");
        t.textContent = `${p.name} notice cell ${cid}`;
        el.appendChild(t);
        svg.appendChild(el);
      }
    }

    // Draw farmer's selected coarse cell
    if (isValidCellId(this.plan.cell)) {
      const rect = cellToRect(this.plan.cell, W, H);
      const sel = document.createElementNS(ns, "rect");
      sel.setAttribute("x", rect.x.toFixed(1));
      sel.setAttribute("y", rect.y.toFixed(1));
      sel.setAttribute("width", Math.max(rect.w, 8).toFixed(1));
      sel.setAttribute("height", Math.max(rect.h, 8).toFixed(1));
      sel.setAttribute("fill", "#1f4531");
      sel.setAttribute("fill-opacity", "0.35");
      sel.setAttribute("stroke", "#1f4531");
      sel.setAttribute("stroke-width", "2.6");
      const title = document.createElementNS(ns, "title");
      title.textContent = `Your field cell: ${this.plan.cell} (>=5x5 km)`;
      sel.appendChild(title);
      svg.appendChild(sel);

      const lbl = document.createElementNS(ns, "text");
      lbl.setAttribute("x", String(Math.min(Math.max(rect.x + 12, 8), W - 110)));
      lbl.setAttribute("y", String(Math.max(rect.y - 6, 16)));
      lbl.setAttribute("font-size", "11");
      lbl.setAttribute("font-family", "monospace");
      lbl.setAttribute("font-weight", "700");
      lbl.setAttribute("fill", "#1f4531");
      lbl.textContent = `Field ${this.plan.cell}`;
      svg.appendChild(lbl);
    }

    const cap = document.createElementNS(ns, "text");
    cap.setAttribute("x", "8");
    cap.setAttribute("y", String(H - 8));
    cap.setAttribute("font-size", "10");
    cap.setAttribute("font-family", "monospace");
    cap.setAttribute("fill", "#4e564a");
    cap.textContent = `${REGION.south}–${REGION.north}°N, ${REGION.west}–${REGION.east}°E · click anywhere to pick field cell`;
    svg.appendChild(cap);

    svg.addEventListener("click", (ev) => {
      const box = svg.getBoundingClientRect();
      const rx = (ev.clientX - box.left) / box.width;
      const ry = (ev.clientY - box.top) / box.height;
      const lon = REGION.west + rx * (REGION.east - REGION.west);
      const lat = REGION.north - ry * (REGION.north - REGION.south);
      if (inRegion(lat, lon)) {
        this.setPlan({ cell: cellIdOf(lat, lon) });
      }
    });

    container.replaceChildren(svg);
  }

  renderRibbon() {
    const body = document.querySelector("#ribbon-body");
    const weatherMeta = document.querySelector("#weather-meta");
    if (!body) return;

    if (weatherMeta) {
      if (this.weather) {
        const sun = this.weather.dailySunset?.[this.plan.date]?.slice(11, 16) || "n/a";
        weatherMeta.textContent = `Open-Meteo · Sunset ${sun} (${this.weather.timezone}) · Fetched ${this.weather.fetchedAt.slice(11, 16)} UTC`;
      } else if (this.weatherError) {
        weatherMeta.textContent = `Forecast unavailable: ${this.weatherError}`;
      } else {
        weatherMeta.textContent = "Loading Open-Meteo forecast for cell center…";
      }
    }

    const r = this.lastResult;
    if (!r || !r.timeline) {
      body.replaceChildren();
      return;
    }

    const sunsetHour = r.sunsetLocal ? r.sunsetLocal.slice(0, 2) : null;
    const rows = r.timeline.map((slot) => {
      const row = document.createElement("div");
      row.className = "ribbon-row";
      if (slot.isDesired) row.classList.add("is-desired");
      if (sunsetHour && slot.localHour.startsWith(sunsetHour + ":")) row.classList.add("is-sunset");

      const hCell = document.createElement("span");
      hCell.className = "rb-hour";
      hCell.textContent = slot.localHour;

      row.appendChild(hCell);

      for (const p of this.config.partners) {
        const b = document.createElement("span");
        const st = slot.beekeepers[p.id] || "unknown";
        b.className = `rb-band band-${st}`;
        const label =
          st === "open" ? "OPEN" : st === "partial" ? "PART" : st === "blocked" ? "CLOSED" : st === "not_affected" ? "N/A" : "UNKNOWN";
        b.textContent = label;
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
        resCell.textContent = "UNCONF";
      } else if (slot.common) {
        resCell.className = "rb-result res-common";
        resCell.textContent = "COMMON";
      } else {
        resCell.className = "rb-result res-no";
        resCell.textContent = "—";
      }

      row.append(windCell, resCell);
      return row;
    });

    body.replaceChildren(...rows);
  }

  renderCommonWindows() {
    const list = document.querySelector("#common-windows-list");
    const recEl = document.querySelector("#sent-receipts");
    if (!list) return;

    const r = this.lastResult;
    if (!r || !r.allResponded || !r.weatherOk) {
      const p = document.createElement("p");
      p.className = "meta";
      p.textContent = "Approve all three beekeeper cards and wait for the weather forecast to unlock common windows.";
      list.replaceChildren(p);
    } else if (r.commonWindows.length === 0) {
      const p = document.createElement("p");
      p.className = "partner-answer";
      p.textContent = "No safe window in this forecast";
      list.replaceChildren(p);
    } else {
      const nodes = r.commonWindows.map((w) => {
        const box = document.createElement("div");
        box.className = "window-choice";
        const time = document.createElement("strong");
        time.textContent = `${w.startLocal}–${w.endLocal}`;
        const sub = document.createElement("span");
        sub.className = "meta";
        sub.textContent = `${w.durationMin} min available on ${r.date}`;
        const sendRow = document.createElement("div");
        sendRow.className = "partner-btns";
        for (const p of this.config.partners) {
          const st = this.partnerState[p.id];
          if (st.answer?.status === "not_affected") continue;
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "btn-allow";
          btn.textContent = `Notify ${p.shortName}`;
          btn.addEventListener("click", () => this.openNoticeWindow(p, w));
          sendRow.appendChild(btn);
        }
        if (sendRow.children.length === 0) {
          const na = document.createElement("span");
          na.className = "meta";
          na.textContent = "No affected apiaries in this cell.";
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
          div.textContent = `${rc.partnerName}: notice code ${rc.code} returned (Demo: saved in this browser. No message was sent to a person.)`;
          return div;
        })
      );
    }
  }

  openNoticeWindow(partner, win) {
    const start = win.startLocal;
    const end = win.endLocal;
    const url = new URL("./index.html", partner.origin);
    url.searchParams.set("leave_notice", "1");
    url.searchParams.set("cell", this.plan.cell);
    url.searchParams.set("date", this.plan.date);
    url.searchParams.set("start", start);
    url.searchParams.set("end", end);
    url.searchParams.set("durationMin", String(this.plan.durationMin));
    url.searchParams.set("requestId", this.plan.requestId);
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

  async runCheckWithoutAi() {
    // Scroll to consent cards and focus the first card's Allow button so user can approve each explicitly
    document.querySelector("#consent-area")?.scrollIntoView({ behavior: "smooth", block: "start" });
    this.recomputeAndRender();
    const firstAllow = document.querySelector("#partner-cards .btn-allow");
    firstAllow?.focus();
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
      if (statusEl) statusEl.textContent = "Packaging runtime files locally (no coordinates leave your browser)…";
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
    q("#btn-recheck-weather")?.addEventListener("click", () => this.loadWeather());
    q("#btn-cell-west")?.addEventListener("click", () => this.setPlan({ cell: this.config.defaultCell }));
    q("#btn-cell-east")?.addEventListener("click", () => this.setPlan({ cell: this.config.eastCell }));

    q("#plan-cell")?.addEventListener("change", (e) => this.setPlan({ cell: e.target.value }));
    q("#plan-date")?.addEventListener("change", (e) => this.setPlan({ date: e.target.value }));
    q("#plan-start")?.addEventListener("change", (e) => this.setPlan({ start: e.target.value }));
    q("#plan-duration")?.addEventListener("change", (e) => this.setPlan({ durationMin: Number(e.target.value) }));
    q("#thr-wind")?.addEventListener("input", (e) => this.setPlan({ maxWindKmh: Number(e.target.value) }));
    q("#thr-rain")?.addEventListener("input", (e) => this.setPlan({ maxPrecipMm: Number(e.target.value) }));

    q("#btn-convert-gps")?.addEventListener("click", () => {
      const raw = q("#local-gps")?.value || "";
      const msg = q("#local-gps-msg");
      const m = raw.match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/);
      if (!m) {
        if (msg) msg.textContent = "Use format: 39.95, -96.05";
        return;
      }
      const lat = Number(m[1]);
      const lon = Number(m[2]);
      if (!inRegion(lat, lon)) {
        if (msg) msg.textContent = `Outside demo region (${REGION.south}–${REGION.north}°N, ${REGION.west}–${REGION.east}°E).`;
        return;
      }
      const cid = cellIdOf(lat, lon);
      q("#local-gps").value = ""; // forget exact point immediately!
      this.setPlan({ cell: cid });
      if (msg) msg.textContent = `Converted locally to coarse cell ${cid} and cleared.`;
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
