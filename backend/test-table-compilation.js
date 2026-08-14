const path = require("path");
const fs = require("fs");
const { extractSemanticStructure } = require("./src/modules/templates/docx/semantic-extractor");
const { applyTagsToDocx } = require("./src/modules/templates/docx/tag-applicator");
const { enrichClassification } = require("./src/modules/templates/analysis/enrich-classification");
const { normalizeClassification } = require("./src/modules/templates/analysis/normalize-classification");

async function testTemplate(templatePath, classificationPath) {
  console.log(`\n==================================================`);
  console.log(`Testing template: ${templatePath}`);
  console.log(`==================================================`);

  const semantic = await extractSemanticStructure(templatePath, { includeFullText: true });
  let classification;

  if (classificationPath && fs.existsSync(classificationPath)) {
    const raw = JSON.parse(fs.readFileSync(classificationPath, "utf8"));
    classification = enrichClassification(normalizeClassification(raw), semantic);
  } else {
    console.log("No classification path provided, using fallback enrichment...");
    classification = enrichClassification({ loops: [], variables: [] }, semantic);
  }

  const taggedBuffer = await applyTagsToDocx(templatePath, classification);
  const tmpOut = path.join("/tmp", `test-compiled-${path.basename(templatePath)}`);
  fs.writeFileSync(tmpOut, taggedBuffer);

  const compiledSemantic = await extractSemanticStructure(tmpOut, { includeFullText: true });
  const tables = compiledSemantic.sections.filter(s => s.type === "table");

  console.log(`Compiled DOCX written to: ${tmpOut}`);
  console.log(`Found ${tables.length} tables in compiled document:`);

  let allOk = true;

  tables.forEach((t, idx) => {
    console.log(`\n  Table ${t.blockId} (index ${idx}) - ${t.rows} rows, ${t.cols} cols:`);
    t.fullRows.forEach((r, rIdx) => {
      console.log(`    Row ${rIdx}: ${JSON.stringify(r)}`);
    });

    // Verification assertions:
    // 1. Table must not have completely empty rows (unless intended)
    // 2. Row 0 (column header) must not have lost its titles
    const row0 = t.fullRows[0] || [];
    const row0Texts = row0.filter(c => (c || "").trim().length > 0);

    if (t.rows > 1 && row0Texts.length === 0) {
      console.error(`  [ERROR] Table ${t.blockId} has an empty header row!`);
      allOk = false;
    }
  });

  return allOk;
}

async function main() {
  const newTemplateOk = await testTemplate(
    path.join(__dirname, "../.files/new-template.docx"),
    path.join(__dirname, "scripts/.repro-classification.json"),
  );

  const syllabusNoMarkingsOk = await testTemplate(
    path.join(__dirname, "../.files/syllabus-no-markings.docx"),
    null,
  );

  console.log(`\n==================================================`);
  if (newTemplateOk && syllabusNoMarkingsOk) {
    console.log("SUCCESS: All table compilation tests PASSED!");
  } else {
    console.error("FAILURE: Some table compilation tests failed!");
    process.exit(1);
  }
}

main().catch(err => {
  console.error("Test failed with error:", err);
  process.exit(1);
});
