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
      minRows: Math.max(1, loop.minRows ?? 1),
      // Policy rows remain meaningful through their managed category/weight
      // cells even when no course-specific description is available yet.
      preserveEmptyRows: loop.valueSource === "grading",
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
    if (rows.length < (loop.minRows ?? 1)) {
      defects.push({ key: loop.name, rowIndex: -1 });
    }
    if (loop.preserveEmptyRows) continue;
    rows.forEach((row, rowIndex) => {
      const fieldNames = Object.keys(row ?? {}).filter(key => !key.startsWith("_"));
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
    if (loop.preserveEmptyRows) continue;
    const rows = result?.[loop.name];
    if (!Array.isArray(rows)) continue;
    result[loop.name] = rows.filter(
      (row) => !Object.entries(row ?? {}).filter(([key]) => !key.startsWith("_")).every(([, v]) => isEmptyStr(v)),
    );
  }
}

// Fresh rich-text rubric output has a structural contract, independent of
// labels and prose wording. Targeted edits retain their separate scope rules.
function findRubricStructureErrors(contents, structure) {
  const errors = [];
  const headingTags = new Set(["h1", "h2", "h3", "h4", "h5", "h6"]);
  const wrappers = new Set(["div", "section", "article"]);
  function isBlank(node) {
    if (node.nodeName === "#comment") return true;
    if (node.nodeName === "#text") return !node.value.trim();
    if (node.tagName === "br") return true;
    return ["p", "span", "b", "strong"].includes(node.tagName) && (node.childNodes ?? []).every(isBlank);
  }
  function blocks(nodes) {
    return nodes.flatMap(node => isBlank(node) ? [] : wrappers.has(node.tagName) ? blocks(node.childNodes ?? []) : [node]);
  }
  function titleText(node, bold = false) {
    if (node.nodeName === "#comment" || isBlank(node)) return true;
    if (node.nodeName === "#text") return bold;
    if (!["p", "span", "b", "strong", "em", "i", "u"].includes(node.tagName)) return false;
    const style = node.attrs?.find(attribute => attribute.name === "style")?.value ?? "";
    const hasBoldStyle = style.split(";").some(declaration => {
      const [property, value] = declaration.split(":").map(part => part.trim().toLowerCase());
      return property === "font-weight" && (value === "bold" || Number(value) >= 600);
    });
    return (node.childNodes ?? []).every(child => titleText(child, bold || hasBoldStyle || ["b", "strong"].includes(node.tagName)));
  }
  function isTitle(node) {
    return (node.childNodes ?? []).some(child => !isBlank(child)) &&
      (headingTags.has(node.tagName) || ["p", "b", "strong"].includes(node.tagName) && titleText(node));
  }
  for (const entry of structure?.variables ?? []) {
    if (entry.semantic?.confirmed !== true || entry.semantic.role !== "rubric" || typeof contents?.[entry.name] !== "string") continue;
    const nodes = blocks(parseFragment(contents[entry.name]).childNodes);
    const expectedTables = entry.source?.regionTables?.length;
    const tables = nodes.filter(node => node.tagName === "table");
    let problem;
    for (let index = 0; index < nodes.length; index += 2) {
      const rubric = Math.floor(index / 2) + 1;
      if (!isTitle(nodes[index])) {
        problem = nodes[index].tagName === "table"
          ? `Table ${rubric} has no preceding title. Use a heading or a standalone bold paragraph.`
          : `Outside content appears before rubric ${rubric}. Keep only rubric titles and tables; move descriptions, formulas and passing notes to their mapped fields.`;
        break;
      }
      if (nodes[index + 1]?.tagName !== "table") {
        problem = `Rubric ${rubric} has a title without its following table. Remove outside text between the title and table.`;
        break;
      }
    }
    if (!problem && (!tables.length || expectedTables && tables.length !== expectedTables)) {
      problem = `Found ${tables.length} rubric tables; ${expectedTables ? `the template expects ${expectedTables}` : "at least one is required"}. Return the missing titled rubric tables without unrelated outside text.`;
    }
    if (problem) errors.push(`Rubric region "${entry.name}": ${problem}`);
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
