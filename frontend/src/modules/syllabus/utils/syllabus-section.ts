import type { EditableLoopSection } from "@/modules/syllabus/types/editor";
import type { SyllabusLoopRow } from "@/modules/syllabus/types/syllabus";

export function fixedLoopEntryLabel(sectionId: string, index: number) {
  return sectionId === "TLM"
    ? `Plan block ${index + 1}`
    : `Entry ${index + 1}`;
}

export function loopRowPositionLine(sectionId: string, index: number, total: number) {
  return sectionId === "TLM"
    ? `Block ${index + 1} of ${total}`
    : `Entry ${index + 1} of ${total}`;
}

export function buildPageIndices(currentIndex: number, total: number) {
  if (total <= 0) return [];
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i);
  }

  const pages = new Set<number>();
  pages.add(0);
  pages.add(total - 1);

  for (let d = -1; d <= 1; d++) {
    const p = currentIndex + d;
    if (p >= 0 && p < total) pages.add(p);
  }

  const sorted = [...pages].sort((a, b) => a - b);
  const out: (number | "ellipsis")[] = [];
  let prev = -2;

  for (const p of sorted) {
    if (p - prev > 1) out.push("ellipsis");
    out.push(p);
    prev = p;
  }

  return out;
}

export function getRowCompletedCount(
  section: EditableLoopSection,
  row: SyllabusLoopRow | undefined,
  visibleFieldNames?: string[],
) {
  if (!row) return 0;
  const fields = visibleFieldNames
    ? section.fields.filter((field) => visibleFieldNames.includes(field.name))
    : section.fields;
  return fields.filter((field) => {
    const value = row[field.name];
    return typeof value === "string" && value.trim().length > 0;
  }).length;
}
