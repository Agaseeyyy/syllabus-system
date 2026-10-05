import type { Settings } from "../types/settings";

// The window is open when no deadline is set or the deadline is still in
// the future. Mirrors settings.service.js#assertSyllabusWindowOpen.
export function isSyllabusWindowOpen(settings: Pick<Settings, "syllabusDeadlineAt">): boolean {
  if (!settings.syllabusDeadlineAt) return true;
  const deadline = new Date(settings.syllabusDeadlineAt).getTime();
  if (Number.isNaN(deadline)) return true;
  return deadline > Date.now();
}
