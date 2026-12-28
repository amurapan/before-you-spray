// Open-Meteo hourly forecast fetcher.
// Requests weather strictly by CELL CENTER — never by the farmer's exact field coordinates.

import { TIME_ZONE, cellCenter } from "./grid.mjs";
import { parseForecastLocalIso } from "./windows.mjs";

export const WEATHER_ATTRIBUTION = "Weather data by Open-Meteo.com (CC BY 4.0)";
export const OPEN_METEO_ENDPOINT = "https://api.open-meteo.com/v1/forecast";

/**
 * Fetch hourly wind/rain and daily sunset from Open-Meteo for the center of a grid cell.
 */
export async function fetchCellForecast(cellId, { fetchImpl = globalThis.fetch, forecastDays = 10 } = {}) {
  if (typeof fetchImpl !== "function") {
    throw new Error("No fetch implementation available.");
  }
  const center = cellCenter(cellId);
  const url = new URL(OPEN_METEO_ENDPOINT);
  url.searchParams.set("latitude", String(center.lat));
  url.searchParams.set("longitude", String(center.lon));
  url.searchParams.set("hourly", "wind_speed_10m,precipitation,precipitation_probability");
  url.searchParams.set("daily", "sunset,sunrise");
  url.searchParams.set("wind_speed_unit", "kmh");
  url.searchParams.set("timezone", "auto");
  url.searchParams.set("forecast_days", String(forecastDays));

  const res = await fetchImpl(url.toString(), { credentials: "omit" });
  if (!res.ok) {
    throw new Error(`Open-Meteo returned HTTP ${res.status}.`);
  }
  const data = await res.json();
  return normalizeOpenMeteo(data, cellId, new Date().toISOString());
}

/**
 * Normalize an Open-Meteo JSON response into our canonical weather structure.
 */
export function normalizeOpenMeteo(data, cellId, fetchedAt = new Date().toISOString()) {
  if (!data || !data.hourly || !Array.isArray(data.hourly.time)) {
    throw new Error("Invalid Open-Meteo response: missing hourly.time.");
  }
  const timezone = typeof data.timezone === "string" && data.timezone ? data.timezone : TIME_ZONE;
  const times = data.hourly.time;
  const winds = data.hourly.wind_speed_10m || [];
  const precips = data.hourly.precipitation || [];
  const probs = data.hourly.precipitation_probability || [];

  const seenLocal = new Set();
  const hourly = times.map((t, i) => {
    const preferLater = seenLocal.has(t);
    seenLocal.add(t);
    return {
      localTime: t,
      utcMs: parseForecastLocalIso(t, timezone, preferLater),
      windKmh: typeof winds[i] === "number" && Number.isFinite(winds[i]) ? winds[i] : null,
      precipMm: typeof precips[i] === "number" && Number.isFinite(precips[i]) ? precips[i] : null,
      precipProb: typeof probs[i] === "number" && Number.isFinite(probs[i]) ? probs[i] : null,
    };
  });

  const dailySunset = {};
  const dailySunrise = {};
  if (data.daily && Array.isArray(data.daily.time)) {
    data.daily.time.forEach((d, i) => {
      if (data.daily.sunset?.[i]) dailySunset[d] = data.daily.sunset[i];
      if (data.daily.sunrise?.[i]) dailySunrise[d] = data.daily.sunrise[i];
    });
  }

  return {
    source: "open-meteo",
    attribution: WEATHER_ATTRIBUTION,
    fetchedAt,
    cellId,
    timezone,
    hourly,
    dailySunset,
    dailySunrise,
  };
}
