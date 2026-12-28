// Shared client logic for independent beekeeper sites (Ada, Tomas, June).
// Never receives, computes, or stores exact hive coordinates.
// All notices are stored locally in this browser (localStorage).

import { ROWS, COLS, cellToRect, isValidCellId } from "./grid.mjs";
import { validateTerms, computeTermsDigest, isTermsStale, termsAgeDays } from "./terms.mjs";
import { evaluateBeekeeper, listExceptions, summarizeRule } from "./windows.mjs";
import { loadNotices, saveNotice, clearNotices, queryNearbyNotices } from "./notices.mjs";
import { fetchCellForecast } from "./weather.mjs";

export class BeekeeperApp {
  static page = null;

  constructor(config) {
    this.config = config;
    this.terms = null;
    this.termsDigest = null;
    this.termsValid = false;
    this.termsErrors = [];
    this.weatherCache = new Map();
  }

  static async init(config) {
    const app = new BeekeeperApp(config);
    BeekeeperApp.page = app;
    await app.loadTerms();
    app.render();
    app.bindEvents();
    return app;
  }

  async loadTerms() {
    try {
      const termsUrl = this.config?.termsUrl || "./terms.json";
      const r = await fetch(termsUrl, { cache: "no-store" });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const raw = await r.json();
      const v = validateTerms(raw);
      if (!v.ok) {
        this.termsValid = false;
        this.termsErrors = v.errors;
        return;
      }
      this.terms = v.terms;
      this.termsDigest = computeTermsDigest(v.terms);
      this.termsValid = true;
      this.termsErrors = [];
    } catch (err) {
      this.termsValid = false;
      this.termsErrors = [String(err?.message || err)];
    }
  }

  getState() {
    const stale = this.termsValid ? isTermsStale(this.terms) : true;
    const notices = this.termsValid ? loadNotices(this.config.id) : [];
    const nearby = this.termsValid ? queryNearbyNotices(this.config.id, this.terms.cells) : [];
    return {
      apiaryId: this.config.id,
      apiaryName: this.config.name,
      fictional: true,
      termsValid: this.termsValid,
      termsStale: stale,
      termsAgeDays: this.termsValid ? Number(termsAgeDays(this.terms).toFixed(1)) : null,
      termsDigest: this.termsDigest,
      terms: this.terms,
      ruleSummary: this.termsValid ? summarizeRule(this.terms) : "unconfirmed",
      noticeCount: notices.length,
      nearbyNoticeCount: nearby.length,
      notices: nearby,
      disclaimer: "The product label and local law come first.",
      demoNote: "Demo: saved in this browser. No message was sent to a person.",
    };
  }

  async checkWindow({ cell, date, start = "14:00", durationMin = 60, requestId = null }) {
    if (!this.termsValid) {
      return { status: "unknown", reason: "Terms unavailable or invalid.", requestId };
    }
    let weather = null;
    if (this.terms.earliestAfterSunsetMin !== null && isValidCellId(cell)) {
      if (this.weatherCache.has(cell)) {
        weather = this.weatherCache.get(cell);
      } else {
        try {
          weather = await fetchCellForecast(cell);
          this.weatherCache.set(cell, weather);
        } catch {
          weather = null;
        }
      }
    }
    const ans = evaluateBeekeeper({
      cell,
      date,
      durationMin: Number(durationMin) || 60,
      terms: this.terms,
      weather,
      requestId,
    });
    const w0 = ans.windows?.[0];
    return {
      apiaryId: this.config.id,
      status: ans.status,
      window: w0 ? (w0.durationMin >= 1440 ? "any hour" : `${w0.startLocal}-${w0.endLocal}`) : null,
      reason: ans.reason,
      requestId: ans.requestId,
      updated: ans.updated,
      termsDigest: ans.termsDigest,
    };
  }

