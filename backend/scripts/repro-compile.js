/**
 * Repro script: run the full template compile pipeline on a DOCX and dump
 * artifacts (semantic structure, LLM classification, tagged docx, extracted
 * structure, assertion result) for inspection.
 *
 * Usage: node scripts/repro-compile.js <input.docx> [--skip-llm]
 */
const { config } = require("dotenv");
config();

const fs = require("fs");
const path = require("path");
const { extractSemanticStructure } = require("../src/modules/templates/docx/semantic-extractor");
const { analyzeTemplateStructure } = require("../src/modules/templates/analysis/template-ai.integration");
const { normalizeClassification } = require("../src/modules/templates/analysis/normalize-classification");
const { enrichClassification } = require("../src/modules/templates/analysis/enrich-classification");
const { applyTagsToDocx } = require("../src/modules/templates/docx/tag-applicator");
const { generateTaggedStructure } = require("../src/modules/templates/docx/structure");
const { extractTemplateStructure } = require("../src/modules/templates/structure/structure-extractor");
const {
  isTemplateControlField,
} = require("../src/modules/templates/structure/field-helpers");
const { convertDocxBufferToPdf } = require("../src/shared/lib/document-converter");

const input = process.argv[2];
if (!input) {
  console.error("Usage: node scripts/repro-compile.js <input.docx> [--skip-llm]");
  process.exit(1);
}
const skipLlm = process.argv.includes("--skip-llm");

const outDir = fs.mkdtempSync(path.join(require("os").tmpdir(), "repro-compile-"));
console.log("Output dir:", outDir);

function save(name, data) {
  fs.writeFileSync(path.join(outDir, name), data);
  console.log("Wrote", name, `(${data.length} bytes)`);
}

async function main() {
  const semantic = await extractSemanticStructure(input, { includeFullText: true });
  save("semantic.json", JSON.stringify(semantic, null, 2));

  let classification = null;
  if (skipLlm) {
    const rawPath = path.join(process.cwd(), "scripts", ".repro-classification.raw.json");
    const enrichedPath = path.join(process.cwd(), "scripts", ".repro-classification.json");
    if (fs.existsSync(rawPath)) {
      const raw = JSON.parse(fs.readFileSync(rawPath, "utf8"));
      classification = enrichClassification(normalizeClassification(raw), semantic);
      console.log("Loaded cached RAW classification (enriching)");
    } else if (fs.existsSync(enrichedPath)) {
      // The cached classification is already enriched; re-enriching it would
      // duplicate range variables and sections and corrupt the compile.
      classification = JSON.parse(fs.readFileSync(enrichedPath, "utf8"));
      console.log("Loaded cached ENRICHED classification (used as-is)");
    } else {
      console.error("--skip-llm set but no cached classification found");
      process.exit(1);
    }
  } else {
    const started = Date.now();
    classification = await analyzeTemplateStructure(semantic);
    console.log("LLM analysis took", ((Date.now() - started) / 1000).toFixed(1) + "s");
    save("classification.json", JSON.stringify(classification, null, 2));
  }

  console.log(
    `Classification: ${classification.variables?.length ?? 0} variables, ` +
      `${classification.loops?.length ?? 0} loops, ` +
      `${classification.lockedFields?.length ?? 0} locked fields, ` +
      `${classification.removeBlocks?.length ?? 0} removeBlocks`,
  );

  const tagged = await applyTagsToDocx(input, classification);
  save("compiled.docx", tagged);

  const expected = generateTaggedStructure(classification);
  save("expected-structure.json", JSON.stringify(expected, null, 2));

  const compiledPath = path.join(outDir, "compiled.docx");
  const extracted = await extractTemplateStructure(compiledPath);
  save("extracted-structure.json", JSON.stringify(extracted, null, 2));

  // Assert like compileTemplate does.
  const missingVars = (expected.variables ?? [])
    .map((v) => v.name)
    .filter((name) => !new Set((extracted.variables ?? []).map((v) => v.name)).has(name));
  const missingLoopFields = [];
  for (const loop of expected.loops ?? []) {
    const fields = new Set(
      ((extracted.loops ?? []).find((l) => l.name === loop.name)?.fields ?? []).map(
        (f) => f.name,
      ),
    );
    if (!fields.size) {
      missingLoopFields.push(`${loop.name}.*`);
      continue;
    }
    for (const field of loop.fields ?? []) {
      if (isTemplateControlField(field.name)) continue;
      if (!fields.has(field.name)) missingLoopFields.push(`${loop.name}.${field.name}`);
    }
  }
  console.log("\n=== ASSERTION ===");
  if (missingVars.length || missingLoopFields.length) {
    console.log("MISSING VARIABLES:", JSON.stringify(missingVars, null, 2));
    console.log("MISSING LOOP FIELDS:", JSON.stringify(missingLoopFields, null, 2));
  } else {
    console.log("OK - all expected tags found in compiled docx");
  }

  // PDF render for text inspection
  try {
    const pdf = await convertDocxBufferToPdf(tagged);
    save("compiled.pdf", pdf);
    console.log("\nPDF rendered OK");
  } catch (err) {
    console.error("\nPDF render failed:", err.message);
  }

  // Render a filled sample (what the preview pane shows) for content checks.
  try {
    const { buildSampleContents } = require("../src/modules/templates/utils/build-sample-contents");
    const { generateTemplateDocument } = require("../src/modules/templates/template-export.service");
    const { prisma } = require("../src/shared/lib/db");
    const sampleData = buildSampleContents(classification, classification.lockedFields ?? {});
    const created = await prisma.template.create({
      data: {
        name: "__repro_sample__",
        status: "active",
        path: outDir + "/compiled.docx",
        originalPath: outDir + "/compiled.docx",
        structure: expected,
        lockedFields: classification.lockedFields ?? {},
        version: 0,
      },
    });
    const { buffer } = await generateTemplateDocument(created.id, sampleData);
    save("sample-rendered.pdf", await convertDocxBufferToPdf(buffer));
    console.log("\nSample render OK");
    await prisma.template.delete({ where: { id: created.id } });
  } catch (err) {
    console.error("\nSample render failed:", err.message);
  }
}

main().catch((err) => {
  console.error("Pipeline failed:", err);
  process.exit(1);
});
