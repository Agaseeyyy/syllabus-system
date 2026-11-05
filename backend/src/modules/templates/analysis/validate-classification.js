"use strict";

// Validates the raw LLM classification against the extracted document
// structure. Every issue here is a deterministic fact — a pointer that does
// not resolve, a name emitted twice, a binding outside the enum — never a
// guess about what the model "probably meant". The re-ask pass turns each
// issue into one follow-up question; this module only reports.

const { TEMPLATE_BINDINGS } = require("./bindings");
const { normalizeName } = require("./derive/normalize");
const { startsWithOutcomeLabel, isStackedOutcomeText } = require("../utils/parse-program-outcomes");
const { TEMPLATE_COLUMN_ROLES, getTemplateColumnDefaults } = require("@syllabus-system/shared");
const { invalidLearningPlanColumnRoles } = require("../structure/semantic-mappings");

// "unbound" is an internal marker no consumer may receive from the model;
// "user_input" is the explicit authored-by-faculty answer we require instead
// of leaving the binding empty.
const LLM_ALLOWED_BINDINGS = new Set(
  [...TEMPLATE_BINDINGS].filter((b) => b !== "unbound"),
);

// The merged-matrix rowSpan/protectedColIndices geometry is derived from the
// extraction, so the model is not asked to restate it and it is not validated.

function resolveBinding(binding) {
  const key = typeof binding === "string" ? binding.trim().toLowerCase() : "";
  if (!key) return undefined;
  if (key.includes(".")) return key;
  return LLM_ALLOWED_BINDINGS.has(key) ? key : null;
}

function issue(issues, slot, blockId, kind, detail) {
  issues.push({ slot, blockId: blockId ?? null, kind, detail });
}

function sectionIndex(semanticStructure) {
  const byId = new Map();
  for (const s of semanticStructure?.sections ?? []) {
    if (s?.blockId) byId.set(s.blockId, s);
  }
  return byId;
}

function tableDims(section) {
  const rows = Number.isInteger(section?.rows)
    ? section.rows
    : (section?.fullRows ?? []).length;
  const cols = Number.isInteger(section?.cols)
    ? section.cols
    : ((section?.fullRows ?? [])[0] ?? []).length;
  return { rows, cols };
}

function headerTextForField(loop, field, table) {
  const cellIndex = field?.cellIndex;
  const firstHeaderRow = (Number.isInteger(loop?.source?.templateRowIndex) ? loop.source.templateRowIndex : 0) - 1;
  if (!Number.isInteger(cellIndex) || firstHeaderRow < 0 || !Array.isArray(table?.fullRows)) return "";
  return table.fullRows.slice(Math.max(0, firstHeaderRow - 2), firstHeaderRow + 1)
    .map(row => String(row?.[cellIndex] ?? "").replace(/<[^>]*>/g, " ").trim())
    .filter(Boolean).join(" / ");
}

function validateOutcomeColumnMapping(field, slot, table, loop, issues) {
  const semanticRole = field?.semanticRole ?? field?.semantic?.role;
  if (semanticRole !== undefined && !TEMPLATE_COLUMN_ROLES.includes(semanticRole)) {
    issue(issues, slot, loop?.source?.tableBlockId ?? null, "invalid_semantic_role",
      `column '${headerTextForField(loop, field, table)}' has unsupported semanticRole '${semanticRole}'`);
    return;
  }
  const loopRole = loop?.semanticRole ?? loop?.semantic?.role;
  const isMatrix = loopRole === "curriculum_matrix" || loop?.binding === "constructive_alignment";
  const defaults = getTemplateColumnDefaults(semanticRole);
  const bindingRole = {
    program_outcomes: "program_outcome",
    program_indicators: "program_indicator",
    course_outcomes: "course_outcome",
  }[field?.binding];
  const isOutcomeBinding = Boolean(bindingRole);
  const header = headerTextForField(loop, field, table);
  if (isMatrix && isOutcomeBinding && !semanticRole) {
    issue(issues, slot, loop?.source?.tableBlockId ?? null, "outcome_column_mapping",
      `matrix column '${header}' must include its semanticRole; classify from the document's full table meaning`);
    return;
  }
  if (isMatrix && isOutcomeBinding && semanticRole !== bindingRole) {
    issue(issues, slot, loop?.source?.tableBlockId ?? null, "outcome_column_mapping",
      `matrix column '${header}' has semanticRole '${semanticRole}' but binding '${field.binding}' requires '${bindingRole}'`);
    return;
  }
  if (!defaults) return;
  const mismatches = [];
  if (field?.binding !== defaults.binding) mismatches.push(`binding must be '${defaults.binding}'`);
  if (field?.valueSource !== defaults.valueSource) mismatches.push(`valueSource must be '${defaults.valueSource}'`);
  if (defaults.locked && field?.locked !== true) mismatches.push("template-owned values must be locked");
  if (semanticRole === "course_outcome" && field?.locked === true) mismatches.push("course outcomes must remain editable");
  if (mismatches.length) {
    issue(issues, slot, loop?.source?.tableBlockId ?? null, "outcome_column_mapping",
      `matrix column '${header}' with semanticRole '${semanticRole}' has invalid ownership: ${mismatches.join("; ")}`);
  }
}

