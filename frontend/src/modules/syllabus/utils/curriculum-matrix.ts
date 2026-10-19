import type { SyllabusLoopRow, TemplateLoop } from "@/modules/syllabus/types/syllabus";
import { buildEmptyLoopRow, toStringValue } from "@/modules/syllabus/utils/loop-rows";

/** The saved mapping, rather than header spelling, determines matrix layout. */
export function isCurriculumPoCoMatrixLoop(loop: TemplateLoop): boolean {
  return (loop.outcomeLayout === "stacked_cell" || loop.semantic?.role === "curriculum_matrix") && !loop.protectedColIndices?.length;
}

/**
 * PO/CO curriculum map loops are stored as an array in JSON (AI, imports),
 * but edited as one row with newline-separated PO and CO columns so the draft UI
 * does not paginate one matrix row per outcome pair.
 */
export function collapseCurriculumPoCoLoopRows(
  loop: TemplateLoop | undefined,
  rows: SyllabusLoopRow[],
): SyllabusLoopRow[] {
  if (rows.length <= 1 || !loop || !isCurriculumPoCoMatrixLoop(loop)) return rows;
  const fieldNames = (loop.fields ?? []).map(field => field.name);
  const merged = buildEmptyLoopRow(fieldNames);
  for (const name of fieldNames) {
    merged[name] = [...new Set(rows.map(row => toStringValue(row[name]).trim()).filter(Boolean))].join("\n\n");
  }
  return [merged];
}

