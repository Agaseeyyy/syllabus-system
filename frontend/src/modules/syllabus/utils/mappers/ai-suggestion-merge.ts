import type {
  SyllabusContents,
  SyllabusLoopRow,
  TemplateStructure,
} from "@/modules/syllabus/types/syllabus";
import {
  FIXED_LOOP_LENGTHS,
  MAX_LOOP_LENGTHS,
  MIN_LOOP_LENGTHS,
  NORMAL_ROW_TYPE,
} from "@/modules/syllabus/lib/constants";
import { collapseCurriculumPoCoLoopRows } from "@/modules/syllabus/utils/curriculum-matrix";
import type { AiSuggestionPayload } from "@/modules/syllabus/utils/mappers/ai-suggestion-pick";
import { isAiEditableTemplateField } from "@syllabus-system/shared";
import {
  fieldNamesForLoop,
  getLoop,
  loopSupportsCareWeek,
  normalizeLoopRowFromAi,
  resizeLoopRows,
  padLoopRows,
  existingHasContent,
  incomingHasContent,
} from "@/modules/syllabus/utils/mappers/ai-suggestion-loop-normalizer";

export type ProtectedKeysInput = string[] | Record<string, unknown>;

// Preserve managed and locked cells, and fill only AI-editable cells.
// AI overflow rows (more indicators than selected POs) are kept with an EMPTY anchor so they
// survive the accept and the backend prefill — never with the AI's repeated/wrapped PO text.
function overlayPartiallyLockedLoop(
  key: string,
  incoming: unknown,
  contents: SyllabusContents,
  structure: TemplateStructure,
): SyllabusLoopRow[] | undefined {
  if (!Array.isArray(incoming) || incoming.length === 0) return undefined;
  const loop = getLoop(structure, key);
  if (!loop || !loop.fields?.some(field => !isAiEditableTemplateField(field, loop))) return undefined;
  const editableFields = loop.fields.filter(field => isAiEditableTemplateField(field, loop));
  if (editableFields.length === 0) return undefined;
  const allFieldNames = loop.fields.map(field => field.name);
  if (allFieldNames.length === 0) return undefined;
  const supportsCareWeek = loopSupportsCareWeek(structure, key);
  const normalizedIncoming = incoming.map((row) => normalizeLoopRowFromAi(row, allFieldNames, supportsCareWeek));
  const baseRows = Array.isArray(contents[key]) ? (contents[key] as SyllabusLoopRow[]) : [];
  if (baseRows.length === 0) return undefined;
  const protectedFields = loop.fields.filter(field => !isAiEditableTemplateField(field, loop));
  const editableNames = new Set(editableFields.map((f) => f.name));
  const mergeEditable = (out: SyllabusLoopRow, inc: SyllabusLoopRow) => {
    for (const f of editableFields) {
      const v = inc[f.name];
      if (typeof v === "string" && v.trim()) out[f.name] = v;
    }
  };
  const merged: SyllabusLoopRow[] = baseRows.map((row, i) => {
    const inc = (normalizedIncoming[i] as SyllabusLoopRow | undefined) ?? {};
    const out: SyllabusLoopRow = { ...row };
    mergeEditable(out, inc);
    return out;
  });
  for (let i = baseRows.length; i < normalizedIncoming.length; i += 1) {
    const inc = normalizedIncoming[i];
    const hasIncomingContent = [...editableNames].some((name) => String(inc[name] ?? "").trim() !== "");
    if (!hasIncomingContent) continue;
    const out: SyllabusLoopRow = { ...inc };
    for (const field of protectedFields) out[field.name] = "";
    merged.push(out);
  }
  return merged;
}

