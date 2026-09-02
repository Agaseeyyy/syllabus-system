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
  outlineIndex: number | null;
  minDocPosition: number;
};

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
 * Extracts a numeric document position from block metadata (e.g. `p_12` -> 12, `tbl_3` -> 3, or `position`).
 */
function extractDocPosition(source: unknown, fallbackIndex: number): number {
  if (!source || typeof source !== "object") return fallbackIndex * 100;
  const src = source as {
    position?: number;
    blockId?: string;
    tableBlockId?: string;
    order?: number;
  };

  if (typeof src.position === "number") return src.position;
  if (typeof src.order === "number") return src.order;

  const id = src.blockId || src.tableBlockId;
  if (typeof id === "string") {
    const match = id.match(/(?:p|tbl)_(\d+)/i);
    if (match) {
      const num = parseInt(match[1], 10);
      if (!isNaN(num)) return num * 10;
    }
  }

  return fallbackIndex * 100;
}

/**
 * Normalizes and groups all variables and loops into true document sections
 * in natural template document order.
 */
export function buildTemplateDocumentSections(
  structure: TemplateStructure,
  lockedFields: LockedFieldsState,
): TemplateDocumentSection[] {
  const sections: TemplateDocumentSection[] = [];
  const sectionMap = new Map<string, TemplateDocumentSection>();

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
    const docPos = extractDocPosition(variable.source, idx);
    const section = getOrCreateSection(sectionTitle, "sec-vars", docPos);
    section.variables.push(variable);
    section.totalCount += 1;
    if (variable.locked) {
      section.lockedCount += 1;
    }
  });

  // 2. Group loops by sectionTitle or table name
  const seenTables = new Map<string, TemplateDocumentSection>();

  (structure.loops ?? []).forEach((loop, idx) => {
    const sectionTitle =
      (loop.source as { sectionTitle?: string })?.sectionTitle ||
      loop.label ||
      toHeaderCase(loop.name || "Table Section");

    const tableBlockId = (loop.source as { tableBlockId?: string })
      ?.tableBlockId;
    const docPos = extractDocPosition(loop.source, idx + 100);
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
        section.totalCount += 1;
        if (field.locked) {
          section.lockedCount += 1;
        }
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

    // B. If one has an outline index and one doesn't
    if (a.outlineIndex !== null && b.outlineIndex === null) {
      // If b appears earlier in the document than a (e.g. Title Page), b comes first
      return a.minDocPosition < b.minDocPosition ? -1 : 1;
    }
    if (a.outlineIndex === null && b.outlineIndex !== null) {
      return a.minDocPosition < b.minDocPosition ? -1 : 1;
    }

    // C. Natural document position fallback
    return a.minDocPosition - b.minDocPosition;
  });

  return sections;
}
