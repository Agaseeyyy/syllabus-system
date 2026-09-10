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
const { cleanupLockedText } = require("../src/modules/templates/analysis/enrich-classification");

const EXAMPLE_ROWS_MAX = 12;
const VARIABLE_EXAMPLE_MAX_CHARS = 4000;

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

function serializeTableRowsAsText(table) {
  const lines = [];
  for (const row of table.fullRows ?? []) {
    const cells = row.map((cell) => String(cell ?? "").trim().replace(/\n+/g, " / ")).filter(Boolean);
    if (cells.length > 0) lines.push(cells.join(" | "));
  }
  return lines.join("\n");
}

function hydrateVariableContent(variable, semanticStructure) {
  const sections = semanticStructure.sections ?? [];
  const sectionById = new Map(sections.map((s) => [s.blockId, s]));
  const source = variable.source ?? {};
  let content = "";

  const regionTables = Array.isArray(source.regionTables) ? source.regionTables : [];
  if (regionTables.length > 0) {
    const parts = [];
    for (const tableId of regionTables) {
      const table = sectionById.get(tableId);
      if (table?.type !== "table") continue;
      const heading = String(sections.find((s) => s.id === (table.fullRows?.[0]?.[0] ?? ""))?.fullText ?? "").trim();
      if (heading) parts.push(heading);
      parts.push(serializeTableRowsAsText(table));
    }
    content = parts.filter(Boolean).join("\n\n");
  } else if (typeof source.blockId === "string" && source.blockId.startsWith("p_")) {
    const startBlock = sectionById.get(source.blockId);
    const endBlock = source.endBlockId ? sectionById.get(source.endBlockId) : startBlock;
    if (startBlock?.type !== "paragraph") return null;
    const startIndex = sections.indexOf(startBlock);
    const endIndex = endBlock ? sections.indexOf(endBlock) : startIndex;
    if (startIndex === -1 || endIndex === -1 || endIndex < startIndex) return null;
    const texts = [];
    for (let i = startIndex; i <= Math.min(endIndex, startIndex + 40); i++) {
      const s = sections[i];
      if (s?.type === "paragraph" && s.fullText?.trim()) texts.push(s.fullText.trim());
      if (s?.type === "table") texts.push(serializeTableRowsAsText(s));
    }
    content = texts.join("\n");
  } else {
    return null;
  }

  content = cleanupLockedText(content);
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
