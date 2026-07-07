import type { LucideIcon } from "lucide-react";

import { Badge } from "@/shared/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shared/components/ui/card";
import { Progress } from "@/shared/components/ui/progress";
import { cn } from "@/shared/lib/utils";

interface DashboardMetricCardProps {
  value: string | number;
  label: string;
  icon: LucideIcon;
  status?: string;
  helperText?: string;
  progressValue?: number;
  note?: string;
  cardClassName?: string;
  iconWrapperClassName?: string;
  iconClassName?: string;
  statusClassName?: string;
  progressClassName?: string;
  noteClassName?: string;
}

export function DashboardMetricCard({
  value,
  label,
  icon: Icon,
  status,
  helperText,
  progressValue,
  note,
  cardClassName,
  iconWrapperClassName,
  iconClassName,
  statusClassName,
  progressClassName,
  noteClassName,
}: DashboardMetricCardProps) {
  return (
    <Card
      className={cn(
        "h-full gap-0 border border-border/70 bg-card/95 py-0 shadow-sm",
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

          {status ? (
            <Badge
              variant="outline"
              className={cn(
                "rounded-full border-border/70 bg-secondary/70 px-3 py-1 text-xs font-semibold text-secondary-foreground",
                statusClassName,
              )}
            >
              {status}
            </Badge>
          ) : null}
        </div>
      </CardHeader>

      <CardContent className="flex flex-1 flex-col gap-3 py-5">
        <div className="flex flex-col gap-1">
          <p className="text-4xl font-bold tracking-tight text-foreground">
            {value}
          </p>
          <CardTitle className="text-sm font-medium text-muted-foreground">
            {label}
          </CardTitle>
          {helperText ? (
            <CardDescription className="text-xs text-muted-foreground">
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
