import test from "node:test";
import assert from "node:assert/strict";
import {
  addDays,
  computeCommonWindows,
  evaluateBeekeeper,
  formatLocalTime,
  localDayBoundsUtc,
  localToUtcMs,
} from "../packages/core/windows.mjs";
import { normalizeOpenMeteo } from "../packages/core/weather.mjs";

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;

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

function makeHourlyWeather(date, timeZone, hoursData, sunsetLocal = "20:00") {
  const times = [];
  const winds = [];
  const precips = [];
  const probs = [];
  for (let h = 0; h < 24; h++) {
    const hh = String(h).padStart(2, "0");
    times.push(`${date}T${hh}:00`);
    const item = hoursData[h] || { wind: 8, precip: 0, prob: 10 };
    winds.push(item.wind);
    precips.push(item.precip);
    probs.push(item.prob);
  }
  return normalizeOpenMeteo(
    {
      timezone: timeZone,
      hourly: {
        time: times,
        wind_speed_10m: winds,
        precipitation: precips,
        precipitation_probability: probs,
      },
      daily: {
        time: [date],
        sunset: [`${date}T${sunsetLocal}`],
        sunrise: [`${date}T06:30`],
      },
    },
    "10:10",
    "2026-12-28T12:00:00Z"
  );
}

// Independent brute-force minute-by-minute solver
function bruteForceMinuteWindows({ date, timeZone, durationMin, weather, thresholds, termsList, nowMs }) {
  const day = localDayBoundsUtc(date, timeZone);
  const totalMinutes = Math.round((day.endUtc - day.startUtc) / MINUTE_MS);
  const okMin = new Uint8Array(totalMinutes);

  for (let m = 0; m < totalMinutes; m++) {
    const t = day.startUtc + m * MINUTE_MS;
    const tEnd = t + MINUTE_MS;
    // Weather check for minute [t, t+1min)
    const hr = weather.hourly.find((h) => h.utcMs <= t && h.utcMs + HOUR_MS >= tEnd);
    if (!hr) continue;
    if (hr.windKmh > thresholds.maxWindKmh) continue;
    if (hr.precipMm > thresholds.maxPrecipMm) continue;
    if (hr.precipProb > thresholds.maxPrecipProb) continue;

    // Beekeeper rules check for minute [t, t+1min)
    let ok = true;
    for (const tm of termsList) {
      if (!tm.cells.includes("10:10")) continue;
      if (tm.closedDates.includes(date)) { ok = false; break; }
      if (tm.minNoticeHours > 0 && t < nowMs + tm.minNoticeHours * HOUR_MS) { ok = false; break; }
      if (tm.earliestAfterSunsetMin !== null) {
        const sunIso = weather.dailySunset[date];
        const sunUtc = localToUtcMs(date, sunIso.slice(11, 16), timeZone);
        if (t < sunUtc + tm.earliestAfterSunsetMin * MINUTE_MS) { ok = false; break; }
      }
      if (tm.latestLocal !== null) {
        const latUtc = localToUtcMs(date, tm.latestLocal, timeZone, true);
        if (tEnd > latUtc) { ok = false; break; }
      }
    }
    if (ok) okMin[m] = 1;
  }

  // Extract maximal runs >= durationMin
  const runs = [];
  let start = -1;
  for (let m = 0; m <= totalMinutes; m++) {
    if (m < totalMinutes && okMin[m] === 1) {
      if (start === -1) start = m;
    } else if (start !== -1) {
      const len = m - start;
      if (len >= durationMin) {
        runs.push({
          startUtc: day.startUtc + start * MINUTE_MS,
          endUtc: day.startUtc + m * MINUTE_MS,
        });
      }
      start = -1;
    }
  }
  return runs;
}

test("DST spring-forward (2026-03-08 America/Chicago) has 23-hour day", () => {
  const day = localDayBoundsUtc("2026-03-08", "America/Chicago");
  assert.equal((day.endUtc - day.startUtc) / HOUR_MS, 23);
  const w = makeHourlyWeather("2026-03-08", "America/Chicago", {}, "18:55");
  const terms = {
    cells: ["10:10"],
    minNoticeHours: 0,
    earliestAfterSunsetMin: 30,
    latestLocal: "22:00",
    closedDates: [],
    updated: "2026-03-07T12:00:00Z",
  };
  const ans = evaluateBeekeeper({
    cell: "10:10",
    date: "2026-03-08",
    durationMin: 60,
    terms,
    weather: w,
    nowMs: Date.parse("2026-03-07T12:00:00Z"),
  });
  assert.equal(ans.status, "windows");
  assert.equal(ans.windows[0].startLocal, "19:25");
  assert.equal(ans.windows[0].endLocal, "22:00");
});

