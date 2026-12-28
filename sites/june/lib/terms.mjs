// Beekeeper terms schema validation, staleness check, and content-addressed answerId.
// Zero network, zero LLM. Pure JS so it works identically in Node and browsers.

import { isValidCellId } from "./grid.mjs";

export const MAX_TERMS_AGE_DAYS = 30;
export const DAY_MS = 24 * 60 * 60 * 1000;

export const FORBIDDEN_LOCATION_KEYS = new Set([
  "lat",
  "lon",
  "lng",
  "latitude",
  "longitude",
  "coord",
  "coords",
  "coordinates",
  "point",
  "geo",
  "geometry",
  "location",
  "address",
  "street",
  "hive",
  "hives",
  "fieldpoint",
  "exactlocation",
  "gps",
]);

const HHMM_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const EXCEPTION_ID_RE = /^[a-z][a-z0-9_-]{1,30}$/;
const EXCEPTION_KINDS = new Set(["before_sunrise", "any_time"]);
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Recursively check an object for forbidden exact-location keys.
 */
export function findForbiddenLocationKeys(obj, prefix = "") {
  const hits = [];
  if (!obj || typeof obj !== "object") return hits;
  if (Array.isArray(obj)) {
    obj.forEach((item, idx) => {
      hits.push(...findForbiddenLocationKeys(item, `${prefix}[${idx}]`));
    });
    return hits;
  }
  for (const [k, v] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${k}` : k;
    if (FORBIDDEN_LOCATION_KEYS.has(k.toLowerCase())) {
      hits.push(path);
    }
    if (v && typeof v === "object") {
      hits.push(...findForbiddenLocationKeys(v, path));
    }
  }
  return hits;
}

export function isValidIsoDate(s) {
  if (typeof s !== "string" || !DATE_RE.test(s)) return false;
  const [y, m, d] = s.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function isValidTimeHHMM(s) {
  return typeof s === "string" && HHMM_RE.test(s);
}

/**
 * Exceptions a beekeeper has agreed to in advance. They are public, like every other rule.
 * before_sunrise: from `from` until sunrise. any_time: the whole day. Both need their own notice.
 */
function validateExceptions(list, errors) {
  if (list === undefined || list === null) return [];
  if (!Array.isArray(list) || list.length > 4) {
    errors.push("exceptions must be an array of at most 4 items.");
    return [];
  }
  const out = [];
  const seen = new Set();
  for (const x of list) {
    const ok =
      x && typeof x === "object" &&
      EXCEPTION_ID_RE.test(String(x.id)) && !seen.has(x.id) &&
      EXCEPTION_KINDS.has(x.kind) &&
      typeof x.label === "string" && x.label.trim() !== "" &&
      typeof x.minNoticeHours === "number" && x.minNoticeHours >= 0 && x.minNoticeHours <= 720 &&
      (x.kind !== "before_sunrise" || isValidTimeHHMM(x.from));
    if (!ok) {
      errors.push(`Invalid exception: ${String(x?.id)}.`);
      continue;
    }
    seen.add(x.id);
    out.push({
      id: x.id,
      kind: x.kind,
      label: x.label.slice(0, 140),
      from: x.kind === "before_sunrise" ? x.from : null,
      minNoticeHours: x.minNoticeHours,
    });
  }
  return out;
}

/**
 * Strict validator for a beekeeper's published terms JSON.
 * Returns { ok: true, terms } or { ok: false, errors: string[] }.
 */
export function validateTerms(raw) {
  const errors = [];
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, errors: ["Terms must be a JSON object."] };
  }

  const forbidden = findForbiddenLocationKeys(raw);
  if (forbidden.length > 0) {
    errors.push(`Forbidden exact-location key(s) present: ${forbidden.join(", ")}.`);
  }

  if (!Array.isArray(raw.cells) || raw.cells.length === 0) {
    errors.push("cells must be a non-empty array of cell IDs.");
  } else {
    for (const c of raw.cells) {
      if (!isValidCellId(c)) {
        errors.push(`Invalid cell ID in cells: ${String(c)}.`);
      }
    }
  }

  if (
    typeof raw.minNoticeHours !== "number" ||
    !Number.isFinite(raw.minNoticeHours) ||
    raw.minNoticeHours < 0 ||
    raw.minNoticeHours > 720
  ) {
    errors.push("minNoticeHours must be a finite number between 0 and 720.");
  }

  if (
    raw.earliestAfterSunsetMin !== null &&
    raw.earliestAfterSunsetMin !== undefined &&
    (typeof raw.earliestAfterSunsetMin !== "number" ||
      !Number.isInteger(raw.earliestAfterSunsetMin) ||
      raw.earliestAfterSunsetMin < -120 ||
      raw.earliestAfterSunsetMin > 360)
  ) {
    errors.push("earliestAfterSunsetMin must be null or an integer between -120 and 360.");
  }

  if (
    raw.latestLocal !== null &&
    raw.latestLocal !== undefined &&
    !isValidTimeHHMM(raw.latestLocal)
  ) {
    errors.push('latestLocal must be null or "HH:MM" in 24-hour format.');
  }

  if (!Array.isArray(raw.closedDates)) {
    errors.push("closedDates must be an array of YYYY-MM-DD strings.");
  } else {
    for (const d of raw.closedDates) {
      if (!isValidIsoDate(d)) {
        errors.push(`Invalid date in closedDates: ${String(d)}.`);
      }
    }
  }

  if (typeof raw.updated !== "string" || Number.isNaN(Date.parse(raw.updated))) {
    errors.push("updated must be a valid ISO timestamp string.");
  }

  const exceptions = validateExceptions(raw.exceptions, errors);

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  const normalized = {
    cells: Array.from(new Set(raw.cells)).sort(),
    minNoticeHours: raw.minNoticeHours,
    earliestAfterSunsetMin:
      raw.earliestAfterSunsetMin === undefined ? null : raw.earliestAfterSunsetMin,
    latestLocal: raw.latestLocal === undefined ? null : raw.latestLocal,
    closedDates: Array.from(new Set(raw.closedDates)).sort(),
    updated: raw.updated,
    exceptions,
  };
  if (typeof raw.apiaryName === "string") normalized.apiaryName = raw.apiaryName.slice(0, 80);
  if (typeof raw.note === "string") normalized.note = raw.note.slice(0, 280);
  if (typeof raw.timezone === "string") normalized.timezone = raw.timezone.slice(0, 64);

  return { ok: true, terms: normalized };
}

/**
 * Terms older than maxAgeDays (default 30) are unconfirmed, never silent agreement.
 */
export function isTermsStale(terms, nowMs = Date.now(), maxAgeDays = MAX_TERMS_AGE_DAYS) {
  if (!terms || typeof terms.updated !== "string") return true;
  const updatedMs = Date.parse(terms.updated);
  if (Number.isNaN(updatedMs)) return true;
  const ageMs = nowMs - updatedMs;
  if (ageMs < -DAY_MS) return true; // suspiciously in the future
  return ageMs > maxAgeDays * DAY_MS;
}

export function termsAgeDays(terms, nowMs = Date.now()) {
  const updatedMs = Date.parse(terms?.updated || "");
  if (Number.isNaN(updatedMs)) return Infinity;
  return (nowMs - updatedMs) / DAY_MS;
}

/**
 * Canonical JSON string of the rule-bearing fields of terms.
 */
export function canonicalTermsString(terms) {
  const clean = {
    cells: Array.from(new Set(terms.cells || [])).sort(),
    closedDates: Array.from(new Set(terms.closedDates || [])).sort(),
    earliestAfterSunsetMin:
      terms.earliestAfterSunsetMin === undefined ? null : terms.earliestAfterSunsetMin,
    latestLocal: terms.latestLocal === undefined ? null : terms.latestLocal,
    minNoticeHours: terms.minNoticeHours,
    updated: terms.updated,
  };
  if (Array.isArray(terms.exceptions) && terms.exceptions.length > 0) {
    clean.exceptions = terms.exceptions.map((x) => [x.id, x.kind, x.label, x.from ?? null, x.minNoticeHours]);
  }
  return JSON.stringify(clean);
}

/**
 * Compact, synchronous pure-JS SHA-256 (FIPS 180-4) for content-addressed answerIds.
 * Works identically in Node and browser without needing WebCrypto async context.
 */
function rotr(x, n) {
  return (x >>> n) | (x << (32 - n));
}

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

export function sha256Hex(str) {
  const bytes = new TextEncoder().encode(str);
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const buf = new Uint8Array(paddedLen);
  buf.set(bytes);
  buf[bytes.length] = 0x80;
  const view = new DataView(buf.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
  let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
  const w = new Uint32Array(64);

  for (let i = 0; i < paddedLen; i += 64) {
    for (let j = 0; j < 16; j++) w[j] = view.getUint32(i + j * 4, false);
    for (let j = 16; j < 64; j++) {
      const s0 = rotr(w[j - 15], 7) ^ rotr(w[j - 15], 18) ^ (w[j - 15] >>> 3);
      const s1 = rotr(w[j - 2], 17) ^ rotr(w[j - 2], 19) ^ (w[j - 2] >>> 10);
      w[j] = (w[j - 16] + s0 + w[j - 7] + s1) >>> 0;
    }
    let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
    for (let j = 0; j < 64; j++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[j] + w[j]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + temp1) >>> 0;
      d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
    }
    h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((x) => x.toString(16).padStart(8, "0"))
    .join("");
}

/**
 * Compute content hash for a beekeeper's terms.
 */
export function computeTermsDigest(terms) {
  return `td_${sha256Hex(canonicalTermsString(terms)).slice(0, 16)}`;
}

/**
 * Compute signed answerId binding the request parameters and terms digest.
 */
export function computeAnswerId({ requestId, cell, date, terms }) {
  const digest = computeTermsDigest(terms);
  const payload = JSON.stringify({
    requestId: String(requestId || ""),
    cell: String(cell || ""),
    date: String(date || ""),
    digest,
  });
  return `ans_${sha256Hex(payload).slice(0, 20)}`;
}

/**
 * Compare a partner-supplied terms object against the authoritative public terms file.
 * Returns { match: true } or { match: false, reason }.
 */
export function verifyTermsMatch(claimedTerms, publicTerms) {
  const vClaimed = validateTerms(claimedTerms);
  const vPublic = validateTerms(publicTerms);
  if (!vPublic.ok) {
    return { match: false, reason: `Public terms file invalid: ${vPublic.errors.join(" ")}` };
  }
  if (!vClaimed.ok) {
    return { match: false, reason: `Partner answer terms invalid: ${vClaimed.errors.join(" ")}` };
  }
  const cDigest = computeTermsDigest(vClaimed.terms);
  const pDigest = computeTermsDigest(vPublic.terms);
  if (cDigest !== pDigest) {
    return { match: false, reason: "Partner answer does not match published terms file." };
  }
  return { match: true, digest: pDigest, terms: vPublic.terms };
}
