import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { findForbiddenLocationKeys, validateTerms } from "../packages/core/terms.mjs";
import { buildBeekeeperSiteFiles } from "../packages/site-generator/generator.mjs";
import { saveNotice, validateNoticeInput } from "../sites/field/lib/notices.mjs";

const MARKER_LAT = -33.771391;
const MARKER_LON = -57.442817;

function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    if (name === "node_modules" || name === ".vercel") continue;
    if (statSync(p).isDirectory()) out.push(...walk(p));
    else out.push(p);
  }
  return out;
}

test("no beekeeper site terms.json or manifest contains coordinates or forbidden keys", () => {
  for (const id of ["ada", "tomas", "june"]) {
    const siteDir = path.resolve("sites", id);
    const terms = JSON.parse(readFileSync(path.join(siteDir, "terms.json"), "utf8"));
    const v = validateTerms(terms);
    assert.equal(v.ok, true, `${id} terms.json invalid: ${v.errors?.join(" ")}`);
    assert.deepEqual(findForbiddenLocationKeys(terms), []);

    const net = JSON.parse(readFileSync(path.join(siteDir, `${id}_bees.network.json`), "utf8"));
    assert.deepEqual(findForbiddenLocationKeys(net), []);
    // Verify sly_data is absent/empty
    for (const tool of net.tools || []) {
      assert.equal(tool.allow?.sly_data, undefined);
      assert.equal(tool.allow?.to_downstream?.sly_data, undefined);
    }
  }
});

test("no beekeeper site contains any decimal position inside the demo region", () => {
  for (const site of ["ada", "tomas", "june"]) {
    const files = walk(path.resolve("sites", site)).filter((f) => !f.includes(`${path.sep}runtime${path.sep}`));
    for (const f of files) {
      const text = readFileSync(f, "utf8");
      // -32.5 / -34.5 / -55.5 / -58.5 are the public edges of the whole region.
      const hits = (text.match(/-(3[234]|5[5678])\.\d+/g) || []).filter((x) => !["-32.5", "-34.5", "-55.5", "-58.5"].includes(x));
      assert.deepEqual(hits, [], `Position-like number in ${f}`);
    }
  }
});

test("site generator strips marker coordinate from every generated file", () => {
  const res = buildBeekeeperSiteFiles({
    apiaryName: "Marker Test Bees",
    lat: MARKER_LAT,
    lon: MARKER_LON,
    minNoticeHours: 8,
    earliestAfterSunsetMin: 15,
    latestLocal: "21:30",
    note: "No coordinates here.",
  });
  const needles = [
    String(MARKER_LAT),
    String(MARKER_LON),
    "-33.7713",
    "-33.7714",
    "-57.4428",
    "771391",
    "442817",
  ];
  for (const file of res.files) {
    const text = typeof file.content === "string" ? file.content : new TextDecoder().decode(file.content);
    for (const n of needles) {
      assert.equal(text.includes(n), false, `Marker ${n} leaked into generated file ${file.path}`);
    }
  }
  const termsFile = res.files.find((f) => f.path === "terms.json");
  const parsed = JSON.parse(termsFile.content);
  assert.equal(validateTerms(parsed).ok, true);
  assert.equal(parsed.cells.length, 9);
});

test("notice validation rejects forbidden location keys and stores only coarse cell", () => {
  const bad = validateNoticeInput({
    cell: "P27",
    date: "2026-12-30",
    start: "18:00",
    durationMin: 60,
    lat: MARKER_LAT,
    lon: MARKER_LON,
  });
  assert.equal(bad.ok, false);

  const mem = new Map();
  const fakeStorage = {
    getItem: (k) => mem.get(k) ?? null,
    setItem: (k, v) => mem.set(k, v),
    removeItem: (k) => mem.delete(k),
  };
  const saved = saveNotice(
    "ada",
    {
      cell: "P27",
      date: "2026-12-30",
      start: "18:00",
      durationMin: 60,
      crop: "Soybeans",
      chemical: "SecretMix",
      fieldName: "North 40",
    },
    { storage: fakeStorage, prefix: "ADA" }
  );
  assert.equal(saved.ok, true);
  const rawStored = Array.from(mem.values()).join("\n");
  assert.equal(rawStored.includes("Soybeans"), false);
  assert.equal(rawStored.includes("SecretMix"), false);
  assert.equal(rawStored.includes("North 40"), false);
  assert.equal(rawStored.includes("P27"), true);
});
