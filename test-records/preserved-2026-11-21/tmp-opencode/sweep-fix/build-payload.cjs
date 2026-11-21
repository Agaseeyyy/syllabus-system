"use strict";
// Build a generate-syllabus body the way the UI does, with case parameters.
// Usage: node build-payload.cjs --tag R1 --snapshot draft-XXX.json
//   [--mode full|segment] [--keys k1,k2] [--instruction "..."]
//   [--books id1,id2] [--exclusive true] [--revision true] [--ignore-selection true]
const fs = require("fs");
const args = {};
for (let i = 2; i < process.argv.length; i += 1) {
  const key = process.argv[i];
  if (!key.startsWith("--")) continue;
  const name = key.slice(2);
  const next = process.argv[i + 1];
  const value = next !== undefined && !next.startsWith("--") ? process.argv[++i] : (name === "instruction" ? "" : "true");
  args[name] = value;
}
const SNAPSHOT = args.snapshot;
const TAG = args.tag || "case";
const INSTRUCTION = args.instruction || "";
const BOOKS = (args.books || "").split(",").map(s => s.trim()).filter(Boolean);
const EXCLUSIVE = String(args.exclusive ?? "false") === "true";
const MODE = args.mode || "full";
const KEYS = (args.keys || "").split(",").map(s => s.trim()).filter(Boolean);
const REVISION = String(args.revision ?? "false") === "true";
const IGNORE_SELECTION = String(args["ignore-selection"] ?? "false") === "true";

const draft = JSON.parse(fs.readFileSync(SNAPSHOT, "utf8"));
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
function supportsCareWeekRows(loop) {
  return (loop.fields ?? []).some(f => f.name === "show_care_week");
}
function normalizeLoopRow(row, fieldNames, preserveRowType) {
  const record = row && typeof row === "object" && !Array.isArray(row) ? row : {};
  const normalized = Object.fromEntries(fieldNames.map(fn => [fn, toStringValue(record[fn])]));
  for (const [k, v] of Object.entries(record)) {
    if (k.startsWith("_") && typeof v === "string") normalized[k] = v;
  }
  if (preserveRowType) normalized.row_type = record.row_type === "care_week" ? "care_week" : "normal";
  if (Array.isArray(record.children)) normalized.children = record.children;
  return normalized;
}
function populateCourseMetadata(contents) {
  const valuesByBinding = {
    course_title: course.title ?? "", course_code: course.courseCode ?? "",
    course_description: course.courseDescription ?? "", credit_units: course.units == null ? "" : String(course.units),
    semester: semester ?? "", academic_year: academicYear ?? "", year_level: yearLevel == null ? "" : String(yearLevel),
    degree_program: (course.programs ?? []).map(p => p.name).join(", "),
  };
  const next = { ...contents };
  for (const variable of structure.variables ?? []) {
    const current = next[variable.name];
    if (typeof current === "string" && current.trim()) continue;
    if (Array.isArray(current)) continue;
    if (variable.binding && Object.hasOwn(valuesByBinding, variable.binding)) next[variable.name] = valuesByBinding[variable.binding];
  }
  return next;
}
function normalizeDraftContents(contents) {
  const normalized = {};
  for (const variable of structure.variables ?? []) normalized[variable.name] = toStringValue(contents[variable.name]);
  for (const loop of structure.loops ?? []) {
    const allFields = loop.fields ?? [];
    if (allFields.length === 0) continue;
    const rows = Array.isArray(contents[loop.name]) ? contents[loop.name] : [];
    const allFieldNames = allFields.map(f => f.name);
    const normalizedRows = rows.map(row => normalizeLoopRow(row, allFieldNames, supportsCareWeekRows(loop)));
    const emptyRowOptions = supportsCareWeekRows(loop) ? { rowType: "normal" } : undefined;
    let collapsedRows = collapseCurriculumPoCoLoopRows(loop, normalizedRows);
    if (emptyRowOptions) collapsedRows = collapsedRows.map(r => ({ ...r, row_type: r.row_type ?? "normal" }));
    normalized[loop.name] = collapsedRows;
  }
  for (const [key, value] of Object.entries(contents ?? {})) {
    if (key.startsWith("_")) normalized[key] = value;
  }
  return populateCourseMetadata(normalized);
}

const currentContents = normalizeDraftContents(draft.contents ?? {});
const mode = MODE === "segment" && KEYS.length ? "segment" : "full";
const contextSections = mode === "segment"
  ? Object.fromEntries(Object.entries(currentContents).filter(([k]) => !KEYS.includes(k)))
  : undefined;

const body = {
  syllabusId: draft.id,
  mode,
  ...(mode === "segment" ? { includeKeys: KEYS, contextSections } : {}),
  currentContents,
  instruction: INSTRUCTION || undefined,
  withBookLookup: true,
  ...(BOOKS.length ? { selectedBookIds: BOOKS } : {}),
  exclusiveBooks: EXCLUSIVE,
  ...(REVISION ? { isRevision: true } : {}),
  standardsRevision: draft.standardsRevision ?? undefined,
  requestId: `${TAG.toLowerCase()}-${Date.now()}`,
  baseUpdatedAt: new Date(draft.updatedAt).toISOString(),
};
const file = `payload-${TAG}.json`;
fs.writeFileSync(file, JSON.stringify(body));
console.log(JSON.stringify({ file, tag: TAG, mode, keys: mode === "segment" ? KEYS : null,
  instruction: INSTRUCTION, books: BOOKS, exclusive: EXCLUSIVE, revision: REVISION,
  payloadBytes: JSON.stringify(body).length, requestId: body.requestId }, null, 1));
