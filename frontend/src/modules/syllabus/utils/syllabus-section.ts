import type { EditableLoopSection } from "@/modules/syllabus/types/editor";
import type { SyllabusLoopRow } from "@/shared/types/syllabus";

export * from "@/shared/utils/section-pagination";

export function getRowCompletedCount(
  section: EditableLoopSection,
  row: SyllabusLoopRow | undefined,
  visibleFieldNames?: string[],
  rowIndex = 0,
) {
  if (!row) return 0;
  const fields = visibleFieldNames
    ? section.fields.filter((field) => visibleFieldNames.includes(field.name))
    : section.fields;
  return fields.filter((field) => {
    if (field.binding === "requirement_period" && section.requirementPeriodContinuations?.[rowIndex] === true) return true;
    const value = row[field.name];
    return typeof value === "string" && value.trim().length > 0;
  }).length;
}
