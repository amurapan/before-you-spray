import test from "node:test";
import assert from "node:assert/strict";
import {
  REGION,
  LAT_STEP,
  LON_STEP,
  ROWS,
  COLS,
  cellOf,
  id,
  parseId,
  cellBounds,
  cellCenter,
  inRegion,
  noticeCells,
  haversineMiles,
  cellIdOf,
} from "../packages/core/grid.mjs";

// Deterministic PRNG (mulberry32)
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

test("grid cell dimensions are at least 5 km across demo region", () => {
  // Check at southern and northern edges
  for (const lat of [REGION.south, -33.5, REGION.north]) {
    const heightKm = LAT_STEP * 111.195;
    const widthKm = LON_STEP * 111.195 * Math.cos((lat * Math.PI) / 180);
    assert.ok(heightKm >= 4.999, `height ${heightKm} km < 5 km`);
    assert.ok(widthKm >= 5.0, `width ${widthKm} km < 5 km at lat ${lat}`);
  }
  assert.ok(ROWS > 40 && COLS > 50);
});

test("grid refuses coordinates outside demo region", () => {
  assert.equal(inRegion(-34.501, -57), false);
  assert.equal(inRegion(-32.499, -57), false);
  assert.equal(inRegion(-33, -58.501), false);
  assert.equal(inRegion(-33, -55.499), false);
  assert.throws(() => noticeCells(-35.5, -57), /outside the demo region/);
  assert.throws(() => cellOf(-31.5, -57), /outside the demo region/);
  assert.throws(() => cellOf(-33, -54.0), /outside the demo region/);
});

test("noticeCells always returns sorted unique 9-cell 3x3 block", () => {
  const block = noticeCells(-33.75, -57.25);
  assert.equal(block.length, 9);
  assert.equal(new Set(block).size, 9);
  assert.deepEqual(block, [...block].sort());
});

test("5000 points inside a single cell yield identical publication", () => {
  const rng = mulberry32(20261229);
  const sampleCell = id([20, 30]);
  const b = cellBounds(sampleCell);
  const eps = 1e-9;
  const baseline = noticeCells(b.south + eps, b.west + eps);

  for (let i = 0; i < 5000; i++) {
    const lat = b.south + eps + rng() * (b.north - b.south - 2 * eps);
    const lon = b.west + eps + rng() * (b.east - b.west - 2 * eps);
    assert.deepEqual(noticeCells(lat, lon), baseline);
  }
});

test("300000+ random points within 3 miles of hives have zero misses", () => {
  const rng = mulberry32(424242);
  // Test interior and all 4 region edges/corners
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
    [-33.95, -56.42],
  ];
  const samplesPerHive = 100000;
  let within3Miles = 0;
  let missed = 0;

  for (const [hLat, hLon] of hives) {
    const published = new Set(noticeCells(hLat, hLon));
    const maxDegLat = 3.05 / 69.0;
    const maxDegLon = 3.05 / (69.0 * Math.cos((hLat * Math.PI) / 180));
    for (let i = 0; i < samplesPerHive; i++) {
      const fLat = hLat + (rng() * 2 - 1) * maxDegLat;
      const fLon = hLon + (rng() * 2 - 1) * maxDegLon;
      if (!inRegion(fLat, fLon)) continue;
      const dist = haversineMiles(hLat, hLon, fLat, fLon);
      if (dist <= 3.0) {
        within3Miles++;
        if (!published.has(cellIdOf(fLat, fLon))) {
          missed++;
        }
      }
    }
  }
  assert.ok(within3Miles >= 300000, `Expected >=300k samples within 3mi, got ${within3Miles}`);
  assert.equal(missed, 0, `Missed ${missed} points within 3 miles!`);
});

test("cellCenter is strictly inside cellBounds and parseId round-trips", () => {
  const cid = "P27";
  assert.deepEqual(parseId(cid), [25, 14]);
  const b = cellBounds(cid);
  const c = cellCenter(cid);
  assert.ok(c.lat > b.south && c.lat < b.north);
  assert.ok(c.lon > b.west && c.lon < b.east);
});
