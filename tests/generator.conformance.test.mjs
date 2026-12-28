import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildBeekeeperSiteZip } from "../packages/site-generator/generator.mjs";
import { validateTerms } from "../packages/core/terms.mjs";

const RUNTIME_DIR = "/tmp/agentic-web/skills/agentify-website/runtime";
const SERVE = "/tmp/agentic-web/skills/agentify-website/scripts/serve_site.mjs";
const CHECK_SITE = "/tmp/agentic-web/conformance/check_site.mjs";

function collectRuntimeFiles(dir, prefix = "runtime") {
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    const rel = `${prefix}/${name}`;
    if (statSync(full).isDirectory()) out.push(...collectRuntimeFiles(full, rel));
    else out.push({ path: rel, content: readFileSync(full) });
  }
  return out;
}

test("generated bee site ZIP contains zero coordinates, extracts cleanly, and PASSES conformance", async () => {
  const MARKER_LAT = -33.842173;
  const MARKER_LON = -56.619482;
  const runtimeFiles = collectRuntimeFiles(RUNTIME_DIR);

  const built = buildBeekeeperSiteZip({
    apiaryName: "Prairie Creek Bees",
    lat: MARKER_LAT,
    lon: MARKER_LON,
    minNoticeHours: 12,
    earliestAfterSunsetMin: 30,
    latestLocal: "22:00",
    note: "Generated in browser test.",
    runtimeFiles,
  });

  const tmpDir = mkdtempSync(path.join(os.tmpdir(), "bys-zip-test-"));
  const zipPath = path.join(tmpDir, "site.zip");
  const extractDir = path.join(tmpDir, "site");
  let serverProc = null;

  try {
    writeFileSync(zipPath, built.zipBytes);
    // Extract via python3 zipfile (always available, zero external dependency)
    execFileSync("python3", [
      "-c",
      `import zipfile, sys; zipfile.ZipFile(sys.argv[1]).extractall(sys.argv[2])`,
      zipPath,
      extractDir,
    ]);

    // Verify ZERO occurrences of marker coordinate in any extracted file
    const needles = ["-33.842173", "-56.619482", "-33.8421", "-33.8422", "-56.6194", "-56.6195", "842173", "619482"];
    const scanDir = (d) => {
      for (const name of readdirSync(d)) {
        const full = path.join(d, name);
        if (statSync(full).isDirectory()) scanDir(full);
        else {
          const text = readFileSync(full, "utf8");
          for (const n of needles) {
            assert.equal(text.includes(n), false, `Marker ${n} leaked into extracted ${full}`);
          }
        }
      }
    };
    scanDir(extractDir);

    // Validate terms.json
    const terms = JSON.parse(readFileSync(path.join(extractDir, "terms.json"), "utf8"));
    assert.equal(validateTerms(terms).ok, true);
    assert.equal(terms.cells.length, 9);

    // Serve extracted site and run official conformance check!
    const port = 18190;
    serverProc = spawn(process.execPath, [SERVE, extractDir, "--port", String(port)], {
      stdio: ["ignore", "pipe", "pipe"],
    });
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("Server failed to start")), 5000);
      serverProc.stdout.on("data", (d) => {
        if (d.toString().includes(String(port))) {
          clearTimeout(timer);
          resolve();
        }
      });
    });

    let out = "";
    try {
      out = execFileSync(
        process.execPath,
        [CHECK_SITE, `http://127.0.0.1:${port}/`, "--local-site", "--chrome", process.env.CHROME || "/run/current-system/sw/bin/google-chrome-stable", "--json"],
        { encoding: "utf8", timeout: 90000 }
      );
    } catch (e) {
      out = e.stdout || "";
      if (!out) throw e;
    }
    const report = JSON.parse(out);
    assert.equal(
      report.result,
      "PASS",
      `Generated site conformance failed: ${report.summary}\n${report.checks
        .filter((c) => c.status === "fail")
        .map((c) => `${c.code} ${c.id}: ${c.findings.map((f) => f.message).join(" | ")}`)
        .join("\n")}`
    );
  } finally {
    serverProc?.kill();
    rmSync(tmpDir, { recursive: true, force: true });
  }
});
