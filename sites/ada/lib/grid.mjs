// Coarse public grid. A hive's exact position never leaves the beekeeper's device:
// only the 3x3 block of cells around its cell is published.
// Demo region only: south-west Uruguay, lat -34.5..-32.5, lon -58.5..-55.5.
// LON_STEP is set slightly beyond the edge nearest the pole, so every cell is >= 5 km wide.
export const REGION = Object.freeze({ south: -34.5, north: -32.5, west: -58.5, east: -55.5 });
export const REGION_LABEL = "south-west Uruguay, 32.5–34.5°S, 55.5–58.5°W";
export const TIME_ZONE = "America/Montevideo";
const KM = 111.195;
const SIDE = 5;
export const LAT_STEP = SIDE / KM;
export const LON_STEP = SIDE / (KM * Math.cos((Math.max(Math.abs(REGION.south), Math.abs(REGION.north)) + 0.1) * Math.PI / 180));
export const CELL_SIZE_KM = SIDE;

export const ROWS = Math.ceil((REGION.north - REGION.south) / LAT_STEP);
export const COLS = Math.ceil((REGION.east - REGION.west) / LON_STEP);

// Cell names read like a map square: column letters, then row number ("P27").
// One spare row and column on each side keeps 3x3 blocks at the region edge valid.
export const CELL_ID_RE = /^[A-Z]{1,2}[1-9]\d{0,2}$/;

function lettersOf(n) {
  let out = "";
  for (let i = n + 1; i > 0; i = Math.floor((i - 1) / 26)) out = String.fromCharCode(65 + ((i - 1) % 26)) + out;
  return out;
}

function numberOf(letters) {
  let n = 0;
  for (const ch of letters) n = n * 26 + ch.charCodeAt(0) - 64;
  return n - 1;
}

export function inRegion(lat, lon) {
  return (
    typeof lat === "number" &&
    typeof lon === "number" &&
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    lat >= REGION.south &&
    lat <= REGION.north &&
    lon >= REGION.west &&
    lon <= REGION.east
  );
}

export function assertInRegion(lat, lon) {
  if (!inRegion(lat, lon)) {
    throw new Error(
      `Location is outside the demo region (${REGION_LABEL}).`
    );
  }
}

export function cellOf(lat, lon) {
  assertInRegion(lat, lon);
  return [
    Math.floor((lat - REGION.south) / LAT_STEP),
    Math.floor((lon - REGION.west) / LON_STEP),
  ];
}

export function id([r, c]) {
  return `${lettersOf(c + 1)}${r + 2}`;
}

export function isValidCellId(cellId) {
  return typeof cellId === "string" && CELL_ID_RE.test(cellId);
}

export function parseId(cellId) {
  if (!isValidCellId(cellId)) {
    throw new Error(`Invalid cell id: ${String(cellId)}`);
  }
  const [, letters, digits] = cellId.match(/^([A-Z]+)(\d+)$/);
  return [Number(digits) - 2, numberOf(letters) - 1];
}

export function cellBounds(cellId) {
  const [r, c] = parseId(cellId);
  return {
    south: REGION.south + r * LAT_STEP,
    north: REGION.south + (r + 1) * LAT_STEP,
    west: REGION.west + c * LON_STEP,
    east: REGION.west + (c + 1) * LON_STEP,
  };
}

export function cellCenter(cellId) {
  const b = cellBounds(cellId);
  return {
    lat: Number(((b.south + b.north) / 2).toFixed(4)),
    lon: Number(((b.west + b.east) / 2).toFixed(4)),
  };
}

export function isCellInRegion(cellId) {
  if (!isValidCellId(cellId)) return false;
  const [r, c] = parseId(cellId);
  return r >= 0 && r < ROWS && c >= 0 && c < COLS;
}

/**
 * Turn a private hive coordinate into a 3x3 block of public cell IDs.
 * Sorted lexicographically so the order never hints at which side of the cell
 * the point was on. The coordinate itself is not retained.
 */
export function noticeCells(lat, lon) {
  const [r, c] = cellOf(lat, lon);
  const out = [];
  for (let i = -1; i <= 1; i++) {
    for (let j = -1; j <= 1; j++) {
      out.push(id([r + i, c + j]));
    }
  }
  out.sort();
  return out;
}

/**
 * Merge multiple hive blocks into one deduplicated, sorted cell list.
 */
export function mergeNoticeCells(blocks) {
  const set = new Set();
  for (const block of blocks) {
    for (const c of block) {
      if (isValidCellId(c)) set.add(c);
    }
  }
  return Array.from(set).sort();
}

export function cellIdOf(lat, lon) {
  return id(cellOf(lat, lon));
}

export function haversineMiles(lat1, lon1, lat2, lon2) {
  const R = 3958.7613; // mean Earth radius in statute miles
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function haversineKm(lat1, lon1, lat2, lon2) {
  return haversineMiles(lat1, lon1, lat2, lon2) * 1.609344;
}

/**
 * Convert a cell ID to SVG coordinates inside a viewBox of width x height.
 */
export function cellToRect(cellId, width, height) {
  const [r, c] = parseId(cellId);
  const b = cellBounds(cellId);
  const x = ((b.west - REGION.west) / (REGION.east - REGION.west)) * width;
  const w = ((b.east - b.west) / (REGION.east - REGION.west)) * width;
  const y = ((REGION.north - b.north) / (REGION.north - REGION.south)) * height;
  const h = ((b.north - b.south) / (REGION.north - REGION.south)) * height;
  return { r, c, x, y, w, h };
}
