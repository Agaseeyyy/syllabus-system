const { isAiEnabledLoop } = require("../../templates");
const { parseFragment } = require("parse5");
const { isAiEditableTemplateField } = require("@syllabus-system/shared");

function includeKeyFn(schemaOptions) {
  const { mode, targetSection, includeKeys } = schemaOptions ?? {};
  return (key) => {
    if (mode === "section") return key === targetSection;
    if (mode === "segment") return Array.isArray(includeKeys) ? includeKeys.includes(key) : false;
    return true;
  };
}

function activeLoopsFor(structure, schemaOptions) {
  if (!structure || typeof structure !== "object") return [];
  const include = includeKeyFn(schemaOptions);
  return (structure.loops ?? [])
    .filter((loop) => isAiEnabledLoop(loop) && include(loop.name))
    .map((loop) => ({
      name: loop.name,
      fields: [
        ...new Set(
          (loop.fields ?? [])
            .filter((field) => field && isAiEditableTemplateField(field, loop))
            .map((f) => f.name),
        ),
      ],
    }))
    .filter((l) => l.fields.length > 0);
}

function isEmptyStr(v) {
  return typeof v !== "string" || v.trim() === "";
}

// Empty shells past Zod break downstream rendering and row-count pinning.
function findPartialRowDefects(parsedResult, loops) {
  const defects = [];
  for (const loop of loops ?? []) {
    const rows = parsedResult?.[loop.name];
    if (!Array.isArray(rows)) continue;
    rows.forEach((row, rowIndex) => {
      const fieldNames = Object.keys(row ?? {});
      const scope = fieldNames.length ? fieldNames : loop.fields;
      const empty = scope.filter((f) => isEmptyStr(row?.[f])).length;
      if (scope.length > 0 && empty > scope.length / 2) {
        defects.push({ key: loop.name, rowIndex });
      }
    });
  }
  return defects;
}

function stripAllEmptyRows(result, loops) {
  for (const loop of loops ?? []) {
    const rows = result?.[loop.name];
    if (!Array.isArray(rows)) continue;
    result[loop.name] = rows.filter(
      (row) => !Object.values(row ?? {}).every((v) => isEmptyStr(v)),
    );
  }
}

// Fresh rich-text rubric output has a structural contract, independent of
// labels and prose wording. Targeted edits retain their separate scope rules.
function findRubricStructureErrors(contents, structure) {
  const errors = [];
  const headingTags = new Set(["h1", "h2", "h3", "h4", "h5", "h6"]);
  for (const entry of structure?.variables ?? []) {
    if (entry.semantic?.confirmed !== true || entry.semantic.role !== "rubric" || typeof contents?.[entry.name] !== "string") continue;
    const nodes = parseFragment(contents[entry.name]).childNodes.filter(node =>
      node.nodeName !== "#comment" && !(node.nodeName === "#text" && !node.value.trim()));
    const expectedTables = entry.source?.regionTables?.length;
    const tables = nodes.filter(node => node.tagName === "table");
    if (!tables.length || expectedTables && tables.length !== expectedTables || nodes.some((node, index) =>
      index % 2 === 0 ? !headingTags.has(node.tagName) : node.tagName !== "table") || nodes.length !== tables.length * 2) {
      errors.push(`Rubric region "${entry.name}" must contain ${expectedTables || "one or more"} title-heading/table pairs only. Return a heading followed by its table for every rubric; omit descriptions, formulas, passing notes and all other outside text.`);
    }
  }
  return errors;
}

// Content quality remains prompt-driven; structural defects receive explicit feedback.
function buildQualityFeedback({ partialDefects = [] } = {}) {
  const parts = [];
  if (partialDefects.length > 0) {
    const byKey = {};
    for (const d of partialDefects) {
      if (d.rowIndex >= 0) (byKey[d.key] ??= []).push(d.rowIndex);
      else byKey[d.key] ??= [];
    }
    const detail = Object.entries(byKey)
      .map(([key, idxs]) => (idxs.length ? `"${key}" rows [${idxs.join(", ")}]` : `"${key}" (entire rows)`))
      .join("; ");
    parts.push(
      `QUALITY DEFECTS: the following loop rows have MOSTLY EMPTY cells: ${detail}. Regenerate these sections populating EVERY field of EVERY listed row with complete, specific academic content (no placeholders like "None", "TBA", or "N/A").`,
    );
  }
  return parts.length ? "\n\nCRITICAL REVISION REQUIRED:\n- " + parts.join("\n- ") : "";
}

module.exports = {
  findRubricStructureErrors,
  activeLoopsFor,
  findPartialRowDefects,
  stripAllEmptyRows,
  buildQualityFeedback,
};
