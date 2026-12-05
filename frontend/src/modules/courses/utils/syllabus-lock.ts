import type { SyllabusLock } from "@/modules/courses/types/program-plan";

export function getSyllabusLockReason(lock?: SyllabusLock | null) {
  if (!lock) return "";

  return lock.status === "APPROVED"
    ? "This course has an approved syllabus. Editing is locked."
    : "This course has a syllabus under review. Editing is locked.";
}
