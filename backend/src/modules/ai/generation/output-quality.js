const { isAiEnabledLoop } = require("../../templates");
const { parseFragment } = require("parse5");
const { isAiEditableTemplateField } = require("@syllabus-system/shared");
const { weekFieldOf } = require("./schedule-fit");
const { rowDeclaresCare, weekSpanFrom } = require("./delta-validator");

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
      weekField: weekFieldOf(loop)?.name ?? null,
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
  if (v === null || v === undefined) return true;
  if (typeof v === "string") return v.trim() === "";
  // Numbers, booleans and other scalar values are content. Treating every
  // non-string as empty made numeric-only rows look like empty shells and
  // triggered a full quality retry (or dropped them in stripAllEmptyRows).
  return false;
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

// A scheduled row must name its week in the mapped week field, not in an
// unrelated topic or activity cell. Existing CARE-only rows remain exempt.
function findUndeclaredWeekRows(parsedResult, loops) {
  const defects = [];
  for (const loop of loops ?? []) {
    if (!loop.weekField || loop.preserveEmptyRows) continue;
    const rows = parsedResult?.[loop.name];
    if (!Array.isArray(rows)) continue;
    rows.forEach((row, rowIndex) => {
      if (!row || typeof row !== "object") return;
      const declaresWeek = typeof row[loop.weekField] === "string" && weekSpanFrom(row[loop.weekField]);
      if (declaresWeek || rowDeclaresCare(row)) return;
      defects.push({ key: loop.name, rowIndex, kind: "week" });
    });
  }
  return defects;
}

// A whole generated schedule must run contiguously from Week 1: each row starts
// the week after the previous one. Mirrors the strict buildScheduledBlocks rule
// (a CARE row without an explicit week advances by one) so a bad range reaches
// the existing quality retry instead of failing only at the final schedule build.
// Scoped/partial edits do NOT call this: they legitimately begin mid-term.
function findScheduleContiguityDefects(parsedResult, loops) {
  const defects = [];
  for (const loop of loops ?? []) {
    if (!loop.weekField || loop.preserveEmptyRows) continue;
    const rows = parsedResult?.[loop.name];
    if (!Array.isArray(rows) || rows.length === 0) continue;
    let previousEnd = 0;
    rows.forEach((row, rowIndex) => {
      if (!row || typeof row !== "object") return;
      const care = rowDeclaresCare(row);
      const span = weekSpanFrom(row[loop.weekField]) ?? (care ? { start: previousEnd + 1, end: previousEnd + 1 } : null);
      const valid = span && span.start >= 1 && span.end >= span.start && span.end <= 52;
      if (!valid || span.start !== previousEnd + 1) {
        defects.push({ key: loop.name, rowIndex, kind: "week_order" });
        previousEnd = null;
        return;
      }
      previousEnd = span.end;
    });
  }
  return defects;
}

// Every row-level defect a generated section can carry, for one retry decision.
function findRowDefects(parsedResult, loops) {
  return [...findPartialRowDefects(parsedResult, loops), ...findUndeclaredWeekRows(parsedResult, loops)];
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

// Defects addressed to the model: "section" rows [indexes], or the whole loop.
function groupRowDetail(defects) {
  const byKey = {};
  for (const d of defects) {
    if (d.rowIndex >= 0) (byKey[d.key] ??= []).push(d.rowIndex);
    else byKey[d.key] ??= [];
  }
  return Object.entries(byKey)
    .map(([key, idxs]) => (idxs.length ? `"${key}" rows [${idxs.join(", ")}]` : `"${key}" (entire rows)`))
    .join("; ");
}

// Content quality remains prompt-driven; structural defects receive explicit feedback.
function buildQualityFeedback({ partialDefects = [] } = {}) {
  const parts = [];
  const empty = partialDefects.filter((d) => d.kind !== "week" && d.kind !== "week_order");
  if (empty.length > 0) {
    parts.push(
      `QUALITY DEFECTS: the following loop rows have MOSTLY EMPTY cells: ${groupRowDetail(empty)}. Regenerate these sections populating EVERY field of EVERY listed row with complete, specific academic content (no placeholders like "None", "TBA", or "N/A").`,
    );
  }
  const undeclared = partialDefects.filter((d) => d.kind === "week");
  if (undeclared.length > 0) {
    parts.push(
      `WEEK DEFECTS: the following week-based loop rows name no week at all in the mapped Week column: ${groupRowDetail(undeclared)}. Every row must state the week or week range it covers in its Week column (e.g. "Week 3" or "Weeks 3-4") unless it is a CARE Week row, which names the week and says so.`,
    );
  }
  const unordered = partialDefects.filter((d) => d.kind === "week_order");
  if (unordered.length > 0) {
    parts.push(
      `SCHEDULE ORDER DEFECTS: the following week-based loop rows do not continue the term contiguously from Week 1 (a gap, overlap or reversal): ${groupRowDetail(unordered)}. Renumber so each row starts the week after the previous row ends and the schedule runs from Week 1 without gaps or overlaps. Do not move topics or invent extra weeks.`,
    );
  }
  return parts.length ? "\n\nCRITICAL REVISION REQUIRED:\n- " + parts.join("\n- ") : "";
}

module.exports = {
  findRubricStructureErrors,
  activeLoopsFor,
  isEmptyStr,
  findPartialRowDefects,
  findUndeclaredWeekRows,
  findScheduleContiguityDefects,
  findRowDefects,
  stripAllEmptyRows,
  buildQualityFeedback,
};
