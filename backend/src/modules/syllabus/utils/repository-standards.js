const parse5 = require("parse5");
const { mapImportedTextToContents, stripDocLoopRows } = require("../import/mapper");
const { collectImportedSelectionEvidence, resolveImportedSelections } = require("../import/selections");
const { mapDocumentSdgs } = require("../../sdg");
const { COURSE_SDG_SELECTION } = require("@syllabus-system/shared");
const { isDeepStrictEqual } = require("node:util");
const { setTimeout: delay } = require("node:timers/promises");
const { AppError } = require("../../../shared/utils/AppError");

const escape = value => String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

// Repository loop cells can contain several independent records in one cell
// (for example eight CO paragraphs). The import mapper can split them only
// when the source exposes paragraph-level block IDs, so mirror the DOCX
// extractor's cell-paragraph contract here.
function splitCellHtml(html, cellId) {
  const value = String(html ?? "");
  if (!value.trim()) return { cellHtml: "", blocks: [] };
  const fragment = parse5.parseFragment(value);
  const nodes = fragment.childNodes.filter(node => node.nodeName !== "#text" || String(node.value ?? "").trim());
  const blocks = nodes.map((node, index) => ({
    id: `${cellId}:p${index}`,
    html: node.nodeName === "#text" ? escape(node.value) : parse5.serializeOuter(node),
    kind: "cell",
    containerId: cellId,
    isSectionHeading: false,
  }));
  return {
    cellHtml: blocks.map(block => `<div data-import-block-id="${escape(block.id)}">${block.html}</div>`).join(""),
    blocks,
  };
}

function buildRepositoryImportSource(source, sourceStructure) {
  const sourceBlocks = [];
  const sections = [];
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
    const cellBlocks = [];
    const tableRows = rows.map((row, rowIndex) => `<tr>${fields.map((field, columnIndex) => {
      const value = typeof row?.[field.name] === "string" ? row[field.name] : "";
      const id = `${tableId}_${rowIndex}_${columnIndex}`;
      const { cellHtml, blocks } = splitCellHtml(value, id);
      cellBlocks.push({ id, html: value, kind: "cell", isSectionHeading: false }, ...blocks);
      return `<td data-import-cell-id="${escape(id)}">${cellHtml}</td>`;
    }).join("")}</tr>`).join("\n");
    const html = `<table><tr>${fields.map(field => `<th>${escape(field.label || field.name)}</th>`).join("")}</tr>${tableRows}</table>`;
    sourceBlocks.push({ id: tableId, html, kind: "table", isSectionHeading: false }, ...cellBlocks);
    sections.push(`${JSON.stringify({ name: loop.name, label: loop.label, binding: loop.binding, semantic: loop.semantic, source: loop.source, fields })}\n<div data-import-block-id="${escape(tableId)}">${html}</div>`);
  }
  return { sourceBlocks, sections };
}

// Repository values are already rich source blocks. Feed those blocks through
// the import mapper so renamed fields and repeated bindings use the same path.
async function prepareRepositoryStandards(source, structure, context) {
  const sourceStructure = source.template?.structure ?? {};
  const { sourceBlocks, sections } = buildRepositoryImportSource(source, sourceStructure);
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

module.exports = { prepareRepositoryStandards, buildRepositoryImportSource, splitCellHtml };
