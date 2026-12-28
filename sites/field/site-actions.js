import { App } from "./app.js";

export function registerActions(actions) {
  actions.register({
    name: "get_plan",
    description:
      "Read the farmer's current draft spray plan (requestId, coarse cell ID, date, start time, durationMin, thresholds, weather status, and the three beekeeper partner links). Contains zero exact field coordinates, crops, or chemicals.",
    effect: "read",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    execute: async () => {
      if (!App.page) throw new Error("Page not ready.");
      return App.page.getPlanState();
    },
  });

  actions.register({
    name: "set_plan",
    description:
      "Update the draft spray plan (coarse cell ID, date, start time, durationMin, or wind/rain thresholds). Call only when the farmer asks to change plan parameters. Never pass GPS coordinates, crop names, or chemicals.",
    effect: "write",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        cell: { type: "string", description: "Coarse grid cell ID (row:col)." },
        date: { type: "string", format: "date", description: "Spray date (YYYY-MM-DD)." },
        start: { type: "string", description: "Desired start time HH:MM local." },
        durationMin: { type: "integer", minimum: 15, maximum: 720, description: "Duration in minutes." },
        maxWindKmh: { type: "number", minimum: 0, maximum: 80, description: "Max wind threshold km/h." },
        maxPrecipMm: { type: "number", minimum: 0, maximum: 50, description: "Max rain threshold mm/h." },
      },
    },
    execute: async (args) => {
      if (!App.page) throw new Error("Page not ready.");
      return App.page.setPlan(args);
    },
  });

  actions.register({
    name: "record_answer",
    description:
      "Record one beekeeper partner's structured response after calling that partner. Code validates the schema and requestId. If a partner was declined, skipped, timed out, or errored, record status 'unknown'.",
    effect: "write",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["partnerId", "requestId", "status"],
      properties: {
        partnerId: {
          type: "string",
          enum: ["ada", "tomas", "june"],
          description: "Beekeeper partner ID.",
        },
        requestId: { type: "string", maxLength: 64, description: "Exact requestId from get_plan." },
        status: {
          type: "string",
          enum: ["not_affected", "windows", "no_window", "unknown"],
          description: "Structured status returned by the partner (never guess consent).",
        },
        reason: { type: "string", maxLength: 240, description: "Short plain reason from the partner." },
        termsDigest: { type: "string", maxLength: 64, description: "termsDigest returned by the partner if available." },
      },
    },
    execute: async (args) => {
      if (!App.page) throw new Error("Page not ready.");
      return App.page.recordAnswer(args);
    },
  });

  actions.register({
    name: "find_windows",
    description:
      "Compute common spray windows by intersecting all three beekeeper rules (verified directly against each consented partner's public terms.json) and the Open-Meteo hourly forecast for the cell center. Always call this instead of calculating dates or windows yourself.",
    effect: "read",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    execute: async () => {
      if (!App.page) throw new Error("Page not ready.");
      return App.page.findWindowsAuthoritative();
    },
  });
}
