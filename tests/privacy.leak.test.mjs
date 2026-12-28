import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { findForbiddenLocationKeys, validateTerms } from "../packages/core/terms.mjs";
import { buildBeekeeperSiteFiles } from "../packages/site-generator/generator.mjs";
import { saveNotice, validateNoticeInput } from "../sites/field/lib/notices.mjs";

const MARKER_LAT = 39.771391;
const MARKER_LON = -96.442817;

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

test("no built site contains exact demo hive coordinates", () => {
  const forbiddenStrings = ["39.96", "-96.04", "39.93", "-96.07", "39.98", "-95.25", "39.95", "-96.05"];
  for (const site of ["ada", "tomas", "june", "field"]) {
    const files = walk(path.resolve("sites", site)).filter((f) => !f.includes(`${path.sep}runtime${path.sep}`));
    for (const f of files) {
      const text = readFileSync(f, "utf8");
      for (const s of forbiddenStrings) {
        // Allow user placeholder text in field's local GPS input example only
        if (site === "field" && f.endsWith("index.html") && (s === "39.95" || s === "-96.05")) continue;
        if (site === "field" && f.endsWith("app.js") && (s === "39.95" || s === "-96.05")) continue;
        assert.equal(text.includes(s), false, `Found coordinate marker ${s} in ${f}`);
      }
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
    "39.7713",
    "39.7714",
    "-96.4428",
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
    cell: "21:32",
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
      cell: "21:32",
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
  assert.equal(rawStored.includes("21:32"), true);
});
