// Shared write-window action factory for leave_notice on beekeeper sites.
// Restricted strictly to the exact farmer origin. Confirms inside this site's own window
// and returns ONLY the generated notice code and coarse summary.

import { saveNotice, validateNoticeInput } from "./notices.mjs";

export function createLeaveNoticeDefinition(config) {
  return {
    name: "leave_notice",
    description: `Save a spray notice on ${config.name}'s own site. Opens ${config.name}'s confirmation window showing the coarse cell, date, and time window. Returns only the notice code once confirmed. Never pass exact coordinates, crops, chemicals, or personal info.`,
    effect: "irreversible",
    availability: "bridge",
    callerOrigins: [config.farmerOrigin],
    confirmsInWindow: true,
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["cell", "date", "start", "durationMin"],
      properties: {
        cell: { type: "string", description: "Coarse grid cell ID (such as P27)." },
        date: { type: "string", format: "date", description: "Spray date (YYYY-MM-DD)." },
        start: { type: "string", description: "Start time HH:MM local." },
        end: { type: "string", description: "End time HH:MM local (optional)." },
        durationMin: { type: "integer", minimum: 15, maximum: 720, description: "Duration in minutes." },
        requestId: { type: "string", maxLength: 64, description: "Optional correlation ID." },
      },
    },
    execute: (args, context) => {
      const checked = validateNoticeInput(args);
      if (!checked.ok) {
        return { ok: false, reason: checked.reason };
      }
      if (typeof document === "undefined") {
        // Non-browser fallback
        return { ok: false, reason: "Notice confirmation requires the beekeeper site window." };
      }
      return new Promise((resolve) => {
        showNoticeWindow({ config, notice: checked.notice, callerOrigin: context?.callerOrigin, resolve });
      });
    },
  };
}

function hostOf(origin) {
  try {
    return new URL(origin).host;
  } catch {
    return "calling site";
  }
}

function el(tag, text = "", className = "") {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function showNoticeWindow({ config, notice, callerOrigin, resolve }) {
  document.title = `Confirm Notice — ${config.name}`;
  const sheet = document.createElement("link");
  sheet.rel = "stylesheet";
  sheet.href = new URL("../styles.css", import.meta.url).href;
  document.head.appendChild(sheet);

  let done = false;
  const main = el("main", "", "bk-window-main");
  const header = el("header", "", "bk-window-header");
  header.append(el("span", config.name, "bk-brand"), el("span", "Fictional demo apiary", "bk-badge"));

  const card = el("section", "", "bk-card");
  card.append(
    el("h1", "Save this spray notice?"),
    el(
      "p",
      `Requested by ${hostOf(callerOrigin)}. Only the coarse grid cell, date, and window below will be recorded on ${config.name}. No field coordinates, crop, chemical, or personal contact details are stored.`
    )
  );

  const dl = document.createElement("dl");
  dl.className = "bk-summary-dl";
  const rows = [
    ["Field cell", `${notice.cell} (about 5×5 km)`],
    ["Date", notice.date],
    ["Window", `${notice.start}–${notice.end} (${notice.durationMin} min)`],
    ["Destination", `${config.name} local ledger`],
  ];
  for (const [k, v] of rows) {
    dl.append(el("dt", k), el("dd", v));
  }
  card.append(dl);

  const note = el("p", "Demo: saved in this browser. No message was sent to a person.", "bk-demo-note");
  const disclaimer = el("p", "The product label and local law come first.", "bk-disclaimer");

  const actions = el("div", "", "bk-window-actions");
  const confirmBtn = el("button", "Save notice", "bk-btn-primary");
  confirmBtn.type = "button";
  const cancelBtn = el("button", "Do not save", "bk-btn-secondary");
  cancelBtn.type = "button";
  actions.append(confirmBtn, cancelBtn);

  card.append(note, disclaimer, actions);
  main.append(card);
  document.body.replaceChildren(header, main);
  confirmBtn.focus();

  confirmBtn.addEventListener("click", () => {
    if (done) return;
    done = true;
    const saved = saveNotice(config.id, notice, { prefix: config.codePrefix || "BYS" });
    if (!saved.ok) {
      card.replaceChildren(el("h2", "Could not save"), el("p", saved.reason));
      resolve({ ok: false, reason: saved.reason });
      return;
    }
    card.replaceChildren(
      el("h2", "Notice saved"),
      el("p", `Notice code: ${saved.code}`),
      el("p", "Demo: saved in this browser. No message was sent to a person."),
      el("p", `Only the code ${saved.code} is returned to ${hostOf(callerOrigin)}.`)
    );
    // Support popup window close message if opened directly as ?notice=...
    if (window.opener && typeof window.opener.postMessage === "function" && callerOrigin) {
      try {
        window.opener.postMessage(
          { type: "bys_notice_saved", apiaryId: config.id, code: saved.code, requestId: notice.requestId },
          callerOrigin
        );
      } catch {
        // ignore
      }
    }
    resolve({
      ok: true,
      noticeCode: saved.code,
      cell: notice.cell,
      date: notice.date,
      start: notice.start,
      end: notice.end,
      durationMin: notice.durationMin,
      note: "Demo: saved in this browser. No message was sent to a person.",
    });
  });

  cancelBtn.addEventListener("click", () => {
    if (done) return;
    done = true;
    card.replaceChildren(
      el("h2", "Notice cancelled"),
      el("p", "Nothing was saved. You can close this window.")
    );
    resolve({
      ok: false,
      reason: "Visitor declined to save the notice in the beekeeper window.",
    });
  });
}
