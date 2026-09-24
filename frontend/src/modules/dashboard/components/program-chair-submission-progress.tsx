import { ProgressSummary } from "@/modules/dashboard/components/progress-summary";
import { getSubmissionProgressTone } from "@/modules/dashboard/lib/program-chair";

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
    <ProgressSummary
      value={percentage}
      label={
        <span className="font-medium text-muted-foreground">
          {completed}/{total} Completed
        </span>
      }
      className={className}
      valueClassName={tone.percentageClassName}
      progressClassName={tone.progressClassName}
      progressBarClassName={progressClassName}
    />
  );
}