  async askException({ cell, date, durationMin = 60, requestId = null }) {
    if (!this.termsValid) return { requestId, exceptions: [], reason: "Terms unavailable or invalid." };
    const weather = await fetchCellForecast(cell).catch(() => null);
    return {
      apiaryId: this.config.id,
      requestId,
      exceptions: listExceptions({ terms: this.terms, weather, cell, date, durationMin: Number(durationMin) || 60 }),
      termsDigest: this.termsDigest,
    };
  }

  getNearbyNotices({ date = null } = {}) {
    if (!this.termsValid) {
      return { ok: false, reason: "Published terms could not be loaded.", notices: [] };
    }
    const list = queryNearbyNotices(this.config.id, this.terms.cells, { date });
    return {
      ok: true,
      apiaryName: this.config.name,
      date,
      count: list.length,
      notices: list,
      answer:
        list.length === 0
          ? `No spray notices are saved in this browser for ${this.config.name}'s notice cells${date ? ` on ${date}` : ""}.`
          : `${list.length} spray notice(s) saved in this browser affect ${this.config.name}'s notice cells.`,
      demoNote: "Demo: saved in this browser. No message was sent to a person.",
    };
  }

  recordNoticeLocal(input) {
    const res = saveNotice(this.config.id, input, { prefix: this.config.codePrefix || "BYS" });
    if (res.ok) this.renderNotices();
    return res;
  }

  render() {
    if (typeof document === "undefined") return;
    const ruleEl = document.querySelector("#bk-rule-summary");
    if (ruleEl) {
      ruleEl.textContent = this.termsValid ? summarizeRule(this.terms) : "Terms unavailable";
    }
    const metaEl = document.querySelector("#bk-terms-meta");
    if (metaEl && this.termsValid) {
      const stale = isTermsStale(this.terms);
      metaEl.textContent = `Updated ${this.terms.updated.slice(0, 10)} (${stale ? "UNCONFIRMED: older than 30 days" : "current"}) · Digest ${this.termsDigest}`;
    }
    const cellsEl = document.querySelector("#bk-cells-list");
    if (cellsEl && this.termsValid) {
      cellsEl.replaceChildren(
        ...this.terms.cells.map((c) => {
          const li = document.createElement("li");
          li.textContent = c;
          return li;
        })
      );
    }
    this.renderGridSvg();
    this.renderNotices();
  }

