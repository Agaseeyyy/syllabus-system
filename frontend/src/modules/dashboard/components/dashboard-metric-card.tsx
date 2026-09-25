import type { LucideIcon } from "lucide-react";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shared/components/ui/card";
import { Progress } from "@/shared/components/ui/progress";
import { cn } from "@/shared/utils/utils";

interface DashboardMetricCardProps {
  value: string | number;
  label: string;
  icon: LucideIcon;
  helperText?: string;
  progressValue?: number;
  note?: string;
  cardClassName?: string;
  iconWrapperClassName?: string;
  iconClassName?: string;
  progressClassName?: string;
  noteClassName?: string;
}

export function DashboardMetricCard({
  value,
  label,
  icon: Icon,
  helperText,
  progressValue,
  note,
  cardClassName,
  iconWrapperClassName,
  iconClassName,
  progressClassName,
  noteClassName,
}: DashboardMetricCardProps) {
  return (
    <Card
      className={cn(
        "h-full gap-0 border border-border/70 bg-card/95 py-0",
        cardClassName,
      )}
    >
      <CardHeader className="gap-4 border-b border-border/60 py-5">
        <div className="flex items-start justify-between gap-3">
          <div
            className={cn(
              "flex size-12 items-center justify-center rounded-xl bg-muted/80",
              iconWrapperClassName,
            )}
          >
            <Icon className={cn("size-5 text-foreground", iconClassName)} />
          </div>
        </div>
      </CardHeader>

      <CardContent className="flex flex-1 flex-col gap-3 py-5">
        <div className="flex flex-col gap-1">
          <p className="text-4xl font-bold tracking-tight text-foreground">
            {value}
          </p>
          <CardTitle className="text-sm text-muted-foreground">
            {label}
          </CardTitle>
          {helperText ? (
            <CardDescription className="text-xs">
              {helperText}
            </CardDescription>
          ) : null}
        </div>

        {progressValue != null ? (
          <Progress
            value={progressValue}
            className={cn("h-1.5 [&_[data-slot=progress-indicator]]:bg-primary", progressClassName)}
          />
        ) : null}

        {note ? (
          <p className={cn("text-xs font-medium text-muted-foreground", noteClassName)}>
            {note}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
