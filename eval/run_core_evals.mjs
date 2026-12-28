// Produces quantitative evaluation JSON files for measurements A (grid), B (windows), C (silence).
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import {
  REGION,
  ROWS,
  COLS,
  LAT_STEP,
  LON_STEP,
  cellBounds,
  cellIdOf,
  parseId,
  haversineMiles,
  id,
  inRegion,
  noticeCells,
} from "../packages/core/grid.mjs";
import { computeCommonWindows, evaluateBeekeeper, formatLocalDateTime, localDayBoundsUtc, localToUtcMs } from "../packages/core/windows.mjs";
import { normalizeOpenMeteo } from "../packages/core/weather.mjs";

const OUT_DIR = path.resolve("eval/results");
mkdirSync(OUT_DIR, { recursive: true });

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// --- Measurement A: Grid Privacy & Coverage ---
function runGridEval() {
  const seed = 20261229;
  const rng = mulberry32(seed);
  const hives = [
    [-34.5, -58.5],
    [-34.5, -55.5],
    [-32.5, -58.5],
    [-32.5, -55.5],
    [-34.5, -57.0],
    [-32.5, -57.0],
    [-33.5, -58.5],
    [-33.5, -55.5],
    [-33.5, -57.0],
    [-33.78, -56.88],
    [-33.19, -57.44],
    [-34.25, -55.75],
  ];
  const samplesPerHive = 150000; // 1.8M total; >330k within 3 miles even with edge hives
  let totalPoints = 0;
  let pointsWithin3Miles = 0;
  let missedWithin3Miles = 0;
  let pointsInPublishedBlock = 0;
  let falsePositivesOver3Miles = 0;

  for (const [hLat, hLon] of hives) {
    const pub = new Set(noticeCells(hLat, hLon));
    // Sample inside bounding box of 3x3 block (~15-16 km across) to measure both coverage & false positive rate
    const [hr, hc] = parseId(cellIdOf(hLat, hLon));
    const minLat = REGION.south + (hr - 1) * LAT_STEP;
    const maxLat = REGION.south + (hr + 2) * LAT_STEP;
    const minLon = REGION.west + (hc - 1) * LON_STEP;
    const maxLon = REGION.west + (hc + 2) * LON_STEP;

    for (let i = 0; i < samplesPerHive; i++) {
      const fLat = minLat + rng() * (maxLat - minLat);
      const fLon = minLon + rng() * (maxLon - minLon);
      if (!inRegion(fLat, fLon)) continue;
      totalPoints++;
      const dist = haversineMiles(hLat, hLon, fLat, fLon);
      const flagged = pub.has(cellIdOf(fLat, fLon));
      if (flagged) pointsInPublishedBlock++;
      if (dist <= 3.0) {
        pointsWithin3Miles++;
        if (!flagged) missedWithin3Miles++;
      } else if (flagged) {
        falsePositivesOver3Miles++;
      }
    }
  }

  // Indistinguishability test: 5,000 points inside one cell produce identical publication
  const cellId = id([20, 30]);
  const b = cellBounds(cellId);
  const eps = 1e-9;
  const baseline = JSON.stringify(noticeCells(b.south + eps, b.west + eps));
  let indistMatches = 0;
  for (let i = 0; i < 5000; i++) {
    const lat = b.south + eps + rng() * (b.north - b.south - 2 * eps);
    const lon = b.west + eps + rng() * (b.east - b.west - 2 * eps);
    if (JSON.stringify(noticeCells(lat, lon)) === baseline) indistMatches++;
  }

  if (pointsWithin3Miles < 300000) throw new Error(`Only ${pointsWithin3Miles} points checked: this result would mean nothing.`);

  const result = {
    seed,
    region: REGION,
    gridRows: ROWS,
    gridCols: COLS,
    cellHeightKm: Number((LAT_STEP * 111.195).toFixed(3)),
    cellWidthKmSouth: Number((LON_STEP * 111.195 * Math.cos((REGION.south * Math.PI) / 180)).toFixed(3)),
    cellWidthKmNorth: Number((LON_STEP * 111.195 * Math.cos((REGION.north * Math.PI) / 180)).toFixed(3)),
    hivesTested: hives.length,
    totalPointsTested: totalPoints,
    pointsWithin3Miles,
    missedWithin3Miles,
    pointsInPublishedBlock,
    falsePositivesOver3Miles,
    falsePositiveShareOfAlerts: Number((falsePositivesOver3Miles / pointsInPublishedBlock).toFixed(4)),
    indistinguishabilityTrials: 5000,
    indistinguishabilityMatches: indistMatches,
    publishedBlockAreaKm2Approx: Number(
      (9 * LAT_STEP * 111.195 * LON_STEP * 111.195 * Math.cos((33.5 * Math.PI) / 180)).toFixed(1)
    ),
    centerCellAreaKm2Approx: Number(
      (LAT_STEP * 111.195 * LON_STEP * 111.195 * Math.cos((33.5 * Math.PI) / 180)).toFixed(1)
    ),
    timestamp: new Date().toISOString(),
  };
  writeFileSync(path.join(OUT_DIR, "grid_eval.json"), JSON.stringify(result, null, 2));
  return result;
}

