import { App } from "./page.js";

export function registerActions(actions) {
  actions.register({
    name: "get_terms",
    description: "Read June's Ridge Apiaries's published coarse notice cells (3x3 block), timing rules, updated date, and termsDigest. No exact hive coordinates exist.",
    effect: "read",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    execute: async () => {
      if (!App.page) throw new Error("Page not ready.");
      return App.page.getState();
    },
  });
  actions.register({
    name: "check_window",
    description: "Check whether a coarse cell ID and date intersect June's Ridge Apiaries's notice zone and timing rules. Changes nothing.",
    effect: "read",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["cell", "date"],
      properties: {
        cell: { type: "string", description: "Coarse grid cell ID (such as P27)." },
        date: { type: "string", format: "date", description: "Date (YYYY-MM-DD)." },
        start: { type: "string", description: "Desired start time HH:MM local." },
        durationMin: { type: "integer", minimum: 15, maximum: 720, description: "Duration in minutes." },
        requestId: { type: "string", maxLength: 64, description: "Correlation ID." },
      },
    },
    execute: async (args) => {
      if (!App.page) throw new Error("Page not ready.");
      return App.page.checkWindow(args);
    },
  });
  actions.register({
    name: "ask_exception",
    description: "Read which exceptions June's Ridge Apiaries agreed to in advance are possible for a cell and date. Changes nothing.",
    effect: "read",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["cell", "date"],
      properties: {
        cell: { type: "string", description: "Coarse grid cell (such as P27)." },
        date: { type: "string", format: "date", description: "Date (YYYY-MM-DD)." },
        durationMin: { type: "integer", minimum: 15, maximum: 720, description: "Minutes." },
        requestId: { type: "string", maxLength: 64, description: "Correlation ID." },
      },
    },
    execute: async (args) => {
      if (!App.page) throw new Error("Page not ready.");
      return App.page.askException(args);
    },
  });
  actions.register({
    name: "get_notices",
    description: "Answer 'Is anyone planning to spray near me?' using ONLY spray notices saved in this browser for June's Ridge Apiaries. Changes nothing.",
    effect: "read",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        date: { type: "string", format: "date", description: "Optional filter date (YYYY-MM-DD)." },
      },
    },
    execute: async (args) => {
      if (!App.page) throw new Error("Page not ready.");
      return App.page.getNearbyNotices(args || {});
    },
  });
}
