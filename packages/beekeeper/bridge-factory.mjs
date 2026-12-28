// Factory for shared bridge actions (get_terms, check_window, leave_notice) on beekeeper sites.
// get_terms and check_window are public reads ("*").
// leave_notice is strictly restricted to the exact farmer origin and opens a confirmation window.

import { validateTerms, computeTermsDigest } from "./terms.mjs";
import { evaluateBeekeeper, listExceptions } from "./windows.mjs";
import { fetchCellForecast } from "./weather.mjs";
import { isValidCellId } from "./grid.mjs";
import { createLeaveNoticeDefinition } from "./write-window-factory.mjs";

export function registerBeekeeperBridge(actions, config) {
  let cachedTerms = null;

  async function loadTerms() {
    if (cachedTerms) return cachedTerms;
    const url = new URL("../terms.json", import.meta.url).href.replace(/\/lib\/terms\.json$/, "/terms.json");
    // Resolve relative to site root (parent of bridge/ or lib/)
    const candidate = new URL("../terms.json", import.meta.url).href;
    const res = await fetch(candidate, { cache: "no-store" });
    if (!res.ok) throw new Error(`terms.json returned HTTP ${res.status}`);
    const raw = await res.json();
    const v = validateTerms(raw);
    if (!v.ok) throw new Error(`Invalid terms.json: ${v.errors.join(" ")}`);
    cachedTerms = v.terms;
    return cachedTerms;
  }

  actions.register({
    name: "get_terms",
    description: `Read ${config.name}'s published coarse notice cells (3x3 block, >=5x5 km each), timing rules, updated date, and content digest. No exact hive coordinates exist.`,
    effect: "read",
    availability: "bridge",
    callerOrigins: ["*"],
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
    execute: async () => {
      const terms = await loadTerms();
      return {
        apiaryId: config.id,
        apiaryName: config.name,
        cellsCount: terms.cells.length,
        cells: terms.cells,
        minNoticeHours: terms.minNoticeHours,
        earliestAfterSunsetMin: terms.earliestAfterSunsetMin,
        latestLocal: terms.latestLocal,
        closedDates: terms.closedDates,
        updated: terms.updated,
        termsDigest: computeTermsDigest(terms),
      };
    },
  });

  actions.register({
    name: "check_window",
    description: `Check whether a coarse cell and date hit ${config.name}'s notice zone. Call this once for checks (no need to also call get_terms). Returns compact status, window, reason, updated, and termsDigest.`,
    effect: "read",
    availability: "bridge",
    callerOrigins: ["*"],
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["cell", "date"],
      properties: {
        cell: { type: "string", description: "Coarse grid cell ID (such as P27)." },
        date: { type: "string", format: "date", description: "Date (YYYY-MM-DD)." },
        start: { type: "string", description: "Start HH:MM local (optional)." },
        durationMin: { type: "integer", minimum: 15, maximum: 720, description: "Minutes (default 60)." },
        requestId: { type: "string", maxLength: 64, description: "Request ID." },
      },
    },
    execute: async (args) => {
      const terms = await loadTerms();
      let weather = null;
      if (terms.earliestAfterSunsetMin !== null && isValidCellId(args.cell)) {
        try {
          weather = await fetchCellForecast(args.cell);
        } catch {
          weather = null;
        }
      }
      const ans = evaluateBeekeeper({
        cell: args.cell,
        date: args.date,
        durationMin: Number(args.durationMin) || 60,
        terms,
        weather,
        requestId: args.requestId || null,
      });
      const w0 = ans.windows?.[0];
      return {
        apiaryId: config.id,
        status: ans.status,
        window: w0 ? (w0.durationMin >= 1440 ? "any hour" : `${w0.startLocal}-${w0.endLocal}`) : null,
        reason: ans.reason,
        requestId: ans.requestId,
        updated: ans.updated,
        termsDigest: ans.termsDigest,
      };
    },
  });

  actions.register({
    name: "ask_exception",
    description: `Ask whether ${config.name} can make an exception on a date. Returns only the exceptions ${config.name} agreed to in advance, each with its window on that date or why it is not possible.`,
    effect: "read",
    availability: "bridge",
    callerOrigins: ["*"],
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["cell", "date"],
      properties: {
        cell: { type: "string", description: "Coarse grid cell (such as P27)." },
        date: { type: "string", format: "date", description: "Date (YYYY-MM-DD)." },
        durationMin: { type: "integer", minimum: 15, maximum: 720, description: "Minutes (default 60)." },
        requestId: { type: "string", maxLength: 64, description: "Request ID." },
      },
    },
    execute: async (args) => {
      const terms = await loadTerms();
      const weather = await fetchCellForecast(args.cell).catch(() => null);
      return {
        apiaryId: config.id,
        requestId: args.requestId || null,
        exceptions: listExceptions({
          terms, weather, cell: args.cell, date: args.date, durationMin: Number(args.durationMin) || 60,
        }),
        termsDigest: computeTermsDigest(terms),
      };
    },
  });

  if (config.farmerOrigin) {
    actions.register(createLeaveNoticeDefinition(config));
  }
}
