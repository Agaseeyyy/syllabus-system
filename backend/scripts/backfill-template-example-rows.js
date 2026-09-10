// Backfill: hydrate loop exampleRows into a template's stored structure from
// its own DOCX. One-shot maintenance script.
//
// Usage:
//   node scripts/backfill-template-example-rows.js <templateId> [--apply]
//
// Without --apply it prints the rows it would write. With --apply it updates
// template.structure in the database.

const { prisma } = require("../src/shared/lib/db");
const { extractSemanticStructure } = require("../src/modules/templates/docx/semantic-extractor");
const { cleanupLockedText } = require("../src/modules/templates/analysis/enrich-classification");

const EXAMPLE_ROWS_MAX = 12;

function hydrateExamples(loop, semanticStructure) {
  const table = (semanticStructure.sections ?? []).find(
    (s) => s.blockId === loop.source?.tableBlockId,
  );
  if (!Array.isArray(table?.fullRows)) return null;

  const startIndex = Number.isInteger(loop.source.templateRowIndex)
    ? loop.source.templateRowIndex
    : 0;
  const span =
    Number.isInteger(loop.source.rowSpan) && loop.source.rowSpan > 0
      ? Math.min(loop.source.rowSpan, table.fullRows.length - startIndex)
      : table.fullRows.length - startIndex;

  return table.fullRows
    .slice(startIndex, startIndex + span)
    .map((row) => {
      const item = {};
      for (const field of loop.fields ?? []) {
        if (field?.name && Number.isInteger(field.cellIndex)) {
          const val = cleanupLockedText(row[field.cellIndex]);
          if (val) item[field.name] = val;
        }
      }
      return item;
    })
    .filter((row) => Object.keys(row).length > 0)
    .slice(0, EXAMPLE_ROWS_MAX);
}

async function main() {
  const templateId = process.argv[2];
  const apply = process.argv.includes("--apply");
  if (!templateId) {
    console.error("Usage: node scripts/backfill-template-example-rows.js <templateId> [--apply]");
    process.exit(1);
  }

  const template = await prisma.template.findUnique({ where: { id: templateId } });
  if (!template) {
    console.error(`Template not found: ${templateId}`);
    process.exit(1);
  }
  const structure = template.structure;
  if (!structure || typeof structure !== "object") {
    console.error("Template has no parsed structure.");
    process.exit(1);
  }

  const semanticStructure = await extractSemanticStructure(template.path);
  let touched = 0;
  const next = { ...structure, loops: [...(structure.loops ?? [])] };
  next.loops = next.loops.map((loop) => {
    if (Array.isArray(loop.exampleRows) && loop.exampleRows.length > 0) return loop;
    const rows = hydrateExamples(loop, semanticStructure);
    if (!rows || rows.length === 0) {
      console.warn(`[skip] ${loop.name}: no rows resolvable from ${loop.source?.tableBlockId}`);
      return loop;
    }
    touched += 1;
    console.log(`[hydrated] ${loop.name}: ${rows.length} rows`);
    for (const row of rows.slice(0, 2)) {
      console.log("   " + JSON.stringify(row).slice(0, 220));
    }
    return { ...loop, exampleRows: rows };
  });

  if (!apply) {
    console.log(`\nDry run: ${touched} loop(s) would gain exampleRows. Re-run with --apply to write.`);
  } else {
    await prisma.template.update({
      where: { id: templateId },
      data: { structure: next, version: { increment: 1 } },
    });
    console.log(`\nApplied: ${touched} loop(s) updated on template ${templateId} (version incremented).`);
  }
  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(err?.message ?? err);
  process.exit(1);
});
