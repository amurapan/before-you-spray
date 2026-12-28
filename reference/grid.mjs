// Coarse public grid. A hive's exact position never leaves the beekeeper's device:
// only the 3x3 block of cells around its cell is published.
// Demo region only: lat 39..41. LON_STEP is set at the northern edge, so every cell is >= 5 km wide.
export const REGION = { south: 39, north: 41, west: -98, east: -94 };
const KM = 111.195, SIDE = 5;
export const LAT_STEP = SIDE / KM;
export const LON_STEP = SIDE / (KM * Math.cos((REGION.north + 0.1) * Math.PI / 180));
export const cellOf = (lat, lon) => [Math.floor((lat - REGION.south) / LAT_STEP), Math.floor((lon - REGION.west) / LON_STEP)];
export const id = ([r, c]) => `${r}:${c}`;
export const noticeCells = (lat, lon) => { const [r, c] = cellOf(lat, lon); const out = []; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) out.push(id([r + i, c + j])); return out; };
