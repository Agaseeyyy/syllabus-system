"use client";

import type { ReactNode } from "react";

import { InteractiveCard } from "@/shared/components/feedback/interactive-card";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shared/components/ui/card";
import { cn } from "@/shared/lib/utils";

interface ProgramChairDashboardCardProps {
  title: string;
  description?: string;
  action?: ReactNode;
  children: ReactNode;
  cardClassName?: string;
  contentClassName?: string;
  hoverY?: number;
  hoverScale?: number;
}

export function ProgramChairDashboardCard({
  title,
  description,
  action,
  children,
  cardClassName,
  contentClassName,
  hoverY = -2,
  hoverScale = 1.005,
}: ProgramChairDashboardCardProps) {
  return (
    <InteractiveCard hoverY={hoverY} hoverScale={hoverScale}>
      <Card className={cn("flex h-full flex-col", cardClassName)}>
        <CardHeader>
          <CardTitle className="text-base font-semibold text-foreground">
            {title}
          </CardTitle>
          {description ? (
            <CardDescription className="text-xs text-muted-foreground">
              {description}
            </CardDescription>
          ) : null}
          {action ? <CardAction>{action}</CardAction> : null}
        </CardHeader>
        <CardContent className={contentClassName}>{children}</CardContent>
      </Card>
    </InteractiveCard>
  );
}
