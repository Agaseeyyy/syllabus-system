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
import { getEditableLoopFields } from "@/modules/syllabus/utils/syllabus-sections";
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
import { findAnchorField, isAnchorBasedLoop } from "@/modules/syllabus/utils/anchor-detection";

export type ProtectedKeysInput = string[] | Record<string, unknown>;

// WHY: preserves locked anchors (POs), fills unlocked cells; trimming handled at prefill (creation-aware).
// AI overflow rows (more indicators than selected POs) are kept with an EMPTY anchor so they
// survive the accept and the backend prefill — never with the AI's repeated/wrapped PO text.
function overlayPartiallyLockedLoop(
  key: string,
  incoming: unknown,
  contents: SyllabusContents,
  structure: TemplateStructure,
  _staticRows?: unknown,
): SyllabusLoopRow[] | undefined {
  if (!Array.isArray(incoming) || incoming.length === 0) return undefined;
  const loop = getLoop(structure, key);
  if (!loop || !isAnchorBasedLoop(loop as unknown as import("@/modules/syllabus/types/syllabus").TemplateLoop)) return undefined;
  const editableFields = getEditableLoopFields(loop);
  if (editableFields.length === 0) return undefined;
  const allFieldNames = fieldNamesForLoop(structure, key, contents);
  if (allFieldNames.length === 0) return undefined;
  const supportsCareWeek = loopSupportsCareWeek(structure, key);
  const normalizedIncoming = incoming.map((row) => normalizeLoopRowFromAi(row, allFieldNames, supportsCareWeek));
  const baseRows = Array.isArray(contents[key]) ? (contents[key] as SyllabusLoopRow[]) : [];
  if (baseRows.length === 0) return undefined;
  const anchorField = findAnchorField(loop as unknown as import("@/modules/syllabus/types/syllabus").TemplateLoop);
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
    if (anchorField) out[anchorField.name] = "";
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
    if (protectedSet.has(key)) {
      const overlaid = lockedFieldsRecord ? overlayPartiallyLockedLoop(key, value, contents, structure, lockedFieldsRecord[key]) : undefined;
      if (overlaid !== undefined) next[key] = overlaid;
      continue;
    }
    if (typeof value === "string") {
      next[key] = value;
      continue;
    }
    if (Array.isArray(value)) {
      if (value.length === 0) continue;
      // WHY: PO/PI matrices are anchor-based regardless of protectedKeys — the
      // AI must never overwrite locked PO cells (a wrapped "PO1" on row 8+).
      const overlaid = overlayPartiallyLockedLoop(key, value, contents, structure, lockedFieldsRecord?.[key]);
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

export function hasExistingAiTargets(contents: SyllabusContents, suggestion: AiSuggestionPayload): boolean {
  for (const [key, incoming] of Object.entries(suggestion)) {
    if (incoming === undefined) continue;
    if (!existingHasContent(contents[key])) continue;
    if (!incomingHasContent(incoming)) continue;
    return true;
  }
  return false;
}