function validateDuplicateMatrixColumnRoles(loops, byId, issues) {
  const roleFieldCounts = new Map();
  for (const loop of loops ?? []) {
    const role = loop?.semanticRole ?? loop?.semantic?.role;
    if (role !== "curriculum_matrix" && loop?.binding !== "constructive_alignment") continue;
    const tableId = loop?.source?.tableBlockId;
    if (!tableId) continue;
    const table = byId.get(tableId);
    for (const field of loop.fields ?? []) {
      const role = field?.semanticRole ?? field?.semantic?.role;
      if (!["core_value", "institutional_learning_outcome", "program_educational_objective", "program_outcome", "program_indicator", "course_outcome"].includes(role)) continue;
      const key = `${tableId}:${role}`;
      const entries = roleFieldCounts.get(key) ?? [];
      entries.push({ loop, field, table });
      roleFieldCounts.set(key, entries);
    }
  }
  for (const [key, entries] of roleFieldCounts) {
    if (entries.length < 2) continue;
    for (const { loop, field, table } of entries) {
      const name = normalizeName(loop.name) || "?";
      const fieldName = normalizeName(field?.name) || "?";
      issue(issues, `field:${name}.${fieldName}`, loop.source?.tableBlockId, "outcome_column_mapping",
        `multiple columns in this curriculum matrix use semanticRole '${key.slice(key.indexOf(":") + 1)}'; this column header is '${headerTextForField(loop, field, table)}'`);
    }
  }
}

function validateVariables(variables, byId, issues) {
  for (const v of variables) {
    const name = typeof v?.name === "string" ? normalizeName(v.name) : "";
    if (!name) {
      issue(issues, "variable:?", null, "bad_shape", "variable without a usable name");
      continue;
    }
    const slot = `variable:${name}`;
    if (v.referencePurpose !== undefined && (!["bibliography", "additional"].includes(v.referencePurpose) ||
      v.resourceContent === "tools" || v.semanticRole !== "references" && !["references", "mixed"].includes(v.resourceContent))) {
      issue(issues, slot, v.source?.blockId ?? null, "reference_purpose",
        "Use referencePurpose bibliography or additional only on a reference-bearing region. Leave it unset when its purpose is uncertain.");
    }
    if ((v.semanticRole === "references" || v.resourceContent !== undefined) &&
      !["tools", "references", "mixed"].includes(v.resourceContent)) {
      issue(issues, slot, v.source?.blockId ?? null, "resource_content",
        "Classify this field's exact source region with resourceContent tools, references, or mixed. Neighboring fields own their own content; example text alone does not imply a mixed section.");
    }
    const src = v.source ?? {};
    if (src.blockId && !byId.has(src.blockId)) {
      issue(issues, slot, src.blockId, "unresolved_block", "source blockId not in document map");
    }
    if (src.endBlockId && !byId.has(src.endBlockId)) {
      issue(issues, slot, src.endBlockId, "unresolved_block", "endBlockId not in document map");
    }
    const target = src.blockId ? byId.get(src.blockId) : null;
    if (target?.type === "table") {
      const { rows, cols } = tableDims(target);
      if (Number.isInteger(src.rowIndex) && (src.rowIndex < 0 || src.rowIndex >= rows)) {
        issue(issues, slot, src.blockId, "pointer_out_of_range", `rowIndex ${src.rowIndex} outside 0..${rows - 1}`);
      }
      if (Number.isInteger(src.cellIndex) && (src.cellIndex < 0 || src.cellIndex >= cols)) {
        issue(issues, slot, src.blockId, "pointer_out_of_range", `cellIndex ${src.cellIndex} outside 0..${cols - 1}`);
      }
      if (Number.isInteger(src.paragraphIndex) && !target.cellParagraphs?.[src.rowIndex]?.[src.cellIndex]?.some((paragraph) => paragraph.paragraphIndex === src.paragraphIndex)) {
        issue(issues, slot, src.blockId, "pointer_out_of_range", `paragraphIndex ${src.paragraphIndex} is not in the target cell`);
      }
    }
    const resolved = resolveBinding(v.binding);
    if (resolved === null) {
      issue(issues, slot, src.blockId ?? null, "unknown_binding", String(v.binding));
    } else if (resolved === undefined && !v.locked) {
      issue(issues, slot, src.blockId ?? null, "missing_binding",
        "non-locked variables must carry a canonical binding or user_input");
    }
  }
}

