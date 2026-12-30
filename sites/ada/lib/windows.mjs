// Pure spray window calculator. Zero network, zero LLM.
// Handles IANA timezones and DST transitions (spring-forward gaps & fall-back folds).
// All dates, hours, and statuses come strictly from this code.

import { TIME_ZONE, isValidCellId } from "./grid.mjs";
import {
  MAX_TERMS_AGE_DAYS,
  computeAnswerId,
  computeTermsDigest,
  isTermsStale,
  isValidIsoDate,
  isValidTimeHHMM,
  validateTerms,
} from "./terms.mjs";

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;

const formatterCache = new Map();

function getFormatter(timeZone) {
  let fmt = formatterCache.get(timeZone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hour12: false,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    formatterCache.set(timeZone, fmt);
  }
  return fmt;
}

/**
 * Return local calendar parts { year, month, day, hour, minute, second } for a UTC ms instant.
 */
export function utcToLocalParts(utcMs, timeZone) {
  const parts = getFormatter(timeZone).formatToParts(new Date(utcMs));
  const map = {};
  for (const p of parts) {
    if (p.type !== "literal") map[p.type] = Number(p.value);
  }
  // Intl may format midnight as hour 24 in some locales
  const hour = map.hour === 24 ? 0 : map.hour;
  return {
    year: map.year,
    month: map.month,
    day: map.day,
    hour,
    minute: map.minute,
    second: map.second,
  };
}

/**
 * Timezone offset in minutes (local - UTC) at a given UTC instant.
 * E.g. America/Chicago CST = -360, CDT = -300.
 */
