import { App, dropInventedStart } from "./app.js";

const farmerText = () => [...document.querySelectorAll("#ns-msgs .ns-msg.user")].map((el) => el.textContent).join("\n");

export function registerActions(actions) {
  actions.register({
    name: "set_plan",
    description:
      "Turn the farmer's words into a plan and read it back, with the requestId. Always the first call. Set only what they said, or nothing to just read the plan. Never pass GPS, crop, or chemical.",
    effect: "write",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        cell: { type: "string", description: "Coarse grid cell ID (such as P27)." },
        day: { type: "string", description: "The day in the farmer's words: a weekday, today, tomorrow, day after tomorrow, in N days, next week, or YYYY-MM-DD. Code works out the date." },
        start: { type: "string", description: "Wished start, HH:MM." },
        finishBy: { type: "string", description: "HH:MM the farmer must be done by, such as when a helper leaves. Empty string removes it." },
        notBefore: { type: "string", description: "HH:MM before which the farmer is not able to spray, such as when they only get the sprayer at 9 pm, or \"between noon and six\". A wished start alone is not a limit. Empty string removes it." },
        durationMin: { type: "integer", minimum: 15, maximum: 720, description: "Minutes." },
        maxWindKmh: { type: "number", minimum: 0, maximum: 80, description: "Max wind km/h." },
        maxPrecipMm: { type: "number", minimum: 0, maximum: 50, description: "Max rain mm/h." },
      },
    },
    execute: async (args) => {
      if (!App.page) throw new Error("Page not ready.");
      const { patch, note } = dropInventedStart(args, farmerText());
      const result = App.page.setPlan(patch);
      return note ? { ...result, note } : result;
    },
  });

  actions.register({
    name: "use_exception",
    description:
      "Apply one exception that a beekeeper just offered, by its id. Code checks it against the beekeeper's published terms, the farmer's limits and the weather, and refuses anything else.",
    effect: "write",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["partnerId", "exceptionId"],
      properties: {
        partnerId: { type: "string", enum: ["ada", "tomas", "june"] },
        exceptionId: { type: "string", maxLength: 40, description: "The id from the beekeeper's answer." },
      },
    },
    execute: async (args) => {
      if (!App.page) throw new Error("Page not ready.");
      return App.page.useException(args.partnerId, args.exceptionId);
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
