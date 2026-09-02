import type { SyllabusLoopRow } from "@/modules/syllabus/types/syllabus";
import { buildEmptyLoopRow, toStringValue } from "@/modules/syllabus/utils/syllabus-contents";

function normalizeTemplateFieldKey(name: string) {
  return String(name ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

export function isPoField(name: string) {
  const norm = normalizeTemplateFieldKey(name);
  return (
    norm === "po" ||
    norm === "programoutcome" ||
    norm === "programoutcomes" ||
    norm.startsWith("programoutcome") ||
    norm.startsWith("intendedpo")
  );
}

export function isCoField(name: string) {
  const norm = normalizeTemplateFieldKey(name);
  return (
    norm === "co" ||
    norm === "courseoutcome" ||
    norm === "courseoutcomes" ||
    norm.startsWith("courseoutcome") ||
    norm.startsWith("intendedco") ||
    norm === "ilo" ||
    norm === "ilos"
  );
}

/** Curriculum map loops use one logical row (multiline PO / CO cells). */
export function isCurriculumPoCoMatrixLoop(
  loopName: string,
  fieldNames: string[],
  loopBinding?: string,
): boolean {
  if (
    loopBinding === "constructive_alignment" ||
    loopBinding === "curriculum_matrix"
  ) {
    return true;
  }
  const normLoop = normalizeTemplateFieldKey(loopName);
  const isMatrixName =
    normLoop.includes("curriculum") ||
    normLoop.includes("matrix") ||
    normLoop.includes("alignment") ||
    normLoop.includes("framework");
  if (!isMatrixName) return false;

  const hasPo = fieldNames.some((n) => isPoField(n));
  const hasCo = fieldNames.some((n) => isCoField(n));
  return hasPo && hasCo;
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
  loopBinding?: string,
): SyllabusLoopRow[] {
  if (rows.length <= 1) return rows;

  if (!isCurriculumPoCoMatrixLoop(loopName, fieldNames, loopBinding)) return rows;

  const poKey = fieldNames.find((n) => isPoField(n));
  const coKey = fieldNames.find((n) => isCoField(n));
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

