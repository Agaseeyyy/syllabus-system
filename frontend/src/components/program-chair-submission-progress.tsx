import { Progress } from "@/components/ui/progress";
import { getSubmissionProgressTone } from "@/lib/program-chair";
import { cn } from "@/lib/utils";

type ProgramChairSubmissionProgressProps = {
  completed: number;
  total: number;
  percentage: number;
  className?: string;
  progressClassName?: string;
};

export function ProgramChairSubmissionProgress({
  completed,
  total,
  percentage,
  className,
  progressClassName,
}: ProgramChairSubmissionProgressProps) {
  const tone = getSubmissionProgressTone(percentage);

  return (
    <div className={cn("flex min-w-44 flex-col gap-2", className)}>
      <div className="flex items-center justify-between gap-3 text-xs">
        <span className="font-medium text-muted-foreground">
          {completed}/{total} Completed
        </span>
        <span
          className={cn(
            "font-semibold tabular-nums",
            tone.percentageClassName,
          )}
        >
          {percentage}%
        </span>
      </div>
      <div className={tone.progressClassName}>
        <Progress value={percentage} className={cn("h-2", progressClassName)} />
      </div>
    </div>
  );
}
