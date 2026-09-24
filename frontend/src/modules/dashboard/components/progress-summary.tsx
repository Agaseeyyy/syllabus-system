import type { ReactNode } from "react";

import { Progress } from "@/shared/components/ui/progress";
import { cn } from "@/shared/utils/utils";

interface ProgressSummaryProps {
  value: number;
  label: ReactNode;
  valueClassName?: string;
  progressClassName?: string;
  progressBarClassName?: string;
  className?: string;
}

export function ProgressSummary({
  value,
  label,
  valueClassName,
  progressClassName,
  progressBarClassName,
  className,
}: ProgressSummaryProps) {
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <div className="flex items-center gap-2 text-xs">
        <div className="min-w-0 text-muted-foreground">{label}</div>
        <span className={cn("ml-auto font-medium", valueClassName)}>
          {value}%
        </span>
      </div>
      <div className={progressClassName}>
        <Progress value={value} className={cn("h-2", progressBarClassName)} />
      </div>
    </div>
  );
}
