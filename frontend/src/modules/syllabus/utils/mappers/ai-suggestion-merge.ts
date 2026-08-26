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
import {
  isPoAnchoredLoop as isStructuralPoAnchoredLoop,
  snapshotLooksLikePo,
  hasMatrixMetadata,
} from "@/modules/syllabus/utils/anchor-detection";

/**
 * Protected keys are the names snapshotted in template.lockedFields.
 * Accepts the lockedFields record itself (preferred — enables partial-lock
 * overlay) or, for backward compatibility, a plain string array.
 */
export type ProtectedKeysInput = string[] | Record<string, unknown>;

// Overlay semantics for a partially locked loop: existing contents hold the
// locked anchor rows; clone them, fill unlocked cells from the incoming
// suggestion by row index, and append any incoming rows beyond the base
// length as-is. Locked cells always keep their base values — appended rows
// take theirs from the template's static lockedFields snapshot so fresh rows
// never lose their anchors. Returns undefined when the key is not a partially
// locked loop (fully locked keys and scalars must never be overwritten).
function overlayPartiallyLockedLoop(
  key: string,
  incoming: unknown,
  contents: SyllabusContents,
  structure: TemplateStructure,
  staticRows?: unknown,
): SyllabusLoopRow[] | undefined {
  if (!Array.isArray(incoming) || incoming.length === 0) return undefined;
  const loop = getLoop(structure, key);
  if (!loop) return undefined;
  const editableFields = getEditableLoopFields(loop);
  if (editableFields.length === 0) return undefined;

  const allFieldNames = fieldNamesForLoop(structure, key, contents);
  if (allFieldNames.length === 0) return undefined;
  const supportsCareWeek = loopSupportsCareWeek(structure, key);
  const normalizedIncoming = incoming.map((row) =>
    normalizeLoopRowFromAi(row, allFieldNames, supportsCareWeek),
  );
  const snapshotRows = Array.isArray(staticRows)
    ? (staticRows as SyllabusLoopRow[])
    : [];

  const rawBaseRows = Array.isArray(contents[key])
    ? (contents[key] as SyllabusLoopRow[])
    : [];
  const editableNames = new Set(editableFields.map((f) => f.name));
  const lockedFieldNames = (loop.fields ?? [])
    .map((f) => f?.name)
    .filter((name): name is string => Boolean(name) && !editableNames.has(name));

  // Structural anchor-based trimming: cap base to expected selected count so 7 trailing
  // empties from stale 12-row drafts are not carried forward. Detection is name-agnostic:
  // locked + unlocked + (matrix metadata / PO-like snapshot / name fallback). Snapshot length
  // is the authoritative trimmed count.
  // Sample both staticRows (lockedFields snapshot) and baseRows for PO-like values.
  const snapshotForDetection = (snapshotRows.length > 0 ? snapshotRows : rawBaseRows) as unknown[];
  const structuralAnchored =
    isStructuralPoAnchoredLoop(loop as unknown as import("@/modules/syllabus/types/syllabus").TemplateLoop, snapshotForDetection) ||
    snapshotLooksLikePo(snapshotRows) ||
    snapshotLooksLikePo(rawBaseRows) ||
    hasMatrixMetadata(loop as unknown as import("@/modules/syllabus/types/syllabus").TemplateLoop);
  // Keep alignment fallback for unlocked matrices (no locked field)
  const isPoAnchored =
    structuralAnchored ||
    /alignment/i.test(`${loop.name ?? ""} ${loop.label ?? ""}`);
  let baseRows = rawBaseRows;
  if (isPoAnchored) {
    const snapshotLen = snapshotRows.length;
    if (snapshotLen > 0 && rawBaseRows.length > snapshotLen) {
      // Trim stale trailing empties (legacy 12-row draft now pinned to 5)
      baseRows = rawBaseRows.slice(0, snapshotLen);
    } else if (snapshotLen === 0 && rawBaseRows.length > normalizedIncoming.length) {
      // No snapshot: trim trailing rows whose locked anchor is empty
      const trimmed = rawBaseRows.filter((row) =>
        lockedFieldNames.some((name) => String(row[name] ?? "").trim() !== ""),
      );
      if (trimmed.length > 0 && trimmed.length < rawBaseRows.length) {
        baseRows = rawBaseRows.slice(0, trimmed.length);
      }
    }
  }

  const rows: SyllabusLoopRow[] = baseRows.map((baseRow, i) => {
    const merged: SyllabusLoopRow = { ...baseRow };
    // Wiped-anchor repair: legacy drafts can hold empty locked cells within
    // the static snapshot range. Restore each empty locked cell from the
    // snapshot row at the same index; non-empty cells keep their base values.
    const snapAnchor = i < snapshotRows.length ? snapshotRows[i] : undefined;
    if (snapAnchor && typeof snapAnchor === "object") {
      for (const name of lockedFieldNames) {
        const current = merged[name];
        if (typeof current === "string" && current.trim() !== "") continue;
        const anchor = snapAnchor[name];
        if (typeof anchor === "string" && anchor.trim() !== "") {
          merged[name] = anchor;
        }
      }
    }
    const source = normalizedIncoming[i];
    if (!source) return merged;
    for (const field of editableFields) {
      const incomingVal = source[field.name];
      // Generic partially-locked merge: only overwrite unlocked cells when
      // the suggestion provides a non-empty value. Preserve existing content
      // when the suggestion cell is undefined/empty to avoid wiping user edits.
      // Locked fields stay untouched (already cloned from baseRow).
      if (typeof incomingVal === "string" && incomingVal.trim() !== "") {
        merged[field.name] = incomingVal;
      } else if (incomingVal === "") {
        // Suggestion explicitly empty — keep existing if it has content;
        // otherwise set empty (no-op for the empty -> empty case).
        if (String(merged[field.name] ?? "").trim() === "") {
          merged[field.name] = "";
        }
      }
      // undefined/null: keep existing unlocked value (no suggestion for this cell)
    }
    return merged;
  });
  // PO-anchored loops must not be extended beyond the trimmed anchor count
  // (selected PO count). Incoming rows beyond base are dropped to avoid
  // re-introducing the stale 7-row tail.
  if (isPoAnchored) return rows;
  for (let i = baseRows.length; i < normalizedIncoming.length; i++) {
    // No seeded base row: start from the static snapshot row (locked cells
    // keep their anchor values) and fill unlocked cells from the suggestion.
    const snapRow = snapshotRows[i];
    if (!snapRow) {
      rows.push(normalizedIncoming[i]);
      continue;
    }
    const merged: SyllabusLoopRow = { ...snapRow };
    for (const field of editableFields) {
      const incomingVal = normalizedIncoming[i][field.name];
      if (typeof incomingVal === "string" && incomingVal.trim() !== "") {
        merged[field.name] = incomingVal;
      } else if (incomingVal === "") {
        if (String(merged[field.name] ?? "").trim() === "") {
          merged[field.name] = incomingVal;
        }
      }
    }
    rows.push(merged);
  }
  return rows;
}

