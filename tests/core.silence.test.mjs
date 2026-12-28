import test from "node:test";
import assert from "node:assert/strict";
import { computeCommonWindows, evaluateBeekeeper } from "../packages/core/windows.mjs";
import { computeTermsDigest, validateTerms, verifyTermsMatch } from "../packages/core/terms.mjs";
import { normalizeOpenMeteo } from "../packages/core/weather.mjs";

const DATE = "2026-12-30";
const NOW_MS = Date.parse("2026-12-29T12:00:00Z");

const WEATHER = normalizeOpenMeteo(
  {
    timezone: "America/Chicago",
    hourly: {
      time: Array.from({ length: 24 }, (_, h) => `${DATE}T${String(h).padStart(2, "0")}:00`),
      wind_speed_10m: Array(24).fill(5),
      precipitation: Array(24).fill(0),
      precipitation_probability: Array(24).fill(0),
    },
    daily: { time: [DATE], sunset: [`${DATE}T17:15`], sunrise: [`${DATE}T07:35`] },
  },
  "12:34",
  "2026-12-29T12:00:00Z"
);

const VALID_TERMS = {
  cells: ["12:34"],
  minNoticeHours: 0,
  earliestAfterSunsetMin: 0,
  latestLocal: "22:00",
  closedDates: [],
  updated: "2026-12-28T12:00:00Z",
};

test("stale terms (> 30 days) return unknown/unconfirmed, never consent", () => {
  const stale = { ...VALID_TERMS, updated: "2026-11-20T12:00:00Z" };
  const ans = evaluateBeekeeper({ cell: "12:34", date: DATE, durationMin: 60, terms: stale, weather: WEATHER, nowMs: NOW_MS });
  assert.equal(ans.status, "unknown");
  assert.equal(ans.unconfirmed, true);

  const res = computeCommonWindows({
    cell: "12:34",
    date: DATE,
    desiredStartLocal: "18:00",
    durationMin: 60,
    weather: WEATHER,
    beekeepers: [{ id: "ada", name: "Ada", answer: ans }],
  });
  assert.equal(res.allResponded, false);
  assert.equal(res.overallStatus, "unknown");
  assert.equal(res.commonWindows.length, 0);
});

test("mismatched requestId returns unknown and prevents all-agreed", () => {
  const ans = evaluateBeekeeper({
    cell: "12:34",
    date: DATE,
    durationMin: 60,
    terms: VALID_TERMS,
    weather: WEATHER,
    nowMs: NOW_MS,
    requestId: "req-OLD",
    expectedRequestId: "req-NEW",
  });
  assert.equal(ans.status, "unknown");
  assert.match(ans.reason, /requestId/i);
});

test("silence, timeout, 404, malformed JSON, refusal never show ok", () => {
  const silenceCases = [
    { label: "declined", answer: { status: "unknown", reason: "Visitor declined consent card." } },
    { label: "timeout", answer: { status: "unknown", reason: "Partner timed out." } },
    { label: "404", answer: { status: "unknown", reason: "Partner returned HTTP 404." } },
    { label: "bad_json", answer: evaluateBeekeeper({ cell: "12:34", date: DATE, terms: "{broken", weather: WEATHER, nowMs: NOW_MS }) },
    { label: "missing", answer: null },
  ];

  const goodAnswer = evaluateBeekeeper({ cell: "12:34", date: DATE, durationMin: 60, terms: VALID_TERMS, weather: WEATHER, nowMs: NOW_MS });
  assert.equal(goodAnswer.status, "windows");

  for (const sc of silenceCases) {
    const res = computeCommonWindows({
      cell: "12:34",
      date: DATE,
      desiredStartLocal: "18:00",
      durationMin: 60,
      weather: WEATHER,
      beekeepers: [
        { id: "ada", name: "Ada", answer: goodAnswer },
        { id: "tomas", name: "Tomas", answer: sc.answer },
      ],
    });
    assert.equal(res.allResponded, false, `Case ${sc.label} must not be allResponded`);
    assert.equal(res.overallStatus, "unknown", `Case ${sc.label} must yield unknown`);
    assert.equal(res.commonWindows.length, 0, `Case ${sc.label} must not expose common windows`);
  }
});

test("terms validator rejects exact coordinates / forbidden location keys", () => {
  const bad1 = { ...VALID_TERMS, lat: 40.0, lon: -96.0 };
  assert.equal(validateTerms(bad1).ok, false);
  const bad2 = { ...VALID_TERMS, meta: { coordinates: [40, -96] } };
  assert.equal(validateTerms(bad2).ok, false);
});

test("verifyTermsMatch detects tampered partner answer", () => {
  const ok = verifyTermsMatch(VALID_TERMS, VALID_TERMS);
  assert.equal(ok.match, true);
  assert.equal(ok.digest, computeTermsDigest(VALID_TERMS));

  const tampered = { ...VALID_TERMS, minNoticeHours: 0, earliestAfterSunsetMin: -60 };
  const bad = verifyTermsMatch(tampered, VALID_TERMS);
  assert.equal(bad.match, false);
});

test("missing sunset forecast yields unknown for after-sunset rule", () => {
  const noSunsetWeather = { ...WEATHER, dailySunset: {} };
  const ans = evaluateBeekeeper({ cell: "12:34", date: DATE, durationMin: 60, terms: VALID_TERMS, weather: noSunsetWeather, nowMs: NOW_MS });
  assert.equal(ans.status, "unknown");
});
