"use strict";

// Engine test for the apply lane: normalize the tracked rev2 fixture copy and
// re-extract, asserting the tab-built signature grid is now a real 2-row table
// whose value cells carry name+title as separate paragraphs — the shape the
// compile and fill lanes give whole-cell editable fields to. Skips cleanly when
// the builder binary is unavailable. Run: node --test tests/label-grid-engine.test.js

const fs = require("fs");
const fsp = require("fs/promises");
const os = require("os");
const path = require("path");
const test = require("node:test");
const assert = require("node:assert/strict");

// Load backend/.env the way server.js does so this exercises the same
// Document Builder binary the app runs: the /usr/bin default is an older
// build whose CreateTable takes the arguments in the opposite order.
const { config } = require("dotenv");
config({ path: path.join(__dirname, "..", ".env") });

const { normalizeDocxFile } = require("../src/modules/templates/docx/docx-normalizer");
const { extractSemanticStructure } = require("../src/modules/templates/docx/semantic-extractor");

const DOCBUILDER_PATH = process.env.DOCBUILDER_PATH || "/usr/bin/onlyoffice-documentbuilder";
const hasEngine = fs.existsSync(DOCBUILDER_PATH);
const engineSkip = hasEngine ? false : "onlyoffice-documentbuilder binary not available";

const FIXTURE = path.join(__dirname, "fixtures", "it316.docx");

test(
  "a label-header tab grid materializes into a real multi-paragraph table",
  { skip: engineSkip, timeout: 240_000 },
  async () => {
    const dir = await fsp.mkdtemp(path.join(os.tmpdir(), "label-grid-engine-"));
    const file = path.join(dir, "rev2.docx");
    try {
      await fsp.copyFile(FIXTURE, file);

      const pass1 = await normalizeDocxFile(file);
      const grids = pass1.edits.filter((edit) => edit.kind === "materializeLabelGrid");
      assert.equal(grids.length, 1);
      assert.deepEqual(grids[0].removeBodyIndices, [102, 101, 99]);

      const structure = await extractSemanticStructure(file);
      const table = structure.sections.find(
        (block) => block.type === "table" && (block.fullRows?.[0] ?? []).includes("Prepared:"),
      );
      assert.ok(table, "the materialized signature table is missing from the structure");
      assert.notEqual(table.synthetic, true);
      assert.equal(table.rows, 2);
      assert.equal(table.cols, 3);
      assert.deepEqual(table.fullRows[0], ["Prepared:", "Reviewed:", "Approved:"]);
      assert.deepEqual(table.fullRows[1], [
        "IAN P. BENITEZ, DIT\nInstructor",
        "ROSEL O. ONESA, MIT\nProgram Chair, BSIT",
        "CHALLIZ D. OMOROG, DIT\nDean",
      ]);
      // One extra paragraph per value cell: the title sits below the name in
      // the same editable cell, which is the whole point of materializing.
      assert.deepEqual(table.cellFormats[1].map((cell) => (cell.extraParagraphs ?? []).length), [1, 1, 1]);

      const pass2 = await normalizeDocxFile(file);
      const lingering = (pass2.edits ?? []).filter((edit) => edit.kind === "materializeLabelGrid");
      assert.deepEqual(lingering, [], "materialization must not re-plan on an already materialized doc");
    } finally {
      await fsp.rm(dir, { recursive: true, force: true });
    }
  },
);
