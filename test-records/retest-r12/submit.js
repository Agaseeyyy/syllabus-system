"use strict";
// Build the generate-syllabus body exactly as the UI would (segment mode,
// learning_plan only, exclusive Packet Tracer) and POST it.
const fs = require("fs");
const DRAFT_ID = "cmweqs6rl0002u9senxnps20m";
const BOOK_ID = "cmua6pvec021hfu8kj5qnmfaw";
const INSTRUCTION = process.argv[2] || "Add the selected books to Week 4 of the Learning Plan.";

const draft = JSON.parse(fs.readFileSync("/tmp/opencode/retest-r12/draft.json", "utf8"));
const structure = draft.template.structure;
const course = { ...draft.courses, programs: draft.programs ?? [] };
const academicYear = draft.academicYear;
const semester = draft.semester;
const yearLevel = draft.yearLevel;

function toStringValue(v) {
  if (v === null || v === undefined) return "";
  if (typeof v === "string") return v;
  return String(v);
}

function isCurriculumPoCoMatrixLoop(loop) {
  return (loop.outcomeLayout === "stacked_cell" || loop.semantic?.role === "curriculum_matrix") && !(loop.protectedColIndices ?? []).length;
}

function collapseCurriculumPoCoLoopRows(loop, rows) {
  if (rows.length <= 1 || !loop || !isCurriculumPoCoMatrixLoop(loop)) return rows;
  const fieldNames = (loop.fields ?? []).map(f => f.name);
  const merged = Object.fromEntries(fieldNames.map(n => [n, ""]));
  for (const name of fieldNames) {
    merged[name] = [...new Set(rows.map(r => toStringValue(r[name]).trim()).filter(Boolean))].join("\n\n");
  }
  return [merged];
}

// supportsCareWeekRows: loop has a field named show_care_week
function supportsCareWeekRows(loop) {
  return (loop.fields ?? []).some(f => f.name === "show_care_week");
}

function normalizeLoopRow(row, fieldNames, preserveRowType) {
  const record = row && typeof row === "object" && !Array.isArray(row) ? row : {};
  const normalized = Object.fromEntries(fieldNames.map(fn => [fn, toStringValue(record[fn])]));
  for (const [k, v] of Object.entries(record)) {
    if (k.startsWith("_") && typeof v === "string") normalized[k] = v;
  }
  if (preserveRowType) {
    normalized.row_type = record.row_type === "care_week" ? "care_week" : "normal";
  }
  if (Array.isArray(record.children)) normalized.children = record.children;
  return normalized;
}

function populateCourseMetadata(contents) {
  const valuesByBinding = {
    course_title: course.title ?? "",
    course_code: course.courseCode ?? "",
    course_description: course.courseDescription ?? "",
    credit_units: course.units == null ? "" : String(course.units),
    semester: semester ?? "",
    academic_year: academicYear ?? "",
    year_level: yearLevel == null ? "" : String(yearLevel),
    degree_program: (course.programs ?? []).map(p => p.name).join(", "),
  };
  const next = { ...contents };
  for (const variable of structure.variables ?? []) {
    const current = next[variable.name];
    if (typeof current === "string" && current.trim()) continue;
    if (Array.isArray(current)) continue;
    if (variable.binding && Object.hasOwn(valuesByBinding, variable.binding)) {
      next[variable.name] = valuesByBinding[variable.binding];
    }
  }
  return next;
}

function normalizeDraftContents(contents) {
  const normalized = {};
  for (const variable of structure.variables ?? []) {
    normalized[variable.name] = toStringValue(contents[variable.name]);
  }
  for (const loop of structure.loops ?? []) {
    const allFields = loop.fields ?? [];
    if (allFields.length === 0) continue;
    const rows = Array.isArray(contents[loop.name]) ? contents[loop.name] : [];
    const editableFieldNames = allFields.filter(f => !f.locked && !f.name.startsWith("show_")).map(f => f.name);
    const allFieldNames = allFields.map(f => f.name);
    const normalizedRows = rows.map(row => normalizeLoopRow(row, allFieldNames, supportsCareWeekRows(loop)));
    const emptyRowOptions = supportsCareWeekRows(loop) ? { rowType: "normal" } : undefined;
    let collapsedRows = collapseCurriculumPoCoLoopRows(loop, normalizedRows);
    if (emptyRowOptions) collapsedRows = collapsedRows.map(r => ({ ...r, row_type: r.row_type ?? "normal" }));
    // FIXED/MIN/MAX loop length maps are all empty in constants.ts
    normalized[loop.name] = collapsedRows;
  }
  for (const [key, value] of Object.entries(contents ?? {})) {
    if (key.startsWith("_")) normalized[key] = value;
  }
  return populateCourseMetadata(normalized);
}

const currentContents = normalizeDraftContents(draft.contents ?? {});
const otherKeys = Object.fromEntries(Object.entries(currentContents).filter(([k]) => k !== "learning_plan"));

const body = {
  syllabusId: DRAFT_ID,
  mode: "segment",
  includeKeys: ["learning_plan"],
  contextSections: otherKeys,
  currentContents,
  instruction: INSTRUCTION,
  withBookLookup: true,
  selectedBookIds: [BOOK_ID],
  exclusiveBooks: true,
  standardsRevision: draft.standardsRevision ?? undefined,
  requestId: "retest-r12-week4-" + Date.now(),
  baseUpdatedAt: new Date(draft.updatedAt).toISOString(),
};

fs.writeFileSync("/tmp/opencode/retest-r12/payload.json", JSON.stringify(body));
console.log("payload bytes:", JSON.stringify(body).length);
console.log("lp rows:", currentContents.learning_plan.length);
console.log("keys in contextSections:", Object.keys(otherKeys).length);
