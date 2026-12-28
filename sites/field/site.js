import { App } from "./app.js";

export class AssistantMount {
  static GREETING =
    "Tell me the day, the time you would like, and anything that limits you, such as when the sprayer must be back. I will ask Ada, Tomas and June, and I need your OK before each one.";

  static DIALOGS = {};

  static async start() {
    const status = document.querySelector("#assistant-status");
    const siteBase = new URL("./", import.meta.url).href;
    try {
      const { boot } = await import("./runtime/index.js");
      const booted = await boot("#agent-app", {
        originUrl: siteBase,
        sandboxWorkerUrl: new URL("runtime/sandbox-worker.js", siteBase).href,
      });
      AssistantMount.engine = booted.engine;
      AssistantMount.defaultConsent = booted.engine.onConsent;
      booted.engine.onConsent = AssistantMount.consent;
      const needsKey =
        !booted.engine.mockLLM &&
        !booted.engine.publisherFundedLLM &&
        (!booted.engine.byokKey || booted.engine.byokKey === "demo");
      if (status) {
        status.textContent = needsKey
          ? "The chat needs your own AI key, under AI model settings. No key? Watch a real AI run, or check without AI."
          : "The chat runs in your browser with your own AI key.";
      }
      if (!needsKey) {
        const first = document.querySelector("#ns-msgs .ns-msg.bot");
        if (first) first.textContent = AssistantMount.GREETING;
      }
      return booted.engine;
    } catch (error) {
      if (status) {
        status.textContent = "The assistant could not load. You can still check without AI.";
      }
      console.error("Assistant startup failed", error);
      return null;
    }
  }

  static async consent(info) {
    const page = App.page;
    // Only the text this page prepared may leave it. If the model wrote anything else, such as the
    // farmer's reasons or a position, nothing is sent and no card is shown.
    if (info?.kind !== "network" || !page?.isPreparedText(info.requestText)) {
      page?.noteBlockedRequest(info?.peerOrigin);
      // The runtime hands this message to the model, so it can try again with the right text.
      throw new Error("Not sent, and the farmer did not decline. Call website_set_plan for askText and exceptionText, then send exactly one of them.");
    }
    if (page.isAlwaysAllowed(info.peerOrigin)) {
      page.markConsent(info.peerOrigin, "allow");
      return "allow";
    }
    const answer = AssistantMount.defaultConsent(info);
    AssistantMount.focusConsentCard();
    const decision = await answer;
    // Record visitor's consent decision so website_find_windows only verifies consented partners
    if (App.page && info?.peerOrigin) {
      App.page.markConsent(info.peerOrigin, decision);
    }
    if (document.activeElement === document.body || document.activeElement === null) {
      document.querySelector("#ns-input")?.focus();
    }
    // "always" is remembered by the page, not the runtime, so the text check above still runs every time.
    return decision === "always" ? "allow" : decision;
  }

  static focusConsentCard() {
    const cards = document.querySelectorAll("#ns-msgs .ns-consent");
    const card = cards[cards.length - 1];
    const title = card ? card.querySelector(".ns-consent-title") : null;
    if (!title) return;
    card.setAttribute("role", "group");
    card.setAttribute("aria-label", title.textContent);
    const active = document.activeElement;
    if (active && active !== document.body && !active.closest("#agent-app")) return;
    title.tabIndex = -1;
    title.focus();
  }
}

if (typeof window !== "undefined") {
  await AssistantMount.start();
}
