import { toHeaderCase } from "js-convert-case";
import type {
  TemplateStructure,
  TemplateField,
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
  autoFilledCount: number;
  listChoiceCount: number;
  fixedCount: number;
  editableCount: number;
  outlineIndex: number | null;
  minDocPosition: number;
};

export type TemplateVariableGroup = {
  variable: TemplateVariable;
  designation?: TemplateVariable;
};

export function groupManagedSignatoryVariables(variables: TemplateVariable[]): TemplateVariableGroup[] {
  const designationBindingByName: Record<string, string> = {
    program_chair_name: "program_chair_designation",
    dean_name: "dean_designation",
  };
  const designationByName = new Map<string, TemplateVariable>();
  const groupedDesignations = new Set<string>();
  for (const variable of variables) {
    const designationBinding = designationBindingByName[variable.binding ?? ""];
    const source = variable.source as { blockId?: string; rowIndex?: number; cellIndex?: number } | undefined;
    const hasCellAnchor = Boolean(source?.blockId) &&
      Number.isInteger(source?.rowIndex) && Number.isInteger(source?.cellIndex);
    const designation = variable.valueSource === "program" && designationBinding && hasCellAnchor
      ? variables.find((candidate) => {
          const candidateSource = candidate.source as { blockId?: string; rowIndex?: number; cellIndex?: number } | undefined;
          return candidate.binding === designationBinding &&
            candidate.valueSource === "program" &&
            source?.blockId === candidateSource?.blockId &&
            source?.rowIndex === candidateSource?.rowIndex &&
            source?.cellIndex === candidateSource?.cellIndex;
        })
      : undefined;

    if (designation) {
      designationByName.set(variable.name, designation);
      groupedDesignations.add(designation.name);
    }
  }

  return variables
    .filter((variable) => !groupedDesignations.has(variable.name))
    .map((variable) => ({ variable, designation: designationByName.get(variable.name) }));
}

const AUTO_FILLED_SOURCES = new Set(["program", "course", "grading", "calendar"]);

function countSectionField(section: TemplateDocumentSection, field: TemplateField) {
  section.totalCount += 1;
  if (field.locked) section.lockedCount += 1;

  if (field.valueSource && AUTO_FILLED_SOURCES.has(field.valueSource)) {
    section.autoFilledCount += 1;
  } else if (field.valueSource === "choice") {
    section.listChoiceCount += 1;
  } else if (field.valueSource === "template" || (!field.valueSource && field.locked)) {
    section.fixedCount += 1;
  } else {
    section.editableCount += 1;
  }
}

/**
 * Converts Roman numeral string (I, II, IV, IX, X, etc.) to an integer.
 */
function parseRomanNumeral(str: string): number | null {
  const romanMap: Record<string, number> = {
    I: 1,
    V: 5,
    X: 10,
    L: 50,
    C: 100,
    D: 500,
    M: 1000,
  };
  const upper = str.toUpperCase();
  if (
    !/^(M{0,4}(?:CM|CD|D?C{0,3})(?:XC|XL|L?X{0,3})(?:IX|IV|V?I{0,3}))$/.test(
      upper,
    )
  ) {
    return null;
  }
  let total = 0;
  for (let i = 0; i < upper.length; i++) {
    const current = romanMap[upper[i]];
    const next = romanMap[upper[i + 1]];
    if (next && current < next) {
      total -= current;
    } else {
      total += current;
    }
  }
  return total > 0 ? total : null;
}

/**
 * Dynamically extracts outline numbering from section titles
 * (e.g. "I.", "II.", "1.", "Section 3", "Part IV") with zero hardcoded titles.
 */
function getSectionOutlineIndex(title: string): number | null {
  const trimmed = title.trim();

  // 1. Roman numeral prefix: e.g. "I.", "II:", "IX -", "X. ", "IV "
  const romanMatch = trimmed.match(
    /^(?:Part|Section|Module)?\s*([IVXLCDM]+)[\.\:\-\s]/i,
  );
  if (romanMatch) {
    const parsed = parseRomanNumeral(romanMatch[1]);
    if (parsed !== null) return parsed;
  }

  // 2. Arabic number prefix: e.g. "1.", "2:", "10 -", "Section 3"
  const arabicMatch = trimmed.match(
    /^(?:Part|Section|Module)?\s*(\d+)[\.\:\-\s]/i,
  );
  if (arabicMatch) {
    const parsed = parseInt(arabicMatch[1], 10);
    if (!isNaN(parsed)) return parsed;
  }

  return null;
}