test("DST fall-back (2026-11-01 America/Chicago) has 25-hour day", () => {
  const day = localDayBoundsUtc("2026-11-01", "America/Chicago");
  assert.equal((day.endUtc - day.startUtc) / HOUR_MS, 25);
  // Ensure 25 hourly slots are built when no forecast
  const res = computeCommonWindows({
    cell: "10:10",
    date: "2026-11-01",
    desiredStartLocal: "14:00",
    durationMin: 60,
    weather: { timezone: "America/Chicago", hourly: [], dailySunset: {} },
    beekeepers: [],
  });
  assert.equal(res.timeline.length, 25);
  assert.equal(res.overallStatus, "unknown");
});

test("1000 random window problems match independent minute-by-minute brute force", () => {
  const rng = mulberry32(991177);
  const timeZone = "America/Chicago";
  const dates = ["2026-06-15", "2026-07-04", "2026-09-20", "2026-12-30"];

  for (let i = 0; i < 1000; i++) {
    const date = dates[Math.floor(rng() * dates.length)];
    const sunsetHour = 17 + Math.floor(rng() * 4); // 17..20
    const sunsetMin = Math.floor(rng() * 60);
    const sunsetLocal = `${String(sunsetHour).padStart(2, "0")}:${String(sunsetMin).padStart(2, "0")}`;

    const hoursData = {};
    for (let h = 0; h < 24; h++) {
      hoursData[h] = {
        wind: Math.floor(rng() * 30),
        precip: rng() < 0.2 ? 0.5 : 0,
        prob: Math.floor(rng() * 80),
      };
    }
    const weather = makeHourlyWeather(date, timeZone, hoursData, sunsetLocal);
    const thresholds = {
      maxWindKmh: 10 + Math.floor(rng() * 15),
      maxPrecipMm: 0.1,
      maxPrecipProb: 30 + Math.floor(rng() * 50),
    };
    const durationMin = [30, 60, 90, 120][Math.floor(rng() * 4)];
    const nowOffsetHours = -36 + Math.floor(rng() * 60);
    const nowMs = localToUtcMs(date, "00:00", timeZone) + nowOffsetHours * HOUR_MS;

    const termsList = [];
    for (let k = 0; k < 3; k++) {
      const affected = rng() < 0.75;
      const closed = rng() < 0.08;
      const useSunset = rng() < 0.5;
      const useLatest = rng() < 0.5;
      termsList.push({
        cells: affected ? ["10:10"] : ["99:99"],
        minNoticeHours: [0, 6, 12, 24][Math.floor(rng() * 4)],
        earliestAfterSunsetMin: useSunset ? Math.floor(rng() * 90) - 15 : null,
        latestLocal: useLatest ? `${19 + Math.floor(rng() * 5)}:00` : null,
        closedDates: closed ? [date] : [],
        updated: new Date(nowMs - 2 * 24 * HOUR_MS).toISOString(),
      });
    }

    const beekeepers = termsList.map((tm, idx) => ({
      id: `bk${idx}`,
      name: `BK ${idx}`,
      answer: evaluateBeekeeper({
        cell: "10:10",
        date,
        durationMin,
        terms: tm,
        weather,
        nowMs,
      }),
    }));

    const res = computeCommonWindows({
      cell: "10:10",
      date,
      desiredStartLocal: "14:00",
      durationMin,
      weather,
      thresholds,
      beekeepers,
    });

    const brute = bruteForceMinuteWindows({
      date,
      timeZone,
      durationMin,
      weather,
      thresholds,
      termsList,
      nowMs,
    });

    const got = res.commonWindows.map((w) => ({ startUtc: w.startUtc, endUtc: w.endUtc }));
    assert.deepEqual(got, brute, `Mismatch on trial ${i} (${date}, sunset ${sunsetLocal}, dur ${durationMin})`);
  }
});

test("addDays and formatLocalTime work across month/year boundaries", () => {
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  const utc = localToUtcMs("2026-06-15", "20:30", "America/Chicago");
  assert.equal(formatLocalTime(utc, "America/Chicago"), "20:30");
});
