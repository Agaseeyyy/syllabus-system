import { normalizeSemesterValue } from "@/modules/courses/lib/schemas";

/** Term order inside one academic year. Mirrors the backend rule in shared/utils/academic-term.js. */
export const SEMESTER_ORDER = ["1st Semester", "2nd Semester", "Summer"];

export type PlacementTermStatus = "open" | "upcoming" | "closed" | "unknown";

/**
 * Compares a curriculum placement's semester with the active semester.
 * "unknown" covers an unconfigured or unrecognized term, so no card is blocked
 * because the settings row cannot be read.
 */
export function getPlacementTermStatus(
  placementSemester: string,
  activeSemester: string,
): PlacementTermStatus {
  const placementIndex = SEMESTER_ORDER.indexOf(normalizeSemesterValue(placementSemester));
  const activeIndex = SEMESTER_ORDER.indexOf(normalizeSemesterValue(activeSemester));

  if (placementIndex === -1 || activeIndex === -1) return "unknown";
  if (placementIndex === activeIndex) return "open";
  return placementIndex > activeIndex ? "upcoming" : "closed";
}

/** Whether a syllabus may be created for the placement in the active term. */
export function canCreateSyllabusForPlacement(
  placementSemester: string | null | undefined,
  activeSemester: string | null | undefined,
) {
  const status = getPlacementTermStatus(placementSemester ?? "", activeSemester ?? "");
  return status === "open" || status === "unknown";
}

/** Reason the create action is unavailable. Empty for an allowed placement. */
export function getPlacementTermLabel(
  placementSemester: string | null | undefined,
  activeSemester: string | null | undefined,
) {
  const status = getPlacementTermStatus(placementSemester ?? "", activeSemester ?? "");
  const semester = normalizeSemesterValue(placementSemester ?? "");

  if (status === "upcoming") return `Opens in ${semester}`;
  if (status === "closed") return `${semester} has ended`;
  return "";
}
