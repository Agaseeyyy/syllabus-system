import { Badge } from "@/shared/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shared/components/ui/card";
import { CourseCodeBadge } from "@/shared/components/data-display/status-badge";
import type { CourseLoadHistoryRow } from "@/modules/courses/types/course-load-history";
import { getOrdinalSuffix } from "@/shared/utils/utils";

type Props = {
  row: CourseLoadHistoryRow;
  showProgram?: boolean;
};

/** Read-only counterpart of the current load card. */
export function CourseLoadHistoryCard({ row, showProgram = true }: Props) {
  const years =
    row.yearLevel.length > 0
      ? row.yearLevel
          .map((year) => `${year}${getOrdinalSuffix(year)} Year`)
          .join(", ")
      : "Year level not set";
  const visibleInstructors = row.instructors.slice(0, 3);
  const extraInstructors = row.instructors.length - visibleInstructors.length;

  return (
    <Card className="h-fit">
      <CardHeader>
        <CardDescription className="min-w-0">
          <div className="flex items-center justify-between gap-2">
            {showProgram ? (
              <span className="min-w-0 truncate" title={row.programName}>
                {row.programName}
              </span>
            ) : (
              <span>Course load</span>
            )}
            <Badge variant="muted" size="sm">
              Historical
            </Badge>
          </div>
        </CardDescription>

        <CardTitle title={row.courseTitle} className="min-w-0">
          <div className="flex min-w-0 items-center gap-2">
            <CourseCodeBadge code={row.courseCode} />
            <span className="min-w-0 flex-1 truncate">{row.courseTitle}</span>
          </div>
        </CardTitle>

        <CardDescription>{years}</CardDescription>
      </CardHeader>

      <CardContent>
        <p className="text-xs font-mono uppercase tracking-wider text-muted-foreground font-semibold">
          Instructors
        </p>
        <div className="flex flex-wrap gap-1">
          {visibleInstructors.length === 0 ? (
            <span className="text-muted-foreground text-xs italic">
              Unassigned
            </span>
          ) : (
            visibleInstructors.map((instructor) => (
              <Badge key={instructor.id} variant="muted" size="sm">
                {instructor.name}
              </Badge>
            ))
          )}
          {extraInstructors > 0 ? (
            <Badge variant="outline" mono size="sm" dashed>
              +{extraInstructors} more
            </Badge>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}
