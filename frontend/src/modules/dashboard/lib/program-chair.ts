export type SubmissionProgressTone = {
  progressClassName: string;
  percentageClassName: string;
};

export function getSubmissionProgressTone(
  percentage: number,
): SubmissionProgressTone {
  if (percentage === 100) {
    return {
      progressClassName:
        "[&_[data-slot=progress]]:bg-chart-2/20 [&_[data-slot=progress-indicator]]:bg-chart-2",
      percentageClassName: "text-chart-2",
    };
  }

  if (percentage >= 60) {
    return {
      progressClassName:
        "[&_[data-slot=progress]]:bg-chart-3/20 [&_[data-slot=progress-indicator]]:bg-chart-3",
      percentageClassName: "text-chart-3",
    };
  }

  if (percentage > 0) {
    return {
      progressClassName:
        "[&_[data-slot=progress]]:bg-chart-1/20 [&_[data-slot=progress-indicator]]:bg-chart-1",
      percentageClassName: "text-chart-1",
    };
  }

  return {
    progressClassName:
      "[&_[data-slot=progress]]:bg-destructive/20 [&_[data-slot=progress-indicator]]:bg-destructive",
    percentageClassName: "text-destructive",
  };
}
