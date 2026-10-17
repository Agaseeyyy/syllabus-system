const { mapImportedTextToContents, stripDocLoopRows } = require("../import/mapper");
const { collectImportedSelectionEvidence, resolveImportedSelections } = require("../import/selections");
const { mapDocumentSdgs } = require("../../sdg");
const { COURSE_SDG_SELECTION } = require("@syllabus-system/shared");
const { isDeepStrictEqual } = require("node:util");
const { setTimeout: delay } = require("node:timers/promises");
const { AppError } = require("../../../shared/utils/AppError");

// Repository values are already rich source blocks. Feed those blocks through
// the import mapper so renamed fields and repeated bindings use the same path.
async function prepareRepositoryStandards(source, structure, context) {
  const sourceBlocks = [];
  const sections = [];
  const escape = value => String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
  const sourceStructure = source.template?.structure ?? {};
  for (const field of sourceStructure.variables ?? []) {
    const value = source.contents?.[field.name];
    if (typeof value !== "string" || !value.trim()) continue;
    const id = `repository_${sourceBlocks.length}`;
    sourceBlocks.push({ id, html: value, kind: field.source?.cellIndex != null ? "cell" : "paragraph", isSectionHeading: false });
    sections.push(`${JSON.stringify({ name: field.name, label: field.label, binding: field.binding, semantic: field.semantic, source: field.source })}\n<div data-import-block-id="${id}">${value}</div>`);
  }
  for (const loop of sourceStructure.loops ?? []) {
    const rows = source.contents?.[loop.name];
    if (!Array.isArray(rows) || !rows.length) continue;
    const tableId = `repository_table_${sections.length}`;
    const fields = (loop.fields ?? []).filter(field => !field.name.startsWith("_"));
    const tableRows = rows.map((row, rowIndex) => `<tr>${fields.map((field, columnIndex) => {
      const value = typeof row?.[field.name] === "string" ? row[field.name] : "";
      const id = `${tableId}_${rowIndex}_${columnIndex}`;
      sourceBlocks.push({ id, html: value, kind: "cell", isSectionHeading: false });
      return `<td data-import-cell-id="${id}">${value}</td>`;
    }).join("")}</tr>`).join("\n");
    const html = `<table><tr>${fields.map(field => `<th>${escape(field.label || field.name)}</th>`).join("")}</tr>${tableRows}</table>`;
    sourceBlocks.push({ id: tableId, html, kind: "table", isSectionHeading: false });
    sections.push(`${JSON.stringify({ name: loop.name, label: loop.label, binding: loop.binding, semantic: loop.semantic, source: loop.source, fields })}\n<div data-import-block-id="${tableId}">${html}</div>`);
  }
  // Exact structure equality is deliberately conservative: a shared template id
  // alone does not prove that fields, bindings or layouts still match.
  const compatible = isDeepStrictEqual(sourceStructure, structure) &&
    (structure.variables ?? []).every(field => source.contents?.[field.name] === undefined || typeof source.contents[field.name] === "string") &&
    (structure.loops ?? []).every(loop => source.contents?.[loop.name] === undefined ||
      Array.isArray(source.contents[loop.name]) && source.contents[loop.name].every(row => row && typeof row === "object" && !Array.isArray(row) &&
        (loop.fields ?? []).every(field => row[field.name] === undefined || typeof row[field.name] === "string")));
  let mapped;
  if (compatible) {
    const names = [...(structure.variables ?? []), ...(structure.loops ?? [])].map(field => field.name);
    mapped = { contents: structuredClone(Object.fromEntries(names.filter(name => source.contents?.[name] !== undefined).map(name => [name, source.contents[name]]))), unmapped: [] };
  } else {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        mapped = await mapImportedTextToContents({ rawText: sections.join("\n"), sourceBlocks, structure, maxRetries: 0, stream: true });
        break;
      } catch (error) {
        let cause = error.cause;
        let retryable = false;
        while (cause && !retryable) {
          retryable = cause.name === "TimeoutError" || cause.name === "AbortError" ||
            String(cause.message).toLowerCase().includes("timeout") ||
            ["ECONNRESET", "ETIMEDOUT", "ECONNREFUSED", "EPIPE", "UND_ERR_SOCKET"].includes(cause.code) ||
            [408, 429, 500, 502, 503, 504].includes(cause.statusCode);
          cause = cause.cause;
        }
        if (retryable && attempt === 0) { await delay(1000); continue; }
        if (!retryable) throw error;
        const unavailable = new AppError("The AI service did not complete repository template mapping after two attempts. No revision draft was created. Please try again shortly.", 503);
        unavailable.expose = true;
        unavailable.cause = error;
        throw unavailable;
      }
    }
  }
  const evidence = await collectImportedSelectionEvidence(mapped.contents, structure);
  const selections = await resolveImportedSelections({ evidence, context });
  const sdgs = await mapDocumentSdgs(stripDocLoopRows(mapped.contents), structure);
  return {
    contents: { ...sdgs.contents, _importMeta: {
      filename: `Repository: ${source.id}`, importedAt: new Date().toISOString(),
      sourceRepositoryId: source.id, unmapped: mapped.unmapped,
      warnings: [...(selections.warnings ?? []), ...sdgs.issues], selectionEvidence: evidence,
    } },
    selectedProgramOutcomeIds: selections.selectedProgramOutcomeIds,
    importedRowIdentities: selections.importedRowIdentities,
    choiceSelections: { ...selections.choiceSelections,
      ...(sdgs.courseIds.length ? { [COURSE_SDG_SELECTION]: sdgs.courseIds } : {}) },
  };
}

module.exports = { prepareRepositoryStandards };
