import { CalendarClock } from "lucide-react";

import { getSettings } from "@/modules/settings/data/get-settings";
import { isSyllabusWindowOpen } from "@/modules/settings/utils/is-syllabus-window-open";

/**
 * Minimal one-line submission-deadline indicator for the dashboards: the date
 * only, upcoming or already passed. Renders nothing when no deadline is set,
 * so an unconfigured term adds no chrome.
 */
export async function SubmissionDeadlineNotice() {
  const result = await getSettings();
  if (!result.ok) return null;

  const { syllabusDeadlineAt } = result.data;
  if (!syllabusDeadlineAt) return null;

  const closedAt = new Intl.DateTimeFormat("en-US", {
    dateStyle: "long",
    timeStyle: "short",
  }).format(new Date(syllabusDeadlineAt));

  const closed = !isSyllabusWindowOpen({ syllabusDeadlineAt });

  return (
    <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
      <CalendarClock className="size-3.5 shrink-0" aria-hidden />
      {closed
        ? `Syllabus submission closed on ${closedAt}.`
        : `Syllabus submission closes on ${closedAt}.`}
    </p>
  );
}
