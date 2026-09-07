"use strict";
const fs = require("fs");
const path = require("path");

const dir = "/tmp/audit-results";
const files = fs.readdirSync(dir).filter((f) => f.endsWith(".json"));

const summary = [];

for (const file of files) {
  const filePath = path.join(dir, file);
  try {
    const data = JSON.parse(fs.readFileSync(filePath, "utf8"));
    if (file.includes("pair_summary")) continue;

    const caseName = data.case || file.replace(".json", "");
    const suite = data.suite || "unknown";
    const ok = data.ok;
    const refCount = data.refCount ?? 0;
    const refsInDb = data.refsInDb ?? 0;
    const refsSuspect = data.refsSuspect ?? 0;
    const markers = data.fabricationMarkers?.length ?? 0;

    // Grounding rate
    const groundingRate = refCount > 0 ? refsInDb / refCount : (ok ? 1.0 : null);

    // Domain purity (check if any out-of-scope markers or wrong pool shipped)
    let domainPurity = 1.0;
    if (data.nursingShippedCount !== undefined && refCount > 0) {
      domainPurity = (refCount - data.nursingShippedCount) / refCount;
    }

    summary.push({
      file,
      caseName,
      suite,
      ok,
      refCount,
      refsInDb,
      refsSuspect,
      markers,
      groundingRate: groundingRate !== null ? (groundingRate * 100).toFixed(1) + "%" : "N/A",
      error: data.error ? data.error.slice(0, 100) : null,
      llmVerdict: data.llmVerdict ?? null,
      descFollowPass: data.descFollowPass ?? null,
    });
  } catch (e) {
    console.error(`Error reading ${file}:`, e.message);
  }
}

console.log("=== AUDIT CASES SUMMARY METRICS ===");
console.table(summary);

fs.writeFileSync("/tmp/audit-results/computed_summary.json", JSON.stringify(summary, null, 2));
console.log("Wrote /tmp/audit-results/computed_summary.json");
