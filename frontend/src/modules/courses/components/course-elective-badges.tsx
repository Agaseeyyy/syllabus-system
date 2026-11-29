import type { ElectiveCourseInfo } from "@/modules/courses/utils/elective";
import { Badge } from "@/shared/components/ui/badge";

/** Compact marker beside a course code: this course is part of the elective plan. */
export function ElectiveBadge() {
  return (
    <Badge variant="outline" size="xs" semibold>
      Elective
    </Badge>
  );
}

/** The short elective line shown in the load cell and card body. */
export function ElectiveLoadStatus({ info }: { info?: ElectiveCourseInfo }) {
  if (!info) return null;

  if (info.isMappedTarget) {
    return (
      <Badge variant="outline" tint="primary" size="sm">
        Elective slot{" "}
        <span className="font-mono font-semibold">{info.slotCode}</span>
      </Badge>
    );
  }

  if (info.mappedCourseCode) {
    return (
      <Badge variant="soft" size="sm" title={info.mappedCourseTitle}>
        Mapped to{" "}
        <span className="font-mono font-semibold">{info.mappedCourseCode}</span>
      </Badge>
    );
  }

  return (
    <Badge variant="muted" size="sm" dashed>
      Elective slot · not mapped
    </Badge>
  );
}