export function mergeAiSuggestion(
  contents: SyllabusContents,
  suggestion: AiSuggestionPayload,
  structure: TemplateStructure,
  protectedKeys: ProtectedKeysInput = [],
): SyllabusContents {
  const next = { ...contents };
  const lockedFieldsRecord = Array.isArray(protectedKeys)
    ? null
    : (protectedKeys ?? null);
  const protectedSet = new Set(
    Array.isArray(protectedKeys)
      ? protectedKeys
      : Object.keys(protectedKeys ?? {}),
  );

  for (const [key, value] of Object.entries(suggestion)) {
    if (value === undefined) continue;
    // Locked template keys are never overwritten wholesale by AI suggestions;
    // partially locked loops overlay unlocked cells onto their locked anchor
    // rows instead.
    if (protectedSet.has(key)) {
      const overlaid = lockedFieldsRecord
        ? overlayPartiallyLockedLoop(
            key,
            value,
            contents,
            structure,
            lockedFieldsRecord[key],
          )
        : undefined;
      if (overlaid !== undefined) next[key] = overlaid;
      continue;
    }

    if (typeof value === "string") {
      next[key] = value;
      continue;
    }

    if (Array.isArray(value)) {
      if (value.length === 0) continue;

      const fieldNames = fieldNamesForLoop(structure, key, contents);
      const supportsCareWeek = loopSupportsCareWeek(structure, key);
      if (fieldNames.length === 0) {
        next[key] = value as SyllabusContents[string];
        continue;
      }

      const normalizedRows = value.map((row) =>
        normalizeLoopRowFromAi(row, fieldNames, supportsCareWeek),
      );

      const collapsedRows = collapseCurriculumPoCoLoopRows(
        key,
        normalizedRows,
        fieldNames,
      );

      // A suggestion that supplies rows owns the whole loop: replace rows
      // wholesale so stale cells/rows from a previous draft cannot survive.
      const incomingRows =
        collapsedRows.length > 0 ? collapsedRows : normalizedRows;

      const fixedLength = FIXED_LOOP_LENGTHS[key];
      const minLength = MIN_LOOP_LENGTHS[key];
      const maxLength = MAX_LOOP_LENGTHS[key];
      const emptyRowOptions = supportsCareWeek
        ? { rowType: NORMAL_ROW_TYPE }
        : undefined;

      if (typeof fixedLength === "number") {
        next[key] = resizeLoopRows(
          incomingRows,
          fixedLength,
          fieldNames,
          emptyRowOptions,
        );
      } else {
        let rows =
          typeof minLength === "number"
            ? padLoopRows(
                incomingRows,
                minLength,
                fieldNames,
                emptyRowOptions,
              )
            : incomingRows;
        if (typeof maxLength === "number" && rows.length > maxLength) {
          rows = rows.slice(0, maxLength);
        }
        next[key] = rows;
      }
    }
  }

  return next;
}

export function hasExistingAiTargets(
  contents: SyllabusContents,
  suggestion: AiSuggestionPayload,
): boolean {
  for (const [key, incoming] of Object.entries(suggestion)) {
    if (incoming === undefined) continue;
    if (!existingHasContent(contents[key])) continue;
    if (!incomingHasContent(incoming)) continue;
    return true;
  }

  return false;
}
