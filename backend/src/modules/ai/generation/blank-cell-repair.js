"use strict";

// §150 — bounded repair for a single blank required cell on a GENERATED row.
// The populated-baseline repair already lives in fresh-generation-proposal.js;
// this module only handles rows that have no saved record behind them. It asks
// the model ONCE for exactly the missing cells, reuses the caller's existing
// model-call/validation infrastructure, and never invents a blank or relaxes
// the downstream occupancy guard.

const { z } = require("zod");
const { isAiEditableTemplateField } = require("@syllabus-system/shared");
const { learningPlanColumnRoles } = require("../../templates");
const { isBlankCell, requestsExplicitRemoval } = require("./fresh-generation-proposal");

function cellKey(item) {
  return `${item.section}\u0000${item.rowIndex}\u0000${item.field}`;
}

/**
 * Core cells of generated rows (index >= the saved baseline length) that the
 * model left blank. Baseline rows are intentionally excluded: their blanks are
 * repaired from the trusted saved row by mergeRegeneratedRow/verifyCoreCell.
 */
function findBlankGeneratedCells({ suggestion, structure, currentContents, instruction = "" }) {
  if (requestsExplicitRemoval(instruction)) return [];
  const missing = [];
  for (const entry of structure?.loops ?? []) {
    if (!Array.isArray(suggestion?.[entry.name])) continue;
    const { referencesField } = learningPlanColumnRoles(entry);
    const fields = (entry.fields ?? []).filter(field =>
      isAiEditableTemplateField(field, entry) && field.name !== referencesField);
    const baselineRows = Array.isArray(currentContents?.[entry.name]) ? currentContents[entry.name] : [];
    suggestion[entry.name].forEach((row, rowIndex) => {
      if (!row || typeof row !== "object" || rowIndex < baselineRows.length) return;
      for (const field of fields) {
        if (isBlankCell(row[field.name])) missing.push({ section: entry.name, rowIndex, field: field.name });
      }
    });
  }
  return missing;
}

const REPAIR_ENTRY_SCHEMA = z.object({
  section: z.string().min(1),
  rowIndex: z.number().int().min(0),
  field: z.string().min(1),
  value: z.string().min(1),
});

// Tolerant repair contract: the expected shape is { repairs: [entry...] }, but
// providers have returned a bare array of entries or a single entry object.
// Both carry the same information, so the schema accepts all three and the
// caller normalizes before applying. A top-level union keeps the schema
// representable for z.toJSONSchema (no ZodEffects/preprocess wrapper).
const REPAIR_SCHEMA = z.union([
  z.object({ repairs: z.array(REPAIR_ENTRY_SCHEMA) }),
  z.array(REPAIR_ENTRY_SCHEMA),
  REPAIR_ENTRY_SCHEMA,
]);

/** Normalize a validated model response to the repair-entry array. */
function normalizeRepairEntries(response) {
  if (Array.isArray(response)) return response;
  if (Array.isArray(response?.repairs)) return response.repairs;
  if (response && typeof response === "object" &&
    typeof response.section === "string" && typeof response.field === "string") return [response];
  return [];
}

