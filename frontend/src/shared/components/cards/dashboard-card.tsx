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
import { cn } from "@/shared/utils/utils";

interface DashboardCardProps {
  title: ReactNode;
  description?: string;
  action?: ReactNode;
  children: ReactNode;
  cardClassName?: string;
  contentClassName?: string;
  size?: "default" | "sm";
  hoverY?: number;
  hoverScale?: number;
}

export function DashboardCard({
  title,
  description,
  action,
  children,
  cardClassName,
  contentClassName,
  size = "default",
  hoverY = -2,
  hoverScale = 1.005,
}: DashboardCardProps) {
  return (
    <InteractiveCard hoverY={hoverY} hoverScale={hoverScale}>
      <Card size={size} className={cn("flex h-full flex-col", cardClassName)}>
        <CardHeader>
          <CardTitle className={size === "sm" ? "text-sm font-semibold text-foreground" : "text-base font-semibold text-foreground"}>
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
