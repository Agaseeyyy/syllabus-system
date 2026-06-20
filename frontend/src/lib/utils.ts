import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import type {
  Syllabus,
  SyllabiCard,
} from "@/app/instructors/(main)/dashboard/types";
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

export function getDynamicAcademicYear() {
  const now = new Date();
  const currentFullYear = now.getFullYear();
  // If we are before August (month 7), we are still in the cycle that started last year
  const baseYear = now.getMonth() < 7 ? currentFullYear - 1 : currentFullYear;

  const generateYear = (start: number) => {
    const end = start + 1;
    const id = `${start % 100}-${end % 100}`; // Returns "25-26"
    const full = `${start}-${end}`; // Returns "2025-2026"
    return { id, full, start, end };
  };

  return [
    {
      ...generateYear(baseYear - 1),
      label: "Previous (Archive)",
      current: false,
    },
    { ...generateYear(baseYear), label: "Current Year", current: true },
    { ...generateYear(baseYear + 1), label: "Upcoming Year", current: false },
  ];
}

export function toSafeHeaderCase(str: string): string {
  const hasConsecutiveUppercase = /[A-Z]{2,}/.test(str);
  const hasSlash = /\//.test(str);

  if (hasConsecutiveUppercase || hasSlash) return str;
  return toHeaderCase(str);
}
