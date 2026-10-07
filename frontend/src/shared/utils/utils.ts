import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import type {
  Syllabus,
  SyllabiCard,
} from "@/shared/types/dashboard";
import { toHeaderCase } from "js-convert-case";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function toUiSyllabusStatus(
  status: Syllabus["status"],
): SyllabiCard["status"] {
  const map: Record<Syllabus["status"], SyllabiCard["status"]> = {
    DRAFT: "Draft",
    PENDING: "Pending Review",
    REVISION: "Revision Needed",
    APPROVED: "Approved",
  };
  return map[status];
}

export function getInstructorInitials(name?: string) {
  if (!name) return "NA";
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

export function getOrdinalSuffix(num: number): string {
  const j = num % 10;
  const k = num % 100;

  if (j === 1 && k !== 11) return "st";
  if (j === 2 && k !== 12) return "nd";
  if (j === 3 && k !== 13) return "rd";
  return "th";
}

// Returns academic-year options from (base-2) up to (base+5+extraYears).
// Base = the cycle that started most recently on or before today (August cutover).
export function getDynamicAcademicYear({
  extraYears = 0,
}: { extraYears?: number } = {}) {
  const now = new Date();
  const currentFullYear = now.getFullYear();
  // If we are before August (month 7), we are still in the cycle that started last year
  const baseYear = now.getMonth() < 7 ? currentFullYear - 1 : currentFullYear;

  const from = baseYear - 2;
  const to = baseYear + 5 + Math.max(0, Math.floor(extraYears));

  return Array.from({ length: to - from + 1 }, (_, i) => {
    const start = from + i;
    const end = start + 1;
    let label = "";
    let current = false;
    if (start === baseYear - 1) label = "Previous (Archive)";
    else if (start === baseYear) {
      label = "Current Year";
      current = true;
    } else if (start === baseYear + 1) label = "Upcoming Year";
    return {
      id: `${start % 100}-${end % 100}`, // "25-26"
      full: `${start}-${end}`, // "2025-2026"
      start,
      end,
      label,
      current,
    };
  });
}

export function toSafeHeaderCase(str: string): string {
  const hasConsecutiveUppercase = /[A-Z]{2,}/.test(str);
  const hasSlash = /\//.test(str);

  if (hasConsecutiveUppercase || hasSlash) return str;
  return toHeaderCase(str);
}

/**
 * Determines whether a document section consists solely of a single table.
 */
export function isSingleTableSection(section: {
  variables: unknown[];
  loops: unknown[];
}): boolean {
  return section.variables.length === 0 && section.loops.length === 1;
}

/**
 * Strips common Roman numerals, numbers, and section prefixes from titles
 * (e.g., "IV. ", "Section 2: ", "Part I - ").
 */
function stripSectionPrefix(title: string): string {
  return title
    .replace(/^(?:part|section|module|table)?\s*(?:[ivxlcdm]+|\d+)[\.\:\-\s]*/i, "")
    .trim();
}

/**
 * Checks if a table/loop label is redundant with the enclosing section title.
 * Also returns true if the section has only a single table (as the section title already serves as the table heading).
 */
export function isTableLabelRedundant(
  sectionTitle: string,
  loopLabel: string,
  loopName: string,
  isSingleTable?: boolean
): boolean {
  if (isSingleTable) return true;

  const clean = (str: string) =>
    stripSectionPrefix(str)
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "");

  const cleanHeader = clean(sectionTitle);
  const cleanLabel = clean(loopLabel);
  const cleanName = clean(loopName);

  if (!cleanHeader) return false;

  // Exact match
  if (cleanHeader === cleanLabel || cleanHeader === cleanName) return true;

  // Substring overlap
  if (cleanHeader.length >= 4) {
    if (
      cleanLabel.length >= 4 &&
      (cleanHeader.includes(cleanLabel) || cleanLabel.includes(cleanHeader))
    ) {
      return true;
    }
    if (
      cleanName.length >= 4 &&
      (cleanHeader.includes(cleanName) || cleanName.includes(cleanHeader))
    ) {
      return true;
    }
  }

  return false;
}
