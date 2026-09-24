import { GitCompareIcon } from "lucide-react";

import { cn } from "@/shared/utils/utils";
import type { CompareCandidate } from "./repository-compare-dialog";

export function CompareCandidateCard({
  item,
  selected,
  isSameCourse,
  onSelect,
}: {
  item: CompareCandidate;
  selected: boolean;
  isSameCourse: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className={cn(
        "group rounded-lg border bg-card p-3.5 text-left transition-colors hover:border-primary/40 hover:bg-muted/50 relative",
        selected && "border-primary bg-primary/5 ring-1 ring-primary",
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
          <GitCompareIcon className="size-3.5 text-muted-foreground" />
          {item.courseCode ?? "Syllabus"}
        </div>
        {isSameCourse && (
          <span className="text-[10px] bg-primary/10 text-primary font-medium px-1.5 py-0.5 rounded">
            Same Course
          </span>
        )}
      </div>
      <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
        {item.title ?? "Untitled syllabus"}
      </p>
      <p className="mt-2.5 text-[11px] text-muted-foreground/80">
        {item.academicYear ?? "No academic year"} ·{" "}
        {item.semester ?? "No semester"}
      </p>
    </button>
  );
}
