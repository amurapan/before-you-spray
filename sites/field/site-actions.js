import { App } from "./app.js";

export function registerActions(actions) {
  actions.register({
    name: "get_plan",
    description:
      "Read draft spray plan (requestId, cell, date, start, durationMin, wind/rain limits, and the 3 partner links). No exact field GPS, crop, or chemical.",
    effect: "read",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    execute: async () => {
      if (!App.page) throw new Error("Page not ready.");
      return App.page.getCompactPlanState();
    },
  });

  actions.register({
    name: "set_plan",
    description:
      "Update draft plan (cell, date, start, durationMin, or maxWindKmh/maxPrecipMm) when the farmer asks. Never pass GPS, crop, or chemical.",
    effect: "write",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        cell: { type: "string", description: "Coarse grid cell ID (row:col)." },
        date: { type: "string", format: "date", description: "Date YYYY-MM-DD." },
        start: { type: "string", description: "Start HH:MM local." },
        durationMin: { type: "integer", minimum: 15, maximum: 720, description: "Minutes." },
        maxWindKmh: { type: "number", minimum: 0, maximum: 80, description: "Max wind km/h." },
        maxPrecipMm: { type: "number", minimum: 0, maximum: 50, description: "Max rain mm/h." },
      },
    },
    execute: async (args) => {
      if (!App.page) throw new Error("Page not ready.");
      const res = App.page.setPlan(args);
      if (!res.ok) return res;
      return { ok: true, plan: App.page.getCompactPlanState() };
    },
  });

  actions.register({
    name: "find_windows",
    description:
      "Verify all three beekeeper responses at once against each consented site's public terms.json (checking requestId and termsDigest) and intersect with Open-Meteo weather. Always call this instead of calculating times yourself. Returns a compact verdict under 1500 chars.",
    effect: "read",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        answers: {
          type: "array",
          maxItems: 6,
          description: "Structured answers returned by partner calls in this turn.",
          items: {
            type: "object",
            additionalProperties: false,
            required: ["partnerId", "status"],
            properties: {
              partnerId: { type: "string", enum: ["ada", "tomas", "june"] },
              requestId: { type: "string", maxLength: 64 },
              status: { type: "string", enum: ["not_affected", "windows", "no_window", "unknown"] },
              reason: { type: "string", maxLength: 180 },
              termsDigest: { type: "string", maxLength: 64 },
            },
          },
        },
      },
    },
    execute: async (args) => {
      if (!App.page) throw new Error("Page not ready.");
      return App.page.findWindowsAuthoritative(args?.answers || []);
    },
  });
}
