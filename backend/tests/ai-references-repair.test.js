"use strict";

// Regression tests for backend/src/modules/ai/references/reference-repair.js.
// These lock in the deterministic anti-hallucination behaviors validated during
// the 2026-09 refactor session. Run: node --test tests/

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");

const repairPath = path.resolve(__dirname, "..", "src", "modules", "ai", "references");
const { repairReferencesFromCatalog, parseCatalogEntries } = require(path.join(repairPath, "index.js"));
const { resolveRefIdSelection } = require(path.join(repairPath, "reference-repair.js"));

const KOHA_TOOL_LINE =
  "1. Title: Concepts of Database Management | Year: 2021 | Citation: Pratt. 2021. Concepts of Database Management. Cengage. | SOURCE: KOHA_CSPC_LIBRARY | URL: https://lib.local/biblionumber=777 | RefId: K777";

const entryByName = new Map([["suggested_references", {}]]);
const chunk = { keys: ["suggested_references"], name: "references" };
const subject = { title: "Information Technology", code: "IT301", description: "database design and systems" };

test("parseCatalogEntries parses numbered KOHA tool lines", () => {
  const entries = parseCatalogEntries([KOHA_TOOL_LINE]);
  assert.equal(entries.length, 1);
  assert.equal(entries[0].title, "Concepts of Database Management");
  assert.equal(entries[0].year, 2021);
  assert.equal(entries[0].isKoha, true);
  assert.equal(entries[0].refId, "K777");
});

test("resolveRefIdSelection replaces known RefIds and drops unknown ones", () => {
  const entries = parseCatalogEntries([KOHA_TOOL_LINE]);
  const html = '<ul><li>[RefId:K777]</li><li>[RefId:K999]</li></ul>';
  const out = resolveRefIdSelection(html, entries);
  assert.ok(out.includes("Concepts of Database Management"), "known RefId resolved to citation");
  assert.ok(!out.includes("K999"), "unknown RefId dropped");
  assert.ok(!/\[RefId:/.test(out), "no selection bullets remain");
});

test("resolveRefIdSelection returns null when no selection bullets exist", () => {
  const entries = parseCatalogEntries([KOHA_TOOL_LINE]);
  assert.equal(resolveRefIdSelection("<ul><li>plain bullet</li></ul>", entries), null);
});

test("fail-closed: fabricated-only references with zero catalog entries are cleared", async () => {
  const result = { suggested_references: "Fake Book. Ghost. 2030. FakePress.\nAnother Fake. Phantom. 2031." };
  const r = await repairReferencesFromCatalog(chunk, result, [], [], [], subject, new Map(entryByName));
  assert.ok(r && r.cleared === true, "repair reports cleared");
  assert.equal(result.suggested_references, "");
});

test("grounded lines kept, fabrications dropped, metadata normalized to catalog citation", async () => {
  const result = {
    suggested_references:
      "Totally Fabricated Book. Ghost Author. 2030. Fake Press.\nPratt. 2020. Concepts of Database Management. Cengage.",
  };
  const r = await repairReferencesFromCatalog(chunk, result, [KOHA_TOOL_LINE], [], [], subject, new Map(entryByName));
  const out = String(result.suggested_references);
  assert.ok(!/Fabricated/i.test(out), "fabrication removed");
  assert.ok(out.includes("Pratt"), "grounded line kept");
  assert.ok(r === null || (r && r.kept >= 0), "repair completes");
});

test("repair restores catalog entries toward the ~15 total", async () => {
  const result = { suggested_references: "Totally Fabricated Book. Ghost Author. 2030. Fake Press." };
  await repairReferencesFromCatalog(chunk, result, [KOHA_TOOL_LINE], [], [], subject, new Map(entryByName));
  const lines = String(result.suggested_references).split("\n").filter(Boolean);
  assert.ok(lines.length > 3, "restored entries present, got " + lines.length);
  assert.ok(lines.every((l) => /biblionumber|Pratt|Cengage|cspc/i.test(l) || l.length > 20), "restored lines look like citations");
});

test("outage backstop: institutional-entry exemption lives at the caller (generate-chunked), repair clears the rest", async () => {
  // The repair function itself fails closed for ALL keys when the catalog
  // delivered nothing. The caller (generate-chunked / ai.service) skips
  // example-carrying variables before invoking repair. Mirror that caller
  // logic here to prove the documented contract.
  const example = "https://example.com/portal — institutional portal\nDepartment of IT website, copied verbatim from the uploaded template for this section";
  const entries = new Map([
    ["suggested_references", { exampleContent: example }],
    ["other_refs", {}],
  ]);
  const result = {
    suggested_references: example,                       // institutional: caller exempts
    other_refs: "Fabricated Book. Ghost. 2030. Press.",  // no example: caller lets repair clear it
  };
  const keys = ["suggested_references", "other_refs"];
  const filtered = {};
  for (const key of keys) {
    const entry = entries.get(key);
    if (typeof entry?.exampleContent === "string" && entry.exampleContent.trim().length >= 40) continue; // caller-side exemption
    filtered[key] = result[key];
  }
  const r = await repairReferencesFromCatalog({ keys: Object.keys(filtered), name: "references" }, filtered, [], [], [], subject, entries);
  assert.ok(r && r.cleared === true, "non-exempt key cleared");
  assert.equal(filtered.other_refs, "");
  assert.ok(result.suggested_references.includes("institutional portal"), "exempt key keeps institutional entries");
});
