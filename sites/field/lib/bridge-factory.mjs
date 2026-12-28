// Factory for shared bridge actions (get_terms, check_window, leave_notice) on beekeeper sites.
// get_terms and check_window are public reads ("*").
// leave_notice is strictly restricted to the exact farmer origin and opens a confirmation window.

import { validateTerms, computeTermsDigest } from "./terms.mjs";
import { evaluateBeekeeper } from "./windows.mjs";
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
        terms,
        termsDigest: computeTermsDigest(terms),
        termsUrl: new URL("../terms.json", import.meta.url).href,
        disclaimer: "The product label and local law come first.",
      };
    },
  });

  actions.register({
    name: "check_window",
    description: `Check whether a farmer's coarse grid cell, date, start time, and duration intersect ${config.name}'s notice zone and rules. Returns not_affected, windows, no_window, or unknown plus termsDigest.`,
    effect: "read",
    availability: "bridge",
    callerOrigins: ["*"],
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["cell", "date"],
      properties: {
        cell: { type: "string", description: "Coarse grid cell ID (row:col)." },
        date: { type: "string", format: "date", description: "Planned spray date (YYYY-MM-DD)." },
        start: { type: "string", description: "Desired start time HH:MM local (optional)." },
        durationMin: { type: "integer", minimum: 15, maximum: 720, description: "Duration in minutes (default 60)." },
        requestId: { type: "string", maxLength: 64, description: "Request correlation ID." },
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
      return {
        apiaryId: config.id,
        apiaryName: config.name,
        ...ans,
        terms,
        disclaimer: "The product label and local law come first.",
      };
    },
  });

  if (config.farmerOrigin) {
    actions.register(createLeaveNoticeDefinition(config));
  }
}
