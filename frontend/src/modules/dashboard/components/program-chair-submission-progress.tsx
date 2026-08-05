import { ProgressSummary } from "@/shared/components/data-display/progress-summary";
import { getSubmissionProgressTone } from "@/shared/utils/program-chair";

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
