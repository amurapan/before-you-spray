import { BeekeeperApp } from "./lib/app.mjs";
import { BEEKEEPER_CONFIG } from "./config.js";
import { saveNotice, validateNoticeInput } from "./lib/notices.mjs";

export const App = { page: null };

async function bootPage() {
  App.page = await BeekeeperApp.init(BEEKEEPER_CONFIG);
  // Support direct confirmation popup from farmer desk in no-AI mode
  const params = new URLSearchParams(window.location.search);
  if (params.get("leave_notice") === "1") {
    const payload = {
      cell: params.get("cell"),
      date: params.get("date"),
      start: params.get("start"),
      end: params.get("end") || undefined,
      durationMin: Number(params.get("durationMin") || 60),
      requestId: params.get("requestId") || "",
    };
    const checked = validateNoticeInput(payload);
    if (!checked.ok) {
      document.body.innerHTML = "";
      const main = document.createElement("main");
      main.className = "bk-window-main";
      const h = document.createElement("h1");
      h.textContent = "Invalid notice request";
      const p = document.createElement("p");
      p.textContent = checked.reason;
      main.append(h, p);
      document.body.append(main);
      return;
    }
    const n = checked.notice;
    const card = document.createElement("section");
    card.className = "bk-card";
    const h1 = document.createElement("h1");
    h1.textContent = "Confirm Spray Notice on " + BEEKEEPER_CONFIG.name;
    const desc = document.createElement("p");
    desc.textContent = "Only the coarse cell, date, and time window below will be saved in this browser on " + BEEKEEPER_CONFIG.name + ". No exact coordinates, crop, or chemical are recorded.";
    const dl = document.createElement("dl");
    dl.className = "bk-summary-dl";
    for (const [k, v] of [
      ["Coarse Cell", n.cell + " (≥5×5 km)"],
      ["Date", n.date],
      ["Window", n.start + "–" + n.end + " (" + n.durationMin + " min)"],
      ["Destination", BEEKEEPER_CONFIG.name],
    ]) {
      const dt = document.createElement("dt"); dt.textContent = k;
      const dd = document.createElement("dd"); dd.textContent = v;
      dl.append(dt, dd);
    }
    const demo = document.createElement("p");
    demo.className = "bk-demo-note";
    demo.textContent = "Demo: saved in this browser. No message was sent to a person.";
    const actions = document.createElement("div");
    actions.className = "bk-window-actions";
    const okBtn = document.createElement("button");
    okBtn.className = "bk-btn-primary";
    okBtn.textContent = "Save notice";
    const cancelBtn = document.createElement("button");
    cancelBtn.className = "bk-btn-secondary";
    cancelBtn.textContent = "Do not save";
    actions.append(okBtn, cancelBtn);
    card.append(h1, desc, dl, demo, actions);
    const wrap = document.createElement("main");
    wrap.className = "bk-window-main";
    wrap.append(card);
    document.body.replaceChildren(wrap);
    okBtn.focus();

    okBtn.addEventListener("click", () => {
      const saved = saveNotice(BEEKEEPER_CONFIG.id, n, { prefix: BEEKEEPER_CONFIG.codePrefix });
      if (saved.ok && window.opener) {
        try {
          window.opener.postMessage(
            { type: "bys_notice_saved", apiaryId: BEEKEEPER_CONFIG.id, code: saved.code, requestId: n.requestId },
            BEEKEEPER_CONFIG.farmerOrigin
          );
        } catch {}
      }
      card.replaceChildren();
      const h2 = document.createElement("h2");
      h2.textContent = saved.ok ? "Notice saved" : "Could not save";
      const msg = document.createElement("p");
      msg.textContent = saved.ok
        ? "Notice code: " + saved.code + ". Demo: saved in this browser. No message was sent to a person."
        : saved.reason;
      const link = document.createElement("a");
      link.className = "bk-btn-secondary";
      link.href = "./notices.html";
      link.style.textDecoration = "none";
      link.textContent = "View Notices page";
      card.append(h2, msg, link);
    });
    cancelBtn.addEventListener("click", () => {
      if (window.opener) {
        try {
          window.opener.postMessage(
            { type: "bys_notice_cancelled", apiaryId: BEEKEEPER_CONFIG.id, requestId: n.requestId },
            BEEKEEPER_CONFIG.farmerOrigin
          );
        } catch {}
      }
      card.replaceChildren();
      const h2 = document.createElement("h2");
      h2.textContent = "Notice cancelled";
      const p = document.createElement("p");
      p.textContent = "Nothing was saved. You can close this window.";
      card.append(h2, p);
    });
  }
}
if (typeof window !== "undefined") {
  bootPage();
}
