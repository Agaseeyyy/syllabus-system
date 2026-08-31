import { toHeaderCase } from "js-convert-case";
import type {
  TemplateStructure,
  TemplateVariable,
  TemplateLoop,
} from "@/modules/templates/types/template-structure";
import type { LockedFieldsState } from "@/modules/templates/types/template-classification";

export type TemplateDocumentSection = {
  id: string;
  title: string;
  variables: TemplateVariable[];
  loops: TemplateLoop[];
  lockedCount: number;
  totalCount: number;
};

/**
 * Normalizes and groups all variables and loops into true document sections
 * in template document order.
 */
export function buildTemplateDocumentSections(
  structure: TemplateStructure,
  lockedFields: LockedFieldsState,
): TemplateDocumentSection[] {
  const sections: TemplateDocumentSection[] = [];
  const sectionMap = new Map<string, TemplateDocumentSection>();

  const getOrCreateSection = (title: string, idPrefix: string): TemplateDocumentSection => {
    const existing = sectionMap.get(title);
    if (existing) return existing;

    const newSection: TemplateDocumentSection = {
      id: `${idPrefix}-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
      title,
      variables: [],
      loops: [],
      lockedCount: 0,
      totalCount: 0,
    };
    sectionMap.set(title, newSection);
    sections.push(newSection);
    return newSection;
  };

  // 1. Group variables by sectionTitle or document order
  const uniqueVariables = Array.from(
    new Map((structure.variables ?? []).map((v) => [v.name, v])).values(),
  );

  for (const variable of uniqueVariables) {
    const sectionTitle =
      (variable.source as { sectionTitle?: string })?.sectionTitle ||
      "Course Information";
    const section = getOrCreateSection(sectionTitle, "sec-vars");
    section.variables.push(variable);
    section.totalCount += 1;
    if (variable.locked) {
      section.lockedCount += 1;
    }
  }

  // 2. Group loops by sectionTitle or table name
  const seenTables = new Map<string, TemplateDocumentSection>();

  for (const loop of structure.loops ?? []) {
    const sectionTitle =
      (loop.source as { sectionTitle?: string })?.sectionTitle ||
      loop.label ||
      toHeaderCase(loop.name || "Table Section");

    const tableBlockId = (loop.source as { tableBlockId?: string })?.tableBlockId;
    let section: TemplateDocumentSection;

    if (tableBlockId && tableBlockId.startsWith("tbl_") && seenTables.has(tableBlockId)) {
      section = seenTables.get(tableBlockId)!;
    } else {
      section = getOrCreateSection(sectionTitle, "sec-loop");
      if (tableBlockId && tableBlockId.startsWith("tbl_")) {
        seenTables.set(tableBlockId, section);
      }
    }

    section.loops.push(loop);
    const loopFields = loop.fields ?? [];
    for (const field of loopFields) {
      if (!field.name.startsWith("show_")) {
        section.totalCount += 1;
        if (field.locked) {
          section.lockedCount += 1;
        }
      }
    }
  }

  return sections;
}
