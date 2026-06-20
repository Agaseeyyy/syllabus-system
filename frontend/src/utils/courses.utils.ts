import { InstructorCourse } from "@/app/instructors/(main)/courses/types";
import { toHeaderCase } from "js-convert-case";

export function hoursByType(classes: InstructorCourse["classes"] | undefined) {
  const out = { lecture: "2", lab: "3", online: "0" };
  if (!classes?.length) return out;
  for (const c of classes) {
    const t = c.type.toUpperCase();
    if (t === "LECTURE") out.lecture = String(c.hours);
    if (t === "LAB") out.lab = String(c.hours);
    if (t === "ONLINE") out.online = String(c.hours);
  }
  return out;
}

export function formatClassSummary(
  classes: InstructorCourse["classes"],
): string {
  if (!classes.length) return "—";
  return classes.map((c) => `${toHeaderCase(c.type)} ${c.hours}hrs`).join(", ");
}

export function formatProgramIds(
  programs: InstructorCourse["programs"],
): string {
  if (!programs.length) return "—";
  return programs.map((p) => p.id).join(", ");
}

/** Maps lowercase course code → canonical code from catalog (first match wins). */
function prerequisiteCodeLookup(
  catalog: { courseCode: string }[],
): Map<string, string> {
  const map = new Map<string, string>();
  for (const row of catalog) {
    const key = row.courseCode.trim().toLowerCase();
    if (!map.has(key)) map.set(key, row.courseCode.trim());
  }
  return map;
}

/**
 * Parses a comma-separated prerequisite string using catalog codes (case-insensitive).
 * Preserves first-seen order and drops tokens that do not match any catalog code.
 */
export function parsePrerequisiteCourseCodes(
  raw: string | null | undefined,
  catalog: { courseCode: string }[],
): string[] {
  const lookup = prerequisiteCodeLookup(catalog);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const token of (raw ?? "").split(",")) {
    const t = token.trim();
    if (!t) continue;
    const canonical = lookup.get(t.toLowerCase());
    if (!canonical || seen.has(canonical)) continue;
    seen.add(canonical);
    out.push(canonical);
  }
  return out;
}
