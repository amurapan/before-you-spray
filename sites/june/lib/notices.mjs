// Local-browser notice ledger for demo beekeeper sites.
// Stores ONLY coarse cell ID, date, start/end window, duration, and generated notice code.
// Never stores farmer coordinates, field names, crops, or chemicals.

import { isValidCellId } from "./grid.mjs";
import { isValidIsoDate, isValidTimeHHMM, findForbiddenLocationKeys } from "./terms.mjs";

const STORAGE_KEY_PREFIX = "bys_notices_v1_";

export function storageKeyFor(apiaryId) {
  return `${STORAGE_KEY_PREFIX}${String(apiaryId || "default").replace(/[^a-z0-9_-]/gi, "_")}`;
}

export function generateNoticeCode(prefix = "BYS") {
  const alphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
  let code = "";
  const buf = new Uint8Array(6);
  if (globalThis.crypto && typeof globalThis.crypto.getRandomValues === "function") {
    globalThis.crypto.getRandomValues(buf);
  } else {
    for (let i = 0; i < buf.length; i++) buf[i] = Math.floor(Math.random() * 256);
  }
  for (let i = 0; i < buf.length; i++) {
    code += alphabet[buf[i] % alphabet.length];
  }
  return `${prefix}-${code}`;
}

/**
 * Validate a notice payload before storing. Rejects forbidden location keys, crop, chemical, etc.
 */
export function validateNoticeInput(input) {
  if (!input || typeof input !== "object") {
    return { ok: false, reason: "Notice payload must be an object." };
  }
  const forbidden = findForbiddenLocationKeys(input);
  if (forbidden.length > 0) {
    return { ok: false, reason: `Exact location data is not allowed: ${forbidden.join(", ")}.` };
  }
  if (!isValidCellId(input.cell)) {
    return { ok: false, reason: "Notice requires a valid coarse cell ID (such as P27)." };
  }
  if (!isValidIsoDate(input.date)) {
    return { ok: false, reason: "Notice requires a valid date (YYYY-MM-DD)." };
  }
  if (!isValidTimeHHMM(input.start)) {
    return { ok: false, reason: "Notice requires a valid start time (HH:MM)." };
  }
  const durationMin = Number(input.durationMin);
  if (!Number.isInteger(durationMin) || durationMin < 15 || durationMin > 720) {
    return { ok: false, reason: "Duration must be an integer between 15 and 720 minutes." };
  }
  let end = input.end;
  if (end !== undefined && end !== null && !isValidTimeHHMM(end)) {
    return { ok: false, reason: "End time must be HH:MM." };
  }
  if (!end) {
    const [hh, mm] = input.start.split(":").map(Number);
    const total = (hh * 60 + mm + durationMin) % (24 * 60);
    end = `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
  }
  return {
    ok: true,
    notice: {
      cell: input.cell,
      date: input.date,
      start: input.start,
      end,
      durationMin,
      requestId: typeof input.requestId === "string" ? input.requestId.slice(0, 64) : "",
      exceptionLabel: typeof input.exceptionLabel === "string" ? input.exceptionLabel.slice(0, 140) : "",
    },
  };
}

export function loadNotices(apiaryId, storage = globalThis.localStorage) {
  if (!storage) return [];
  try {
    const raw = storage.getItem(storageKeyFor(apiaryId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveNotice(apiaryId, input, { storage = globalThis.localStorage, prefix = "BYS", nowIso = new Date().toISOString() } = {}) {
  const checked = validateNoticeInput(input);
  if (!checked.ok) return checked;

  const record = {
    code: generateNoticeCode(prefix),
    cell: checked.notice.cell,
    date: checked.notice.date,
    start: checked.notice.start,
    end: checked.notice.end,
    durationMin: checked.notice.durationMin,
    requestId: checked.notice.requestId,
    exceptionLabel: checked.notice.exceptionLabel,
    savedAt: nowIso,
    demoOnly: true,
  };

  if (storage) {
    try {
      const existing = loadNotices(apiaryId, storage);
      existing.unshift(record);
      storage.setItem(storageKeyFor(apiaryId), JSON.stringify(existing.slice(0, 100)));
    } catch {
      return { ok: false, reason: "Could not save notice in browser storage." };
    }
  }
  return { ok: true, code: record.code, notice: record };
}

export function clearNotices(apiaryId, storage = globalThis.localStorage) {
  if (!storage) return;
  try {
    storage.removeItem(storageKeyFor(apiaryId));
  } catch {
    // ignore
  }
}

/**
 * Filter notices relevant to a beekeeper's own published cells (for "Is anyone planning to spray near me?").
 */
export function queryNearbyNotices(apiaryId, publishedCells, { date = null, storage = globalThis.localStorage } = {}) {
  const cellSet = new Set(publishedCells || []);
  const all = loadNotices(apiaryId, storage);
  return all.filter((n) => {
    if (!cellSet.has(n.cell)) return false;
    if (date && n.date !== date) return false;
    return true;
  });
}
