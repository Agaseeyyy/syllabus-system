import type { ElementType, ReactNode } from "react";

import { Card, CardContent } from "@/shared/components/ui/card";
import { cn } from "@/shared/utils/utils";

interface StatCardProps {
  value: ReactNode;
  label: string;
  icon: ElementType;
  cardClassName?: string;
  iconContainerClassName?: string;
  iconClassName?: string;
  valueClassName?: string;
  labelClassName?: string;
}

export function StatCard({
  value,
  label,
  icon: Icon,
  cardClassName,
  iconContainerClassName,
  iconClassName,
  valueClassName,
  labelClassName,
}: StatCardProps) {
  return (
    <Card className={cardClassName}>
      <CardContent>
        <div className="flex items-center gap-4 py-6">
          <div
            className={cn(
              "flex size-12 shrink-0 items-center justify-center rounded-xl",
              iconContainerClassName,
            )}
          >
            <Icon className={cn("size-6", iconClassName)} />
          </div>
          <div>
            <p
              className={cn(
                "text-3xl leading-none font-bold tabular-nums text-foreground",
                valueClassName,
              )}
            >
              {value}
            </p>
            <p className={cn("mt-1 text-sm text-muted-foreground", labelClassName)}>
              {label}
            </p>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
