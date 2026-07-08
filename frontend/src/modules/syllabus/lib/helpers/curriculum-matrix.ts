import type { SyllabusLoopRow } from "@/modules/syllabus/types/syllabus";
import { buildEmptyLoopRow, toStringValue } from "@/modules/syllabus/lib/helpers/syllabus-contents";

function normalizeTemplateFieldKey(name: string) {
  return String(name ?? "")
    .toLowerCase()
    .replace(/_/g, "");
}

/** Curriculum map loops use one logical row (multiline PO / CO cells). */
export function isCurriculumPoCoMatrixLoop(
  loopName: string,
  fieldNames: string[],
): boolean {
  if (!normalizeTemplateFieldKey(loopName).includes("curriculum")) return false;
  const keys = new Set(fieldNames.map((n) => normalizeTemplateFieldKey(n)));
  return keys.has("po") && keys.has("co");
}

/**
 * PO/CO curriculum map loops are stored as an array in JSON (AI, imports),
 * but edited as one row with newline-separated PO and CO columns so the draft UI
 * does not paginate one matrix row per outcome pair.
 */
export function collapseCurriculumPoCoLoopRows(
  loopName: string,
  rows: SyllabusLoopRow[],
  fieldNames: string[],
): SyllabusLoopRow[] {
  if (rows.length <= 1) return rows;

  if (!isCurriculumPoCoMatrixLoop(loopName, fieldNames)) return rows;

  const poKey = fieldNames.find((n) => normalizeTemplateFieldKey(n) === "po");
  const coKey = fieldNames.find((n) => normalizeTemplateFieldKey(n) === "co");
  if (!poKey || !coKey) return rows;

  const poParts = rows
    .map((r) => toStringValue(r[poKey]).trim())
    .filter(Boolean);
  const coParts = rows
    .map((r) => toStringValue(r[coKey]).trim())
    .filter(Boolean);

  const merged = buildEmptyLoopRow(fieldNames);
  merged[poKey] = poParts.join("\n\n");
  merged[coKey] = coParts.join("\n\n");

  return [merged];
}
