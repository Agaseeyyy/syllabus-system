import { InstructorCourse } from "@/app/instructors/(main)/courses/types";
import { toHeaderCase } from "js-convert-case";

export function hoursByType(classes: InstructorCourse["classes"] | undefined) {
  const out = { lecture: "3", lab: "0", online: "0" };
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