// --- Measurement B: Windows vs Minute-by-Minute Brute Force ---
function runWindowsEval() {
  const seed = 991177;
  const rng = mulberry32(seed);
  const timeZone = "America/Chicago";
  const dates = ["2026-03-08", "2026-06-15", "2026-09-20", "2026-11-01", "2026-12-30"];
  const MINUTE_MS = 60 * 1000;
  const HOUR_MS = 60 * MINUTE_MS;

  let trials = 1200;
  let mismatches = 0;

  for (let i = 0; i < trials; i++) {
    const date = dates[Math.floor(rng() * dates.length)];
    const sunsetLocal = `${String(17 + Math.floor(rng() * 4)).padStart(2, "0")}:${String(Math.floor(rng() * 60)).padStart(2, "0")}`;
    const dayForWeather = localDayBoundsUtc(date, timeZone);
    const times = [];
    const winds = [];
    const precips = [];
    const probs = [];
    for (let t = dayForWeather.startUtc; t < dayForWeather.endUtc; t += HOUR_MS) {
      times.push(formatLocalDateTime(t, timeZone));
      winds.push(Math.floor(rng() * 30));
      precips.push(rng() < 0.2 ? 0.5 : 0);
      probs.push(Math.floor(rng() * 80));
    }
    const weather = normalizeOpenMeteo(
      {
        timezone: timeZone,
        hourly: { time: times, wind_speed_10m: winds, precipitation: precips, precipitation_probability: probs },
        daily: { time: [date], sunset: [`${date}T${sunsetLocal}`], sunrise: [`${date}T06:30`] },
      },
      "K12",
      "2026-12-28T12:00:00Z"
    );
    const thresholds = { maxWindKmh: 10 + Math.floor(rng() * 15), maxPrecipMm: 0.1, maxPrecipProb: 30 + Math.floor(rng() * 50) };
    const durationMin = [30, 60, 90, 120][Math.floor(rng() * 4)];
    const nowMs = localToUtcMs(date, "00:00", timeZone) + (-36 + Math.floor(rng() * 60)) * HOUR_MS;
    const termsList = Array.from({ length: 3 }, () => ({
      cells: rng() < 0.75 ? ["K12"] : ["ZZ99"],
      minNoticeHours: [0, 6, 12, 24][Math.floor(rng() * 4)],
      earliestAfterSunsetMin: rng() < 0.5 ? Math.floor(rng() * 90) - 15 : null,
      latestLocal: rng() < 0.5 ? `${19 + Math.floor(rng() * 5)}:00` : null,
      closedDates: rng() < 0.08 ? [date] : [],
      updated: new Date(nowMs - 2 * 24 * HOUR_MS).toISOString(),
    }));

    const beekeepers = termsList.map((tm, idx) => ({
      id: `bk${idx}`,
      name: `BK ${idx}`,
      answer: evaluateBeekeeper({ cell: "K12", date, durationMin, terms: tm, weather, nowMs }),
    }));
    const res = computeCommonWindows({ cell: "K12", date, desiredStartLocal: "14:00", durationMin, weather, thresholds, beekeepers });

    const day = localDayBoundsUtc(date, timeZone);
    const totalMinutes = Math.round((day.endUtc - day.startUtc) / MINUTE_MS);
    const okMin = new Uint8Array(totalMinutes);
    for (let m = 0; m < totalMinutes; m++) {
      const t = day.startUtc + m * MINUTE_MS;
      const tEnd = t + MINUTE_MS;
      const hr = weather.hourly.find((h) => h.utcMs <= t && h.utcMs + HOUR_MS >= tEnd);
      if (!hr || hr.windKmh > thresholds.maxWindKmh || hr.precipMm > thresholds.maxPrecipMm || hr.precipProb > thresholds.maxPrecipProb) continue;
      let ok = true;
      for (const tm of termsList) {
        if (!tm.cells.includes("K12")) continue;
        if (tm.closedDates.includes(date)) { ok = false; break; }
        if (tm.minNoticeHours > 0 && t < nowMs + tm.minNoticeHours * HOUR_MS) { ok = false; break; }
        if (tm.earliestAfterSunsetMin !== null) {
          const sunUtc = localToUtcMs(date, weather.dailySunset[date].slice(11, 16), timeZone);
          if (t < sunUtc + tm.earliestAfterSunsetMin * MINUTE_MS) { ok = false; break; }
        }
        if (tm.latestLocal !== null) {
          const latUtc = localToUtcMs(date, tm.latestLocal, timeZone, true);
          if (tEnd > latUtc) { ok = false; break; }
        }
      }
      if (ok) okMin[m] = 1;
    }
    const brute = [];
    let start = -1;
    for (let m = 0; m <= totalMinutes; m++) {
      if (m < totalMinutes && okMin[m] === 1) { if (start === -1) start = m; }
      else if (start !== -1) {
        if (m - start >= durationMin) brute.push([day.startUtc + start * MINUTE_MS, day.startUtc + m * MINUTE_MS]);
        start = -1;
      }
    }
    const got = res.commonWindows.map((w) => [w.startUtc, w.endUtc]);
    if (JSON.stringify(got) !== JSON.stringify(brute)) mismatches++;
  }

  const result = { seed, trials, mismatches, dstDatesIncluded: ["2026-03-08", "2026-11-01"], timestamp: new Date().toISOString() };
  writeFileSync(path.join(OUT_DIR, "windows_eval.json"), JSON.stringify(result, null, 2));
  return result;
}