function validateLoops(loops, byId, issues) {
  for (const loop of loops) {
    const name = typeof loop?.name === "string" ? normalizeName(loop.name) : "";
    if (!name) {
      issue(issues, "loop:?", null, "bad_shape", "loop without a usable name");
      continue;
    }
    const slot = `loop:${name}`;
    const src = loop.source ?? {};
    const invalidRoles = invalidLearningPlanColumnRoles(loop);
    if (invalidRoles.length) {
      issue(issues, slot, src.tableBlockId ?? null, "learning_plan_column_mapping",
        `Map exactly one column for each required role: ${invalidRoles.join(", ")}. Return the complete fields array with exact cellIndex, name, label, binding and semanticRole for every column, classified from this table's meaning. Current fields: ${JSON.stringify(loop.fields ?? [])}`);
    }
    const table = src.tableBlockId ? byId.get(src.tableBlockId) : null;
    if (!table) {
      issue(issues, slot, src.tableBlockId ?? null, "unresolved_block",
        "loop source.tableBlockId missing or not in document map");
    } else if (table.type !== "table") {
      issue(issues, slot, src.tableBlockId, "bad_shape", "loop target is not a table");
    }
    if (table) {
      const { rows, cols } = tableDims(table);
      const tri = src.templateRowIndex;
      if (!Number.isInteger(tri) || tri < 0 || tri >= rows) {
        issue(issues, slot, src.tableBlockId, "pointer_out_of_range",
          `templateRowIndex ${JSON.stringify(tri)} outside 0..${rows - 1}`);
      } else if (Number.isInteger(src.rowSpan) && src.rowSpan > 0 && tri + src.rowSpan > rows) {
        issue(issues, slot, src.tableBlockId, "pointer_out_of_range",
          `templateRowIndex ${tri} + rowSpan ${src.rowSpan} exceeds ${rows} rows`);
      }
      const loopBinding = resolveBinding(loop.binding);
      if (loopBinding === null) {
        issue(issues, slot, src.tableBlockId, "unknown_binding", String(loop.binding));
      }
      for (const f of loop.fields ?? []) {
        const fname = typeof f?.name === "string" ? normalizeName(f.name) : "";
        const fslot = `field:${name}.${fname || "?"}`;
        if (!fname) {
          issue(issues, fslot, src.tableBlockId, "bad_shape", "loop field without a name");
          continue;
        }
        if (!Number.isInteger(f.cellIndex) || f.cellIndex < 0 || f.cellIndex >= cols) {
          issue(issues, fslot, src.tableBlockId, "pointer_out_of_range",
            `field cellIndex ${JSON.stringify(f.cellIndex)} outside 0..${cols - 1}`);
        }
        const fb = resolveBinding(f.binding);
        if (fb === null) {
          issue(issues, fslot, src.tableBlockId, "unknown_binding", String(f.binding));
        }
        validateOutcomeColumnMapping(f, fslot, table, loop, issues);
      }
    }
  }
}

// A PO-led column needs a field bound to program_outcomes at that cellIndex. Checked per table
// so a PO/PI + CO split (two loops, one bound) does not false-positive.
function validateOutcomeAnchors(loops, byId, issues) {
  const loopsByTable = new Map();
  for (const loop of loops) {
    const tableBlockId = loop?.source?.tableBlockId;
    if (!tableBlockId) continue;
    if (!loopsByTable.has(tableBlockId)) loopsByTable.set(tableBlockId, []);
    loopsByTable.get(tableBlockId).push(loop);
  }
  for (const [tableBlockId, tableLoops] of loopsByTable) {
    const table = byId.get(tableBlockId);
    const fullRows = Array.isArray(table?.fullRows) ? table.fullRows : null;
    if (!fullRows || fullRows.length < 2) continue;
    const boundCols = new Set();
    for (const loop of tableLoops) {
      for (const f of loop.fields ?? []) {
        if (f?.binding === "program_outcomes" && Number.isInteger(f.cellIndex)) boundCols.add(f.cellIndex);
      }
    }
    const { cols } = tableDims(table);
    for (let c = 0; c < cols; c += 1) {
      if (boundCols.has(c)) continue;
      const poLedRows = fullRows.filter((r) => startsWithOutcomeLabel(r?.[c])).length;
      const poStacked = fullRows.some((r) => isStackedOutcomeText(r?.[c]));
      if (poLedRows >= 2 || poStacked) {
        const firstName = tableLoops[0]?.name ?? "?";
        issue(issues, `loop:${normalizeName(firstName) || firstName}`, tableBlockId, "unanchored_outcome_loop",
          `column ${c} holds outcome text (${poLedRows} PO-led rows${poStacked ? "; stacked cells" : ""}) ` +
          "but no loop field on this table binds program_outcomes there");
      }
    }
  }
}

