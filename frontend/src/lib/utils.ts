import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import type {
  Syllabus,
  SyllabiCard,
} from "@/app/instructors/(main)/dashboard/types";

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
