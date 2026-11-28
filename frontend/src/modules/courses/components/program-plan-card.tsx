"use client";

import { Eye, Pencil } from "lucide-react";
import type { ProgramPlanOption } from "@/modules/courses/types/program-plan";
import { Button } from "@/shared/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle, CardDescription } from "@/shared/components/ui/card";
import { StatusBadge } from "@/shared/components/data-display/status-badge";
import { InteractiveCard } from "@/shared/components/feedback/interactive-card";
import { cardItem } from "@/shared/utils/animations";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from "@/shared/components/ui/context-menu";

type ProgramPlanCardProps = {
  programPlan: ProgramPlanOption;
  onView?: (programPlan: ProgramPlanOption) => void;
};

export function ProgramPlanCard({ programPlan, onView }: ProgramPlanCardProps) {
  const courseCount = programPlan._count?.programCourses ?? 0;

  const cardNode = (
    <InteractiveCard
      variants={cardItem}
      hoverY={-3}
      hoverScale={1.02}
      hoverBoxShadow="0 8px 24px rgba(0,0,0,0.08)"
      className={onView ? "cursor-pointer select-none" : undefined}
      onClick={(e) => {
        const target = e.target as HTMLElement;
        if (target.closest("button, a")) return;
        onView?.(programPlan);
      }}
    >
      <Card className="h-fit">
        <CardHeader>
          <CardDescription className="flex items-center justify-between">
            <StatusBadge status="Active" />
            <span className="text-xs font-mono text-muted-foreground">
              Course load
            </span>
          </CardDescription>

          <CardTitle className="cursor-help" title={programPlan.name}>
            {programPlan.name}
          </CardTitle>

          {programPlan.program ? (
            <CardDescription>
              Program: {programPlan.program.name}
            </CardDescription>
          ) : null}
        </CardHeader>

        {/* Metrics Inside Card Body */}
        <CardContent>
          <p className="text-xs font-mono uppercase tracking-wider text-muted-foreground font-semibold">
            Courses mapped
          </p>
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-bold tracking-tight text-foreground font-sans">
              {courseCount}
            </span>
            <span className="text-xs text-muted-foreground font-medium">
              {courseCount === 1 ? "course mapped" : "courses mapped"}
            </span>
          </div>
        </CardContent>

        <CardFooter>
          <Button
            variant="muted"
            size="sm"
            className="flex-1 h-8"
            onClick={() => onView?.(programPlan)}
          >
            <Eye className="size-3.5" />
            <span className="text-xs font-semibold">View</span>
          </Button>
        </CardFooter>
      </Card>
    </InteractiveCard>
  );

  if (!onView) {
    return cardNode;
  }

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        {cardNode}
      </ContextMenuTrigger>
      <ContextMenuContent className="w-44">
        <ContextMenuItem onClick={() => onView(programPlan)}>
          <Pencil className="size-3.5" />
          <span>Edit program plan</span>
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
}