  renderGridSvg() {
    const container = document.querySelector("#bk-grid-map");
    if (!container || !this.termsValid) return;
    const W = 540;
    const H = 300;
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    // Zoom to the notice zone; the squares keep their real grid.
    const zone = this.terms.cells.map((c) => cellToRect(c, W, H));
    const zx = Math.min(...zone.map((r) => r.x)) - 62;
    const zy = Math.min(...zone.map((r) => r.y)) - 34;
    svg.setAttribute("viewBox", `${zx} ${zy} 154 88`);
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", `Coarse 5km grid showing ${this.config.name} 3x3 notice block`);
    svg.classList.add("bk-svg-map");

    // Subtle background grid lines (every 4 cells)
    for (let r = 0; r < ROWS; r += 1) {
      const y = (r / ROWS) * H;
      const line = document.createElementNS(ns, "line");
      line.setAttribute("x1", "0"); line.setAttribute("x2", String(W));
      line.setAttribute("y1", String(y)); line.setAttribute("y2", String(y));
      line.setAttribute("stroke", "currentColor");
      line.setAttribute("stroke-opacity", "0.22");
      line.setAttribute("stroke-width", "0.3");
      svg.appendChild(line);
    }
    for (let c = 0; c < COLS; c += 1) {
      const x = (c / COLS) * W;
      const line = document.createElementNS(ns, "line");
      line.setAttribute("x1", String(x)); line.setAttribute("x2", String(x));
      line.setAttribute("y1", "0"); line.setAttribute("y2", String(H));
      line.setAttribute("stroke", "currentColor");
      line.setAttribute("stroke-opacity", "0.22");
      line.setAttribute("stroke-width", "0.3");
      svg.appendChild(line);
    }

    // Notice cells
    for (const cid of this.terms.cells) {
      const rectInfo = cellToRect(cid, W, H);
      const rect = document.createElementNS(ns, "rect");
      rect.setAttribute("x", rectInfo.x.toFixed(1));
      rect.setAttribute("y", rectInfo.y.toFixed(1));
      rect.setAttribute("width", Math.max(rectInfo.w, 6).toFixed(1));
      rect.setAttribute("height", Math.max(rectInfo.h, 6).toFixed(1));
      rect.setAttribute("fill", this.config.accentHex || "#8a5a10");
      rect.setAttribute("fill-opacity", "0.62");
      rect.setAttribute("stroke", this.config.accentHex || "#8a5a10");
      rect.setAttribute("stroke-width", "0.5");
      const title = document.createElementNS(ns, "title");
      title.textContent = `Notice cell ${cid} (>=5x5 km)`;
      rect.appendChild(title);
      svg.appendChild(rect);
    }

    // Saved notice cells highlighted with crisp outline
    const notices = loadNotices(this.config.id);
    for (const n of notices) {
      if (!isValidCellId(n.cell)) continue;
      const rectInfo = cellToRect(n.cell, W, H);
      const ring = document.createElementNS(ns, "rect");
      ring.setAttribute("x", rectInfo.x.toFixed(1));
      ring.setAttribute("y", rectInfo.y.toFixed(1));
      ring.setAttribute("width", Math.max(rectInfo.w, 6).toFixed(1));
      ring.setAttribute("height", Math.max(rectInfo.h, 6).toFixed(1));
      ring.setAttribute("fill", "none");
      ring.setAttribute("stroke", "#1b211c");
      ring.setAttribute("stroke-width", "1");
      svg.appendChild(ring);
    }

    container.replaceChildren(svg);
  }

  renderNotices() {
    const tbody = document.querySelector("#bk-notices-body");
    const empty = document.querySelector("#bk-notices-empty");
    const countEl = document.querySelector("#bk-notices-count");
    if (!tbody && !countEl) return;

    const notices = loadNotices(this.config.id);
    if (countEl) countEl.textContent = String(notices.length);

    if (empty) empty.hidden = notices.length > 0;
    if (!tbody) return;
    tbody.replaceChildren(
      ...notices.map((n) => {
        const tr = document.createElement("tr");
        for (const val of [n.code, n.cell, n.date, `${n.start}–${n.end}`, n.exceptionLabel || "Usual rule"]) {
          const td = document.createElement("td");
          td.textContent = String(val);
          tr.appendChild(td);
        }
        return tr;
      })
    );
  }

  bindEvents() {
    if (typeof document === "undefined") return;
    const clearBtn = document.querySelector("#bk-clear-notices");
    if (clearBtn) {
      clearBtn.addEventListener("click", () => {
        clearNotices(this.config.id);
        this.render();
      });
    }
    const refreshBtn = document.querySelector("#bk-refresh-notices");
    if (refreshBtn) {
      refreshBtn.addEventListener("click", () => {
        this.render();
      });
    }
    const checkBtn = document.querySelector("#bk-check-nearby");
    if (checkBtn) {
      checkBtn.addEventListener("click", () => {
        const out = document.querySelector("#bk-nearby-result");
        const res = this.getNearbyNotices();
        if (out) out.textContent = res.answer;
      });
    }
    const rawJsonBtn = document.querySelector("#bk-toggle-terms-json");
    if (rawJsonBtn) {
      rawJsonBtn.addEventListener("click", () => {
        const pre = document.querySelector("#bk-terms-json");
        if (!pre) return;
        pre.hidden = !pre.hidden;
        if (!pre.hidden && this.termsValid) {
          pre.textContent = JSON.stringify(this.terms, null, 2);
        }
      });
    }
    window.addEventListener("storage", () => this.render());
  }
}