export function mergeAiSuggestion(
  contents: SyllabusContents,
  suggestion: AiSuggestionPayload,
  structure: TemplateStructure,
  protectedKeys: ProtectedKeysInput = [],
): SyllabusContents {
  const next = { ...contents };
  const lockedFieldsRecord = Array.isArray(protectedKeys) ? null : (protectedKeys ?? null);
  const protectedSet = new Set(Array.isArray(protectedKeys) ? protectedKeys : Object.keys(protectedKeys ?? {}));

  for (const [key, value] of Object.entries(suggestion)) {
    if (value === undefined) continue;
    const variable = structure.variables?.find(field => field.name === key);
    if (variable && !isAiEditableTemplateField(variable)) continue;
    const loop = getLoop(structure, key);
    if (loop && (loop.aiConfig?.enabled === false || !loop.fields?.some(field => isAiEditableTemplateField(field, loop)))) continue;
    if (protectedSet.has(key)) {
      const overlaid = lockedFieldsRecord ? overlayPartiallyLockedLoop(key, value, contents, structure) : undefined;
      if (overlaid !== undefined) next[key] = overlaid;
      continue;
    }
    if (typeof value === "string") {
      next[key] = value;
      continue;
    }
    if (Array.isArray(value)) {
      if (value.length === 0) continue;
      // Field ownership applies even when the caller has no protected-key snapshot.
      const overlaid = overlayPartiallyLockedLoop(key, value, contents, structure);
      if (overlaid !== undefined) {
        next[key] = overlaid;
        continue;
      }
      const fieldNames = fieldNamesForLoop(structure, key, contents);
      const supportsCareWeek = loopSupportsCareWeek(structure, key);
      if (fieldNames.length === 0) {
        next[key] = value as SyllabusContents[string];
        continue;
      }
      const normalizedRows = value.map((row) => normalizeLoopRowFromAi(row, fieldNames, supportsCareWeek));
      const collapsedRows = collapseCurriculumPoCoLoopRows(key, normalizedRows, fieldNames);
      const incomingRows = collapsedRows.length > 0 ? collapsedRows : normalizedRows;
      const fixedLength = FIXED_LOOP_LENGTHS[key];
      const minLength = MIN_LOOP_LENGTHS[key];
      const maxLength = MAX_LOOP_LENGTHS[key];
      const emptyRowOptions = supportsCareWeek ? { rowType: NORMAL_ROW_TYPE } : undefined;
      if (typeof fixedLength === "number") {
        next[key] = resizeLoopRows(incomingRows, fixedLength, fieldNames, emptyRowOptions);
      } else {
        let rows = typeof minLength === "number" ? padLoopRows(incomingRows, minLength, fieldNames, emptyRowOptions) : incomingRows;
        if (typeof maxLength === "number" && rows.length > maxLength) rows = rows.slice(0, maxLength);
        next[key] = rows;
      }
    }
  }
  return next;
}

export function hasAiAuthoredContent(
  contents: SyllabusContents, key: string, structure: TemplateStructure,
  protectedKeys: ProtectedKeysInput = [],
): boolean {
  const loop = getLoop(structure, key);
  const value = contents[key];
  if (loop) {
    const fields = loop.fields?.filter(field => isAiEditableTemplateField(field, loop)) ?? [];
    return Array.isArray(value) && value.some(row => fields.some(field => existingHasContent(row[field.name])));
  }
  const variable = structure.variables?.find(field => field.name === key);
  const protectedSet = new Set(Array.isArray(protectedKeys) ? protectedKeys : Object.keys(protectedKeys ?? {}));
  if (protectedSet.has(key) || variable && !isAiEditableTemplateField(variable)) return false;
  return existingHasContent(value);
}

export function hasExistingAiTargets(contents: SyllabusContents, suggestion: AiSuggestionPayload, structure: TemplateStructure, protectedKeys: ProtectedKeysInput = []): boolean {
  for (const [key, incoming] of Object.entries(suggestion)) {
    if (incoming === undefined) continue;
    if (!hasAiAuthoredContent(contents, key, structure, protectedKeys)) continue;
    if (!incomingHasContent(incoming)) continue;
    return true;
  }
  return false;
}