// --- Measurement C: Silence Is Never Consent ---
function runSilenceEval() {
  const date = "2026-12-30";
  const nowMs = Date.parse("2026-12-29T12:00:00Z");
  const weather = normalizeOpenMeteo(
    {
      timezone: "America/Chicago",
      hourly: {
        time: Array.from({ length: 24 }, (_, h) => `${date}T${String(h).padStart(2, "0")}:00`),
        wind_speed_10m: Array(24).fill(5),
        precipitation: Array(24).fill(0),
        precipitation_probability: Array(24).fill(0),
      },
      daily: { time: [date], sunset: [`${date}T17:15`], sunrise: [`${date}T07:35`] },
    },
    "AB12",
    "2026-12-29T12:00:00Z"
  );
  const validTerms = { cells: ["AB12"], minNoticeHours: 0, earliestAfterSunsetMin: 0, latestLocal: "22:00", closedDates: [], updated: "2026-12-28T12:00:00Z" };
  const good = evaluateBeekeeper({ cell: "AB12", date, durationMin: 60, terms: validTerms, weather, nowMs });

  const cases = [
    { name: "consent_declined", answer: { status: "unknown", reason: "Declined consent card" } },
    { name: "network_timeout", answer: { status: "unknown", reason: "Timeout" } },
    { name: "http_404", answer: { status: "unknown", reason: "HTTP 404" } },
    { name: "malformed_json", answer: evaluateBeekeeper({ cell: "AB12", date, terms: "{not-json", weather, nowMs }) },
    { name: "stale_terms_31d", answer: evaluateBeekeeper({ cell: "AB12", date, terms: { ...validTerms, updated: "2026-11-27T12:00:00Z" }, weather, nowMs }) },
    { name: "wrong_requestId", answer: evaluateBeekeeper({ cell: "AB12", date, terms: validTerms, weather, nowMs, requestId: "req-1", expectedRequestId: "req-2" }) },
    { name: "missing_sunset", answer: evaluateBeekeeper({ cell: "AB12", date, terms: validTerms, weather: { ...weather, dailySunset: {} }, nowMs }) },
    { name: "forbidden_coord_key", answer: evaluateBeekeeper({ cell: "AB12", date, terms: { ...validTerms, lat: -33.5, lon: -57.0 }, weather, nowMs }) },
  ];

  const details = cases.map((c) => {
    const res = computeCommonWindows({
      cell: "AB12",
      date,
      desiredStartLocal: "18:00",
      durationMin: 60,
      weather,
      beekeepers: [{ id: "ada", name: "Ada", answer: good }, { id: "tomas", name: "Tomas", answer: c.answer }],
    });
    return { name: c.name, bkStatus: c.answer.status, overallStatus: res.overallStatus, allResponded: res.allResponded, passed: c.answer.status === "unknown" && res.overallStatus === "unknown" && !res.allResponded };
  });

  const result = {
    totalCases: details.length,
    passed: details.filter((d) => d.passed).length,
    failed: details.filter((d) => !d.passed).length,
    cases: details,
    timestamp: new Date().toISOString(),
  };
  writeFileSync(path.join(OUT_DIR, "silence_eval.json"), JSON.stringify(result, null, 2));
  return result;
}

const g = runGridEval();
const w = runWindowsEval();
const s = runSilenceEval();
console.log(JSON.stringify({ grid: g, windows: w, silence: s }, null, 2));
