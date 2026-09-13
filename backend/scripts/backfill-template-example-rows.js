// Backfill: hydrate loop exampleRows + variable exampleContent into a
// template's stored structure from its own DOCX. One-shot maintenance script.
//
// Usage:
//   node scripts/backfill-template-example-rows.js <templateId> [--apply]
//
// Without --apply it prints the rows it would write. With --apply it updates
// template.structure in the database.

const { prisma } = require("../src/shared/lib/db");
const { extractSemanticStructure } = require("../src/modules/templates/docx/semantic-extractor");
const { cleanupLockedText, EXAMPLE_ROWS_MAX } = require("../src/modules/templates/analysis/enrich/normalize");
const {
  serializeTableRowsAsText,
  VARIABLE_EXAMPLE_MAX_CHARS,
  collectVariableSourceText,
  mapLoopExampleRows,
} = require("../src/modules/templates/analysis/enrich/sections");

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

  return mapLoopExampleRows(table, startIndex, span, loop.fields).slice(0, EXAMPLE_ROWS_MAX);
}

function hydrateVariableContent(variable, semanticStructure) {
  const sections = semanticStructure.sections ?? [];
  const content = collectVariableSourceText(variable.source ?? {}, sections);
  if (content.length < 40) return null;
  return content.length > VARIABLE_EXAMPLE_MAX_CHARS
    ? content.slice(0, VARIABLE_EXAMPLE_MAX_CHARS) + "…(truncated)"
    : content;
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
  let touchedLoops = 0;
  let touchedVars = 0;
  const next = { ...structure, loops: [...(structure.loops ?? [])], variables: [...(structure.variables ?? [])] };
  next.loops = next.loops.map((loop) => {
    if (Array.isArray(loop.exampleRows) && loop.exampleRows.length > 0) return loop;
    const rows = hydrateExamples(loop, semanticStructure);
    if (!rows || rows.length === 0) {
      console.warn(`[skip] ${loop.name}: no rows resolvable from ${loop.source?.tableBlockId}`);
      return loop;
    }
    touchedLoops += 1;
    console.log(`[hydrated] loop ${loop.name}: ${rows.length} rows`);
    return { ...loop, exampleRows: rows };
  });
  next.variables = next.variables.map((variable) => {
    if (variable?.locked || variable?.defaultOnly) return variable;
    if (typeof variable.exampleContent === "string" && variable.exampleContent.length > 0) return variable;
    const content = hydrateVariableContent(variable, semanticStructure);
    if (!content) return variable;
    touchedVars += 1;
    console.log(`[hydrated] variable ${variable.name}: ${content.length} chars`);
    console.log("   " + JSON.stringify(content.slice(0, 160)));
    return { ...variable, exampleContent: content };
  });

  if (!apply) {
    console.log(`\nDry run: ${touchedLoops} loop(s) + ${touchedVars} variable(s) would gain example content. Re-run with --apply to write.`);
  } else {
    await prisma.template.update({
      where: { id: templateId },
      data: { structure: next, version: { increment: 1 } },
    });
    console.log(`\nApplied: ${touchedLoops} loop(s) + ${touchedVars} variable(s) updated on template ${templateId} (version incremented).`);
  }
  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(err?.message ?? err);
  process.exit(1);
});
