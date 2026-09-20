"use strict";

// Validates the raw LLM classification against the extracted document
// structure. Every issue here is a deterministic fact — a pointer that does
// not resolve, a name emitted twice, a binding outside the enum — never a
// guess about what the model "probably meant". The re-ask pass turns each
// issue into one follow-up question; this module only reports.

const { TEMPLATE_BINDINGS } = require("./bindings");
const { normalizeName } = require("./enrich/normalize");

// "unbound" is an internal marker no consumer may receive from the model;
// "user_input" is the explicit authored-by-faculty answer we require instead
// of leaving the binding empty.
const LLM_ALLOWED_BINDINGS = new Set(
  [...TEMPLATE_BINDINGS].filter((b) => b !== "unbound"),
);

const MATRIX_FAMILY_BINDINGS = new Set([
  "program_outcomes",
  "course_outcomes",
  "constructive_alignment",
]);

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

function looksVerticallyMerged(section) {
  const rows = section?.fullRows ?? [];
  return rows.slice(1).some((r) => !String(r?.[0] ?? "").trim());
}

function validateVariables(variables, byId, issues) {
  for (const v of variables) {
    const name = typeof v?.name === "string" ? normalizeName(v.name) : "";
    if (!name) {
      issue(issues, "variable:?", null, "bad_shape", "variable without a usable name");
      continue;
    }
    const slot = `variable:${name}`;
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
      if (
        cols === 4 && looksVerticallyMerged(table) &&
        MATRIX_FAMILY_BINDINGS.has(loopBinding) &&
        !(Number.isInteger(src.rowSpan) && src.rowSpan > 0) &&
        !(Array.isArray(loop.protectedColIndices) && loop.protectedColIndices.length > 0)
      ) {
        issue(issues, slot, src.tableBlockId, "matrix_coverage",
          "outcome loop on a merged 4-column matrix must state rowSpan or protectedColIndices");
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
    const key = `${src.blockId}|${src.rowIndex}|${src.cellIndex}`;
    const name = normalizeName(v.name);
    if (!byPointer.has(key)) byPointer.set(key, new Set());
    byPointer.get(key).add(name);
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
  validateRegions(regions, byId, issues);
  validateDuplicateNames(variables, loops, issues);
  validateVariablePointerConflicts(variables, issues);
  return issues;
}

module.exports = { validateClassification, LLM_ALLOWED_BINDINGS };