function validateRegions(regions, byId, issues) {
  for (const r of regions) {
    const name = typeof r?.variableName === "string" ? normalizeName(r.variableName) : "";
    if (!name) {
      issue(issues, "region:?", null, "bad_shape", "replaceable region without a variableName");
      continue;
    }
    const slot = `region:${name}`;
    const refs = [
      ...(r.anchorBlockId ? [r.anchorBlockId] : []),
      ...(Array.isArray(r.tableBlockIds) ? r.tableBlockIds : []),
      ...(Array.isArray(r.paragraphBlockIds) ? r.paragraphBlockIds : []),
    ];
    for (const ref of refs) {
      if (!byId.has(ref)) {
        issue(issues, slot, ref, "unresolved_block", "region references unknown blockId");
      }
    }
  }
}

function validateDuplicateNames(variables, loops, issues) {
  const seen = new Map();
  const add = (name, slot) => {
    if (!name) return;
    if (seen.has(name)) {
      issue(issues, slot, null, "duplicate_name", `already used by ${seen.get(name)}`);
    } else {
      seen.set(name, slot);
    }
  };
  for (const v of variables) add(typeof v?.name === "string" ? normalizeName(v.name) : "", `variable:${v?.name}`);
  for (const l of loops) add(typeof l?.name === "string" ? normalizeName(l.name) : "", `loop:${l?.name}`);
}

function validateVariablePointerConflicts(variables, issues) {
  const byPointer = new Map();
  for (const v of variables) {
    const src = v?.source;
    if (!src?.blockId || !Number.isInteger(src.rowIndex) || !Number.isInteger(src.cellIndex)) continue;
    const key = `${src.blockId}|${src.rowIndex}|${src.cellIndex}|${src.paragraphIndex ?? "all"}`;
    const name = normalizeName(v.name);
    if (!byPointer.has(key)) byPointer.set(key, new Set());
    byPointer.get(key).add(name);
    const wholeCell = `${src.blockId}|${src.rowIndex}|${src.cellIndex}|all`;
    if (Number.isInteger(src.paragraphIndex) && byPointer.has(wholeCell)) {
      issue(issues, `variable:${name}`, src.blockId, "conflicting_pointers", "paragraph slot overlaps a whole-cell slot");
    }
    if (!Number.isInteger(src.paragraphIndex)) {
      for (const existingKey of byPointer.keys()) {
        if (existingKey !== wholeCell && existingKey.startsWith(`${src.blockId}|${src.rowIndex}|${src.cellIndex}|`)) {
          issue(issues, `variable:${name}`, src.blockId, "conflicting_pointers", "whole-cell slot overlaps a paragraph slot");
        }
      }
    }
  }
  for (const [key, names] of byPointer) {
    if (names.size > 1) {
      const [blockId] = key.split("|");
      for (const n of names) {
        issue(issues, `variable:${n}`, blockId, "conflicting_pointers",
          `cell shared with: ${[...names].filter((x) => x !== n).join(", ")}`);
      }
    }
  }
}

function validateClassification(raw, semanticStructure) {
  const issues = [];
  if (!raw || typeof raw !== "object") {
    return [{ slot: "classification", blockId: null, kind: "bad_shape", detail: "not an object" }];
  }
  const variables = Array.isArray(raw.variables) ? raw.variables : [];
  const loops = Array.isArray(raw.loops) ? raw.loops : [];
  const regions = Array.isArray(raw.replaceableRegions) ? raw.replaceableRegions : [];
  if (!Array.isArray(raw.variables)) {
    issue(issues, "variables", null, "bad_shape", "variables is not an array");
  }
  if (!Array.isArray(raw.loops)) {
    issue(issues, "loops", null, "bad_shape", "loops is not an array");
  }

  const byId = sectionIndex(semanticStructure);
  validateVariables(variables, byId, issues);
  validateLoops(loops, byId, issues);
  validateDuplicateMatrixColumnRoles(loops, byId, issues);
  validateOutcomeAnchors(loops, byId, issues);
  validateRegions(regions, byId, issues);
  validateDuplicateNames(variables, loops, issues);
  validateVariablePointerConflicts(variables, issues);
  return issues;
}

module.exports = { validateClassification, LLM_ALLOWED_BINDINGS };