function buildRepairRequest({ missing, suggestion, instruction = "", course = null }) {
  const cells = missing.map(item => {
    const row = suggestion?.[item.section]?.[item.rowIndex] ?? {};
    const context = Object.fromEntries(Object.entries(row)
      .filter(([key]) => !key.startsWith("_") && !isBlankCell(row[key]))
      .map(([key, value]) => [key, String(value).slice(0, 300)]));
    return { section: item.section, rowIndex: item.rowIndex, field: item.field, filledCells: context };
  });
  const example = missing[0] ?? { section: "learning_plan", rowIndex: 0, field: "desired_learning_outcomes" };
  const outputShape = JSON.stringify({ repairs: [{
    section: example.section, rowIndex: example.rowIndex, field: example.field, value: "<non-empty text>",
  }] });
  const prompt = [
    "FILL MISSING CELLS. Return only JSON matching the schema, with exactly one entry per requested cell.",
    `Output shape: ${outputShape}`,
    "The top-level object MUST use the \"repairs\" key. A bare array of entry objects is also accepted only if the provider returns it, and a single entry object is accepted when exactly one cell is requested.",
    `Course: ${String(course?.title ?? course?.description ?? "").slice(0, 300)}`,
    `Request: ${String(instruction ?? "").slice(0, 600)}`,
    "Each object names the section, zero-based rowIndex and field to fill, and a NON-EMPTY value.",
    "Keep the surrounding academic content and terminology of the row. Do not write citations or reference lists into non-reference cells.",
    "Never return an empty string, placeholder, or extra key. If you cannot fill a cell, omit it.",
    `Requested cells: ${JSON.stringify(cells).slice(0, 8000)}`,
  ].join("\n");
  return { prompt, zodSchema: REPAIR_SCHEMA };
}

function applyRepairValues({ suggestion, missing, repairs = [] }) {
  const updated = structuredClone(suggestion);
  const requested = new Set(missing.map(cellKey));
  const applied = new Set();
  for (const repair of repairs) {
    if (!repair || typeof repair !== "object") continue;
    const item = { section: repair.section, rowIndex: repair.rowIndex, field: repair.field };
    const key = cellKey(item);
    if (!requested.has(key) || applied.has(key) || isBlankCell(repair.value)) continue;
    const row = updated?.[item.section]?.[item.rowIndex];
    if (!row || typeof row !== "object") continue;
    row[item.field] = repair.value;
    applied.add(key);
  }
  const unresolved = missing.filter(item =>
    !applied.has(cellKey(item)) || isBlankCell(updated?.[item.section]?.[item.rowIndex]?.[item.field]));
  return { suggestion: updated, applied: [...applied], unresolved };
}

/**
 * One bounded re-ask. `callModel` is supplied by the service with the same
 * generateOnce/queue configuration the main generation used. A failed or
 * incomplete repair is NOT swallowed: unresolved cells stay blank so the
 * downstream occupancy guard returns its always-logged, field-specific 422.
 */
async function repairBlankGeneratedCells({ suggestion, structure, currentContents, instruction = "", course = null, callModel = null, onEvent = null }) {
  const missing = findBlankGeneratedCells({ suggestion, structure, currentContents, instruction });
  if (!missing.length) return { suggestion, missing: [], applied: [], unresolved: [] };
  console.warn(`[ai/generation] empty-row repair requested for ${missing.map(item => `${item.section}[${item.rowIndex}].${item.field}`).join(", ")}`);
  let result = { suggestion, applied: [], unresolved: missing };
  if (typeof callModel === "function") {
    try {
      const { prompt, zodSchema } = buildRepairRequest({ missing, suggestion, instruction, course });
      const response = await callModel({ syllabusPrompt: prompt, zodSchema });
      result = applyRepairValues({ suggestion, missing, repairs: normalizeRepairEntries(response) });
    } catch (error) {
      console.warn(`[ai/generation] empty-row repair call failed: ${String(error?.message ?? error).slice(0, 300)}`);
    }
  }
  if (result.applied.length) {
    try { onEvent?.("repaired", `Filled ${result.applied.length} generated cell(s): ${result.applied.map(key => key.replaceAll("\u0000", ".")).join(", ")}.`); } catch (_) {}
  }
  if (result.unresolved.length) {
    console.warn(`[ai/generation] empty-row repair left unresolved: ${result.unresolved.map(item => `${item.section}[${item.rowIndex}].${item.field}`).join(", ")}`);
  }
  return { suggestion: result.suggestion, missing, applied: result.applied, unresolved: result.unresolved };
}

module.exports = {
  findBlankGeneratedCells, buildRepairRequest, applyRepairValues, repairBlankGeneratedCells,
  normalizeRepairEntries, REPAIR_ENTRY_SCHEMA, REPAIR_SCHEMA,
};