/**
 * Normalizes and groups all variables and loops into true document sections
 * in natural template document order.
 */
export function buildTemplateDocumentSections(
  structure: TemplateStructure,
  _lockedFields: LockedFieldsState,
): TemplateDocumentSection[] {
  const sections: TemplateDocumentSection[] = [];
  const sectionMap = new Map<string, TemplateDocumentSection>();

  // Build true global document sequence map from sectionOrder or declared order
  const globalItemOrder = new Map<string, number>();
  if (
    Array.isArray(structure.sectionOrder) &&
    structure.sectionOrder.length > 0
  ) {
    structure.sectionOrder.forEach((name, index) => {
      globalItemOrder.set(name, index);
    });
  } else {
    let seq = 0;
    (structure.variables ?? []).forEach((v) => {
      globalItemOrder.set(v.name, seq++);
    });
    (structure.loops ?? []).forEach((l) => {
      globalItemOrder.set(l.name, seq++);
    });
  }

  const getOrCreateSection = (
    title: string,
    idPrefix: string,
    docPos: number,
  ): TemplateDocumentSection => {
    const existing = sectionMap.get(title);
    if (existing) {
      existing.minDocPosition = Math.min(existing.minDocPosition, docPos);
      return existing;
    }

    const newSection: TemplateDocumentSection = {
      id: `${idPrefix}-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
      title,
      variables: [],
      loops: [],
      lockedCount: 0,
      totalCount: 0,
      autoFilledCount: 0,
      listChoiceCount: 0,
      fixedCount: 0,
      editableCount: 0,
      outlineIndex: getSectionOutlineIndex(title),
      minDocPosition: docPos,
    };
    sectionMap.set(title, newSection);
    sections.push(newSection);
    return newSection;
  };

  // 1. Group variables by sectionTitle
  const uniqueVariables = Array.from(
    new Map((structure.variables ?? []).map((v) => [v.name, v])).values(),
  );

  uniqueVariables.forEach((variable, idx) => {
    const sectionTitle =
      (variable.source as { sectionTitle?: string })?.sectionTitle ||
      "Course Information";
    const docPos = globalItemOrder.has(variable.name)
      ? globalItemOrder.get(variable.name)!
      : idx;
    const section = getOrCreateSection(sectionTitle, "sec-vars", docPos);
    section.variables.push(variable);
  });

  for (const section of sections) {
    for (const { variable } of groupManagedSignatoryVariables(section.variables)) {
      countSectionField(section, variable);
    }
  }

  // 2. Group loops by sectionTitle or table name
  const seenTables = new Map<string, TemplateDocumentSection>();

  (structure.loops ?? []).forEach((loop, idx) => {
    const sectionTitle =
      (loop.source as { sectionTitle?: string })?.sectionTitle ||
      loop.label ||
      toHeaderCase(loop.name || "Table Section");

    const tableBlockId = (loop.source as { tableBlockId?: string })
      ?.tableBlockId;
    const docPos = globalItemOrder.has(loop.name)
      ? globalItemOrder.get(loop.name)!
      : (structure.variables?.length ?? 0) + idx;
    let section: TemplateDocumentSection;

    if (
      tableBlockId &&
      tableBlockId.startsWith("tbl_") &&
      seenTables.has(tableBlockId)
    ) {
      section = seenTables.get(tableBlockId)!;
      section.minDocPosition = Math.min(section.minDocPosition, docPos);
    } else {
      section = getOrCreateSection(sectionTitle, "sec-loop", docPos);
      if (tableBlockId && tableBlockId.startsWith("tbl_")) {
        seenTables.set(tableBlockId, section);
      }
    }

    section.loops.push(loop);
    const loopFields = loop.fields ?? [];
    for (const field of loopFields) {
      if (!field.name.startsWith("show_")) {
        countSectionField(section, field);
      }
    }
  });

  // 3. Sort sections into natural document order
  sections.sort((a, b) => {
    // A. If both have explicit outline numbers (e.g. I vs II, 1 vs 2)
    if (a.outlineIndex !== null && b.outlineIndex !== null) {
      if (a.outlineIndex !== b.outlineIndex) {
        return a.outlineIndex - b.outlineIndex;
      }
      return a.minDocPosition - b.minDocPosition;
    }

    // B. Natural document position fallback (handles unnumbered title page, preamble, sections, signatures)
    return a.minDocPosition - b.minDocPosition;
  });

  return sections;
}