export function getTzOffsetMin(utcMs, timeZone) {
  const p = utcToLocalParts(utcMs, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return Math.round((asUtc - utcMs) / MINUTE_MS);
}

/**
 * Format UTC ms as local "HH:MM" in timeZone.
 */
export function formatLocalTime(utcMs, timeZone) {
  const p = utcToLocalParts(utcMs, timeZone);
  return `${String(p.hour).padStart(2, "0")}:${String(p.minute).padStart(2, "0")}`;
}

/**
 * Format UTC ms as local "YYYY-MM-DD" in timeZone.
 */
export function formatLocalDate(utcMs, timeZone) {
  const p = utcToLocalParts(utcMs, timeZone);
  return `${String(p.year).padStart(4, "0")}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

/**
 * Format UTC ms as local "YYYY-MM-DDTHH:MM" in timeZone.
 */
export function formatLocalDateTime(utcMs, timeZone) {
  return `${formatLocalDate(utcMs, timeZone)}T${formatLocalTime(utcMs, timeZone)}`;
}

/**
 * Parse "YYYY-MM-DD" and "HH:MM" into a UTC ms timestamp in timeZone.
 * Handles DST cleanly:
 * - For ambiguous fall-back times, returns the FIRST (earlier) occurrence by default,
 *   or second if preferLater = true.
 * - For spring-forward non-existent times, resolves forward by the DST jump amount.
 */
export function localToUtcMs(dateStr, timeStr, timeZone, preferLater = false) {
  if (!isValidIsoDate(dateStr) || !isValidTimeHHMM(timeStr)) {
    throw new Error(`Invalid local date/time: ${dateStr} ${timeStr}`);
  }
  const [year, month, day] = dateStr.split("-").map(Number);
  const [hour, minute] = timeStr.split(":").map(Number);
  const naiveUtc = Date.UTC(year, month - 1, day, hour, minute, 0, 0);

  // Sample offsets around the naive time to catch any DST transition
  const offBefore = getTzOffsetMin(naiveUtc - 12 * HOUR_MS, timeZone);
  const offAfter = getTzOffsetMin(naiveUtc + 12 * HOUR_MS, timeZone);
  const cand1 = naiveUtc - offBefore * MINUTE_MS;
  const cand2 = naiveUtc - offAfter * MINUTE_MS;

  const matches1 = formatLocalDate(cand1, timeZone) === dateStr && formatLocalTime(cand1, timeZone) === timeStr;
  const matches2 = formatLocalDate(cand2, timeZone) === dateStr && formatLocalTime(cand2, timeZone) === timeStr;

  if (matches1 && matches2) {
    return preferLater ? Math.max(cand1, cand2) : Math.min(cand1, cand2);
  }
  if (matches1) return cand1;
  if (matches2) return cand2;

  // Non-existent spring-forward time: snap forward to the transition instant
  // (using the pre-transition offset gives the first valid instant after the gap).
  return Math.max(cand1, cand2);
}

/**
 * Parse "YYYY-MM-DDTHH:MM" (as returned by Open-Meteo with timezone=auto) to UTC ms.
 */
export function parseForecastLocalIso(isoLocal, timeZone, preferLater = false) {
  if (typeof isoLocal !== "string") return NaN;
  const m = isoLocal.match(/^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/);
  if (!m) return NaN;
  return localToUtcMs(m[1], m[2], timeZone, preferLater);
}

/**
 * Return exact UTC [startUtc, endUtc) bounds of a local calendar day in timeZone.
 * Handles 23-hour (spring forward) and 25-hour (fall back) days accurately.
 */
export function localDayBoundsUtc(dateStr, timeZone) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const nextDt = new Date(Date.UTC(y, m - 1, d + 1));
  const nextDateStr = `${nextDt.getUTCFullYear()}-${String(nextDt.getUTCMonth() + 1).padStart(2, "0")}-${String(nextDt.getUTCDate()).padStart(2, "0")}`;
  return {
    startUtc: localToUtcMs(dateStr, "00:00", timeZone, false),
    endUtc: localToUtcMs(nextDateStr, "00:00", timeZone, false),
  };
}

/**
 * Add days to a YYYY-MM-DD calendar date.
 */
export function addDays(dateStr, deltaDays) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
}

/**
 * Intersect two lists of half-open UTC intervals [startUtc, endUtc).
 */
export function intersectIntervals(listA, listB) {
  const out = [];
  let i = 0;
  let j = 0;
  while (i < listA.length && j < listB.length) {
    const start = Math.max(listA[i].startUtc, listB[j].startUtc);
    const end = Math.min(listA[i].endUtc, listB[j].endUtc);
    if (start < end) {
      out.push({ startUtc: start, endUtc: end });
    }
    if (listA[i].endUtc < listB[j].endUtc) i++;
    else j++;
  }
  return mergeIntervals(out);
}

/**
 * Sort and merge overlapping or adjacent UTC intervals.
 */
export function mergeIntervals(intervals) {
  if (!intervals || intervals.length === 0) return [];
  const sorted = intervals
    .filter((iv) => Number.isFinite(iv.startUtc) && Number.isFinite(iv.endUtc) && iv.startUtc < iv.endUtc)
    .slice()
    .sort((a, b) => a.startUtc - b.startUtc);
  if (sorted.length === 0) return [];
  const out = [{ startUtc: sorted[0].startUtc, endUtc: sorted[0].endUtc }];
  for (let i = 1; i < sorted.length; i++) {
    const prev = out[out.length - 1];
    const cur = sorted[i];
    if (cur.startUtc <= prev.endUtc) {
      prev.endUtc = Math.max(prev.endUtc, cur.endUtc);
    } else {
      out.push({ startUtc: cur.startUtc, endUtc: cur.endUtc });
    }
  }
  return out;
}

function formatInterval(iv, timeZone) {
  return {
    startUtc: iv.startUtc,
    endUtc: iv.endUtc,
    startLocal: formatLocalTime(iv.startUtc, timeZone),
    endLocal: formatLocalTime(iv.endUtc, timeZone),
    startLocalDate: formatLocalDate(iv.startUtc, timeZone),
    endLocalDate: formatLocalDate(iv.endUtc, timeZone),
    durationMin: Math.round((iv.endUtc - iv.startUtc) / MINUTE_MS),
  };
}

/**
 * Build a short human summary of a beekeeper's rule.
 */
export function summarizeRule(terms) {
  const m = terms.earliestAfterSunsetMin;
  // "From ... until ..." alone was read as a ban by a model in our own test, so say "only".
  let when = "Spray at any hour";
  if (m === 0) when = "Spray only after sunset";
  else if (m > 0) when = `Spray only from ${m} minutes after sunset`;
  else if (m < 0) when = `Spray only from ${-m} minutes before sunset`;
  if (terms.latestLocal) when += ` until ${terms.latestLocal}`;
  return terms.minNoticeHours > 0 ? `${when}, with ${terms.minNoticeHours} hours' notice` : when;
}

/**
 * Evaluate a single beekeeper's terms for a spray query.
 * Silence/errors/staleness/requestId mismatch ALWAYS yield status: "unknown".
 */
export function evaluateBeekeeper({
  cell,
  date,
  durationMin = 60,
  terms,
  weather,
  nowMs = Date.now(),
  requestId = null,
  expectedRequestId = null,
  maxAgeDays = MAX_TERMS_AGE_DAYS,
}) {
  if (expectedRequestId !== null && requestId !== expectedRequestId) {
    return {
      status: "unknown",
      reason: "Response requestId does not match the current request.",
      windows: [],
      requestId,
      answerId: null,
      updated: terms?.updated ?? null,
    };
  }

  if (!isValidCellId(cell) || !isValidIsoDate(date)) {
    return {
      status: "unknown",
      reason: "Invalid cell or date.",
      windows: [],
      requestId,
      answerId: null,
      updated: null,
    };
  }

  if (!Number.isFinite(durationMin) || durationMin <= 0 || durationMin > 24 * 60) {
    return {
      status: "unknown",
      reason: "Invalid duration.",
      windows: [],
      requestId,
      answerId: null,
      updated: null,
    };
  }

  const validated = validateTerms(terms);
  if (!validated.ok) {
    return {
      status: "unknown",
      reason: `Invalid terms: ${validated.errors.join(" ")}`,
      windows: [],
      requestId,
      answerId: null,
      updated: terms?.updated ?? null,
    };
  }

  const t = validated.terms;
  const answerId = computeAnswerId({ requestId, cell, date, terms: t });
  const termsDigest = computeTermsDigest(t);

  if (isTermsStale(t, nowMs, maxAgeDays)) {
    return {
      status: "unknown",
      unconfirmed: true,
      reason: `Terms are unconfirmed (older than ${maxAgeDays} days; updated ${t.updated.slice(0, 10)}).`,
      windows: [],
      requestId,
      answerId,
      termsDigest,
      updated: t.updated,
    };
  }

  if (!t.cells.includes(cell)) {
    return {
      status: "not_affected",
      reason: "Cell is outside this apiary's published notice zone.",
      windows: [],
      requestId,
      answerId,
      termsDigest,
      updated: t.updated,
      ruleSummary: summarizeRule(t),
    };
  }

  const timeZone = weather?.timezone || t.timezone || TIME_ZONE;
  if (t.closedDates.includes(date)) {
    return {
      status: "no_window",
      reason: `Apiary marked ${date} as closed.`,
      windows: [],
      requestId,
      answerId,
      termsDigest,
      updated: t.updated,
      ruleSummary: summarizeRule(t),
    };
  }

  const day = localDayBoundsUtc(date, timeZone);
  let startUtc = day.startUtc;
  let endUtc = day.endUtc;
  const constraints = [];
  let noticeOk = null;

  if (t.minNoticeHours > 0) {
    const noticeUtc = nowMs + t.minNoticeHours * HOUR_MS;
    if (noticeUtc > startUtc) {
      startUtc = noticeUtc;
      constraints.push(`needs ${t.minNoticeHours} hours' notice, so from ${formatLocalTime(noticeUtc, timeZone)} on ${formatLocalDate(noticeUtc, timeZone)}`);
    } else {
      noticeOk = `you are giving more than ${t.minNoticeHours} hours' notice`;
    }
  }

  if (t.earliestAfterSunsetMin !== null) {
    const sunsetIso = weather?.dailySunset?.[date];
    const sunsetUtc = sunsetIso ? parseForecastLocalIso(sunsetIso, timeZone) : NaN;
    if (!Number.isFinite(sunsetUtc)) {
      return {
        status: "unknown",
        reason: `No sunset forecast available for ${date}; cannot verify after-sunset rule.`,
        windows: [],
        requestId,
        answerId,
        termsDigest,
        updated: t.updated,
        ruleSummary: summarizeRule(t),
      };
    }
    const afterSunsetUtc = sunsetUtc + t.earliestAfterSunsetMin * MINUTE_MS;
    if (afterSunsetUtc > startUtc) {
      startUtc = afterSunsetUtc;
      const offsetText =
        t.earliestAfterSunsetMin === 0
          ? "sunset"
          : t.earliestAfterSunsetMin > 0
            ? `sunset + ${t.earliestAfterSunsetMin} min`
            : `${Math.abs(t.earliestAfterSunsetMin)} min before sunset`;
      constraints.push(`after ${formatLocalTime(afterSunsetUtc, timeZone)} (${offsetText})`);
    }
  }

  if (t.latestLocal) {
    const latestUtc = localToUtcMs(date, t.latestLocal, timeZone, true);
    if (latestUtc < endUtc) {
      endUtc = latestUtc;
      constraints.push(`until ${t.latestLocal}`);
    }
  }

  // Round startUtc UP to whole minute boundary to match minute-level schedule precision
  startUtc = Math.ceil(startUtc / MINUTE_MS) * MINUTE_MS;
  endUtc = Math.floor(endUtc / MINUTE_MS) * MINUTE_MS;

  if (endUtc - startUtc < durationMin * MINUTE_MS) {
    return {
      status: "no_window",
      reason:
        constraints.length > 0
          ? `No ${durationMin}-minute window fits on ${date} (${constraints.join("; ")}).`
          : `No ${durationMin}-minute window available on ${date}.`,
      windows: [],
      requestId,
      answerId,
      termsDigest,
      updated: t.updated,
      ruleSummary: summarizeRule(t),
    };
  }

  const iv = { startUtc, endUtc };
  return {
    status: "windows",
    reason: constraints.length > 0 ? constraints.join("; ") : noticeOk || "open all day",
    windows: [formatInterval(iv, timeZone)],
    requestId,
    answerId,
    termsDigest,
    updated: t.updated,
    ruleSummary: summarizeRule(t),
  };
}

/**
 * Evaluate one exception a beekeeper published in advance. Anything not in the terms is refused.
 */
export function evaluateException({ exceptionId, cell, date, durationMin = 60, terms, weather, nowMs = Date.now(), requestId = null }) {
  const base = evaluateBeekeeper({ cell, date, durationMin, terms, weather, nowMs, requestId });
  if (base.status === "unknown" || base.status === "not_affected") return base;
  const t = validateTerms(terms).terms;
  const x = t.exceptions.find((e) => e.id === exceptionId);
  const no = (reason) => ({ ...base, status: "no_window", windows: [], reason, exceptionId });
  if (!x) return { ...no("This exception is not in the published terms."), exceptionId: null };
  if (t.closedDates.includes(date)) return base;

  const timeZone = weather?.timezone || t.timezone || TIME_ZONE;
  const day = localDayBoundsUtc(date, timeZone);
  const noticeUtc = nowMs + x.minNoticeHours * HOUR_MS;
  let startUtc = Math.max(day.startUtc, noticeUtc);
  let endUtc = day.endUtc;
  if (x.kind === "before_sunrise") {
    const sunriseUtc = weather?.dailySunrise?.[date] ? parseForecastLocalIso(weather.dailySunrise[date], timeZone) : NaN;
    if (!Number.isFinite(sunriseUtc)) {
      return { ...no(`No sunrise forecast available for ${date}.`), status: "unknown" };
    }
    startUtc = Math.max(startUtc, localToUtcMs(date, x.from, timeZone));
    endUtc = sunriseUtc;
  }
  startUtc = Math.ceil(startUtc / MINUTE_MS) * MINUTE_MS;
  endUtc = Math.floor(endUtc / MINUTE_MS) * MINUTE_MS;
  if (endUtc - startUtc < durationMin * MINUTE_MS) {
    return no(
      noticeUtc > day.startUtc
        ? `needs ${x.minNoticeHours} hours' notice, so not before ${formatLocalDateTime(noticeUtc, timeZone).replace("T", " ")}`
        : `no ${durationMin}-minute window on ${date}`
    );
  }
  return {
    ...base,
    status: "windows",
    exceptionId: x.id,
    exceptionLabel: x.label,
    reason: x.label,
    windows: [formatInterval({ startUtc, endUtc }, timeZone)],
  };
}

/**
 * Answer "can you make an exception?" for one date: every published exception, open or not.
 */
export function listExceptions({ terms, ...query }) {
  return (validateTerms(terms).terms?.exceptions || []).map((x) => {
    const a = evaluateException({ ...query, terms, exceptionId: x.id });
    const w = a.windows?.[0];
    return { id: x.id, label: x.label, window: w ? `${w.startLocal}-${w.endLocal}` : null, ...(w ? {} : { notPossible: a.reason }) };
  });
}

/**
 * Compute suitable weather UTC intervals on `date` from normalized Open-Meteo hourly data.
 */
export function weatherSuitableIntervals({ date, weather, thresholds }) {
  if (!weather || !Array.isArray(weather.hourly) || weather.hourly.length === 0) {
    return { ok: false, reason: "No weather forecast loaded.", intervals: [], hours: [] };
  }
  const timeZone = weather.timezone || TIME_ZONE;
  const day = localDayBoundsUtc(date, timeZone);

  const maxWindKmh = Number(thresholds?.maxWindKmh ?? 15);
  const maxPrecipMm = Number(thresholds?.maxPrecipMm ?? 0.1);
  const maxPrecipProb = Number(thresholds?.maxPrecipProb ?? 30);

  const rawIntervals = [];
  const hours = [];

  for (const h of weather.hourly) {
    const startUtc = h.utcMs;
    const endUtc = startUtc + HOUR_MS;
    if (endUtc <= day.startUtc || startUtc >= day.endUtc) continue;

    const clampedStart = Math.max(startUtc, day.startUtc);
    const clampedEnd = Math.min(endUtc, day.endUtc);

    const windOk = typeof h.windKmh === "number" && Number.isFinite(h.windKmh) && h.windKmh <= maxWindKmh;
    const precipOk = typeof h.precipMm === "number" && Number.isFinite(h.precipMm) && h.precipMm <= maxPrecipMm;
    const probOk =
      h.precipProb === null ||
      h.precipProb === undefined ||
      (typeof h.precipProb === "number" && Number.isFinite(h.precipProb) && h.precipProb <= maxPrecipProb);

    const missingData = typeof h.windKmh !== "number" || !Number.isFinite(h.windKmh) ||
      typeof h.precipMm !== "number" || !Number.isFinite(h.precipMm);

    const ok = !missingData && windOk && precipOk && probOk;
    const reasons = [];
    if (missingData) reasons.push("missing forecast data");
    else {
      if (!windOk) reasons.push(`wind ${h.windKmh} km/h > ${maxWindKmh}`);
      if (!precipOk) reasons.push(`rain ${h.precipMm} mm > ${maxPrecipMm}`);
      if (!probOk) reasons.push(`rain chance ${h.precipProb}% > ${maxPrecipProb}%`);
    }

    hours.push({
      startUtc: clampedStart,
      endUtc: clampedEnd,
      localHour: formatLocalTime(clampedStart, timeZone),
      windKmh: h.windKmh,
      precipMm: h.precipMm,
      precipProb: h.precipProb,
      ok,
      reasons,
    });

    if (ok) {
      rawIntervals.push({ startUtc: clampedStart, endUtc: clampedEnd });
    }
  }

  if (hours.length === 0) {
    return { ok: false, reason: `No forecast hours available for ${date}.`, intervals: [], hours: [] };
  }

  return {
    ok: true,
    reason: null,
    intervals: mergeIntervals(rawIntervals),
    hours,
    sunsetLocal: weather.dailySunset?.[date] ? weather.dailySunset[date].slice(11, 16) : null,
    sunsetUtc: weather.dailySunset?.[date] ? parseForecastLocalIso(weather.dailySunset[date], timeZone) : null,
    timeZone,
  };
}

/**
 * Intersect all affected beekeepers' windows, weather suitability, and desired duration.
 * Silence rule: if ANY beekeeper has status === "unknown", allResponded is false and
 * overallStatus is "unknown" (never claims "all agreed").
 */
export function computeCommonWindows({
  cell,
  date,
  desiredStartLocal = "14:00",
  durationMin = 60,
  weather,
  thresholds = { maxWindKmh: 15, maxPrecipMm: 0.1, maxPrecipProb: 30 },
  beekeepers = [],
  limits = {},
}) {
  const timeZone = weather?.timezone || TIME_ZONE;
  const day = localDayBoundsUtc(date, timeZone);
  const desiredStartUtc = localToUtcMs(date, desiredStartLocal, timeZone);
  const desiredEndUtc = desiredStartUtc + durationMin * MINUTE_MS;

  const unknownBeekeepers = beekeepers.filter((b) => !b.answer || b.answer.status === "unknown");
  const noWindowBeekeepers = beekeepers.filter((b) => b.answer?.status === "no_window");
  const affectedWithWindows = beekeepers.filter((b) => b.answer?.status === "windows");
  const notAffectedBeekeepers = beekeepers.filter((b) => b.answer?.status === "not_affected");

  const weatherCheck = weatherSuitableIntervals({ date, weather, thresholds });

  // Intersect beekeeper windows (starting from full day)
  let bkIntersection = [{ startUtc: day.startUtc, endUtc: day.endUtc }];
  for (const b of affectedWithWindows) {
    const ivs = (b.answer.windows || []).map((w) => ({
      startUtc: w.startUtc,
      endUtc: w.endUtc,
    }));
    bkIntersection = intersectIntervals(bkIntersection, ivs);
  }
  if (noWindowBeekeepers.length > 0) {
    bkIntersection = [];
  }

  // The farmer's own limits: earliest start and latest finish. They stay on the page.
  const limitInterval = {
    startUtc: limits.notBefore ? localToUtcMs(date, limits.notBefore, timeZone) : day.startUtc,
    endUtc: limits.finishBy ? localToUtcMs(date, limits.finishBy, timeZone) : day.endUtc,
  };
  const own = limitInterval.startUtc < limitInterval.endUtc ? [limitInterval] : [];
  const workable = weatherCheck.ok ? intersectIntervals(own, weatherCheck.intervals) : [];
  const combinedRaw = intersectIntervals(bkIntersection, workable);

  const commonIntervals = combinedRaw.filter(
    (iv) => iv.endUtc - iv.startUtc >= durationMin * MINUTE_MS
  );

  // Determine whether desired slot fits each layer
  const desiredFitsWeather =
    weatherCheck.ok &&
    weatherCheck.intervals.some((iv) => iv.startUtc <= desiredStartUtc && iv.endUtc >= desiredEndUtc);

  const desiredFitsLimits = own.some((iv) => iv.startUtc <= desiredStartUtc && iv.endUtc >= desiredEndUtc);

  const desiredFitsBeekeepers =
    unknownBeekeepers.length === 0 &&
    noWindowBeekeepers.length === 0 &&
    affectedWithWindows.every((b) =>
      (b.answer.windows || []).some((w) => w.startUtc <= desiredStartUtc && w.endUtc >= desiredEndUtc)
    );

  const desiredConflicts = [];
  if (!weatherCheck.ok) {
    desiredConflicts.push(`Weather: ${weatherCheck.reason}`);
  } else if (!desiredFitsWeather) {
    const badHours = weatherCheck.hours.filter(
      (h) => h.endUtc > desiredStartUtc && h.startUtc < desiredEndUtc && !h.ok
    );
    const msgs = Array.from(new Set(badHours.flatMap((h) => h.reasons)));
    desiredConflicts.push(`Weather: ${msgs.join(", ") || "outside suitable range"}`);
  }
  for (const b of beekeepers) {
    const st = b.answer?.status || "unknown";
    if (st === "unknown") {
      desiredConflicts.push(`${b.name}: unknown (${b.answer?.reason || "no response"})`);
    } else if (st === "no_window") {
      desiredConflicts.push(`${b.name}: no window (${b.answer?.reason || "closed"})`);
    } else if (st === "windows") {
      const fits = (b.answer.windows || []).some(
        (w) => w.startUtc <= desiredStartUtc && w.endUtc >= desiredEndUtc
      );
      if (!fits) {
        desiredConflicts.push(`${b.name}: ${b.answer.reason || "outside allowed window"}`);
      }
    }
  }

  // Who stands in the way: a beekeeper without whom the others, the weather and the farmer would agree.
  const fits = (list) => list.some((iv) => iv.endUtc - iv.startUtc >= durationMin * MINUTE_MS);
  const blockers = fits(combinedRaw)
    ? []
    : beekeepers
        .filter((b) => b.answer?.status === "windows" || b.answer?.status === "no_window")
        .filter((b) => {
          let rest = workable;
          for (const o of beekeepers) {
            if (o.id === b.id || o.answer?.status === "not_affected") continue;
            rest = intersectIntervals(rest, o.answer?.status === "windows" ? o.answer.windows : []);
          }
          return fits(rest);
        })
        .map((b) => b.id);

  let overallStatus;
  let allResponded = unknownBeekeepers.length === 0;
  let summary;

  if (!allResponded) {
    overallStatus = "unknown";
    summary = `Unconfirmed: waiting on or missing response from ${unknownBeekeepers.map((b) => b.name).join(", ")}.`;
  } else if (!weatherCheck.ok) {
    overallStatus = "unknown";
    summary = `Unknown: ${weatherCheck.reason}`;
  } else if (noWindowBeekeepers.length > 0) {
    overallStatus = "no_window";
    summary = `No common window on ${date}: ${noWindowBeekeepers.map((b) => b.name).join(", ")} cannot offer one.`;
  } else if (desiredFitsWeather && desiredFitsBeekeepers && desiredFitsLimits) {
    overallStatus = "ok";
    summary = `${desiredStartLocal}–${formatLocalTime(desiredEndUtc, timeZone)} fits all responded rules and the weather forecast.`;
  } else if (commonIntervals.length > 0) {
    overallStatus = "reschedule";
    const first = formatInterval(commonIntervals[0], timeZone);
    summary = `${desiredStartLocal} does not fit. First common window: ${first.startLocal}–${first.endLocal}.`;
  } else {
    overallStatus = "no_window";
    summary = `No common window on ${date}.`;
  }

  // Only expose common windows if ALL beekeepers responded and weather is available
  const publicCommon =
    allResponded && weatherCheck.ok ? commonIntervals.map((iv) => formatInterval(iv, timeZone)) : [];

  const nearestWindow = publicCommon.length > 0 ? publicCommon[0] : null;

  // Build hourly timeline slots for UI ribbon
  const timeline = [];
  const slotHours = weatherCheck.hours.length > 0 ? weatherCheck.hours : buildEmptyHours(day, timeZone);
  for (const h of slotHours) {
    const bkStates = {};
    for (const b of beekeepers) {
      const st = b.answer?.status || "unknown";
      if (st === "not_affected") bkStates[b.id] = "not_affected";
      else if (st === "unknown") bkStates[b.id] = "unknown";
      else if (st === "no_window") bkStates[b.id] = "blocked";
      else if (st === "windows") {
        const covered = (b.answer.windows || []).some(
          (w) => w.startUtc <= h.startUtc && w.endUtc >= h.endUtc
        );
        const partial = !covered && (b.answer.windows || []).some(
          (w) => w.startUtc < h.endUtc && w.endUtc > h.startUtc
        );
        bkStates[b.id] = covered ? "open" : partial ? "partial" : "blocked";
      }
    }
    const commonCovered = publicCommon.some((w) => w.startUtc < h.endUtc && w.endUtc > h.startUtc);
    timeline.push({
      startUtc: h.startUtc,
      endUtc: h.endUtc,
      localHour: h.localHour,
      windKmh: h.windKmh,
      precipMm: h.precipMm,
      precipProb: h.precipProb,
      weatherOk: weatherCheck.ok ? h.ok : null,
      weatherReasons: h.reasons || [],
      beekeepers: bkStates,
      common: commonCovered,
      withinLimits: limitInterval.startUtc < h.endUtc && limitInterval.endUtc > h.startUtc,
      isDesired: h.endUtc > desiredStartUtc && h.startUtc < desiredEndUtc,
    });
  }

  return {
    cell,
    date,
    timeZone,
    desiredStartLocal,
    desiredEndLocal: formatLocalTime(desiredEndUtc, timeZone),
    desiredStartUtc,
    desiredEndUtc,
    durationMin,
    allResponded,
    weatherOk: weatherCheck.ok,
    weatherReason: weatherCheck.reason,
    sunsetLocal: weatherCheck.sunsetLocal || null,
    sunsetUtc: weatherCheck.sunsetUtc || null,
    overallStatus,
    summary,
    desiredConflicts,
    commonWindows: publicCommon,
    nearestWindow,
    blockers: allResponded && weatherCheck.ok ? blockers : [],
    limits: { notBefore: limits.notBefore || null, finishBy: limits.finishBy || null },
    counts: {
      unknown: unknownBeekeepers.length,
      noWindow: noWindowBeekeepers.length,
      affected: affectedWithWindows.length + noWindowBeekeepers.length,
      notAffected: notAffectedBeekeepers.length,
    },
    timeline,
    disclaimer: "The product label and local law come first.",
  };
}

function buildEmptyHours(day, timeZone) {
  const out = [];
  for (let t = day.startUtc; t < day.endUtc; t += HOUR_MS) {
    out.push({
      startUtc: t,
      endUtc: Math.min(t + HOUR_MS, day.endUtc),
      localHour: formatLocalTime(t, timeZone),
      windKmh: null,
      precipMm: null,
      precipProb: null,
      ok: false,
      reasons: ["no forecast"],
    });
  }
  return out;
}
