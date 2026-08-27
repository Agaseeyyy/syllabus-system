// Smoke test for the import extraction pipeline (no DB, no LLM, no network).
// Usage: node backend/scripts/smoke-import-extraction.js [file1] [file2 ...]
// Defaults to .files/new-template.pdf and .files/syllabus-no-markings.docx.
// Exercises import/extractor directly. Run after touching extractor.js or the
// OnlyOffice/poppler toolchain; every fixture must yield >0 sections.
require("dotenv").config();
const path = require("path");
const {
  extractImportedSections,
  serializeSectionsForLlm,
} = require("../src/modules/syllabus/import/extractor");

const repoRoot = path.resolve(__dirname, "..", "..");
const defaults = [
  path.join(repoRoot, ".files", "new-template.pdf"),
  path.join(repoRoot, ".files", "syllabus-no-markings.docx"),
];

(async () => {
  const files = process.argv.slice(2).length ? process.argv.slice(2) : defaults;
  let failed = false;

  for (const file of files) {
    console.log(`=== FILE: ${file} ===`);
    try {
      const sections = await extractImportedSections(file);
      const paragraphs = sections.filter((s) => s.type === "paragraph");
      const tables = sections.filter((s) => s.type === "table");
      const serialized = serializeSectionsForLlm(sections);

      console.log(`SECTIONS_TOTAL=${sections.length}`);
      console.log(`PARAGRAPHS=${paragraphs.length}`);
      console.log(`TABLES=${tables.length}`);
      for (const t of tables) {
        const nonEmptyHeader = (t.headerTexts || []).filter(Boolean).length;
        console.log(
          `  TABLE tbl=${t.blockId} rows=${t.rows} cols=${t.cols} headerTexts=${nonEmptyHeader} fullRows=${(t.fullRows || []).length}`,
        );
      }
      console.log("--- FIRST 5 PARAGRAPHS ---");
      for (const p of paragraphs.slice(0, 5)) {
        console.log(`  ${p.fullText.slice(0, 100)}`);
      }
      console.log(`SERIALIZED_CHARS=${serialized.length}`);

      if (sections.length === 0) {
        console.error(`FAIL: zero sections extracted from ${file}`);
        failed = true;
      }
    } catch (err) {
      console.error(`FAIL: ${file}: ${err.message}`);
      failed = true;
    }
  }

  console.log(failed ? "SMOKE_RESULT=FAIL" : "SMOKE_RESULT=PASS");
  process.exit(failed ? 1 : 0);
})();
