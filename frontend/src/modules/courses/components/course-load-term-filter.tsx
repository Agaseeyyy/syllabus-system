"use client";

import { useRouter } from "next/navigation";

import type { CourseLoadHistoryPeriod } from "@/modules/courses/types/course-load-history";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import { buildQueueHref } from "@/shared/lib/queue-href";

type Props = {
  basePath: string;
  periods: CourseLoadHistoryPeriod[];
  academicYear: string;
  semester: string;
  /** Keep the current program filter when switching terms. */
  programId?: string;
};

/**
 * One term filter for the whole page. "Current" reads the live plan; a past
 * term reads its snapshot. Page and search reset on a term change so results
 * cannot leak across terms.
 */
export function CourseLoadTermFilter({
  basePath,
  periods,
  academicYear,
  semester,
  programId,
}: Props) {
  const router = useRouter();
  const value = academicYear && semester ? `${academicYear}|${semester}` : "current";
  const program = programId ? { programId } : {};

  function handleChange(next: string) {
    if (next === "current") {
      router.push(buildQueueHref(basePath, program));
      return;
    }
    const [year, term] = next.split("|");
    router.push(
      buildQueueHref(basePath, {
        ...program,
        academicYear: year,
        semester: term,
      }),
    );
  }

  return (
    <Select value={value} onValueChange={handleChange}>
      <SelectTrigger className="w-full sm:w-56">
        <SelectValue placeholder="Current load" />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="current">Current load</SelectItem>
        {periods.map((period) => (
          <SelectItem
            key={`${period.academicYear}|${period.semester}`}
            value={`${period.academicYear}|${period.semester}`}
          >
            {period.academicYear} · {period.semester}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
