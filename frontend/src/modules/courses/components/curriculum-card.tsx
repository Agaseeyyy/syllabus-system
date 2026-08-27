"use client";

import { Eye, Pencil } from "lucide-react";
import type { CurriculumOption } from "@/modules/courses/types/curriculum";
import { Button } from "@/shared/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle, CardDescription } from "@/shared/components/ui/card";
import { StatusBadge } from "@/shared/components/data-display/status-badge";
import { InteractiveCard } from "@/shared/components/feedback/interactive-card";
import { Separator } from "@/shared/components/ui/separator";
import { cardItem } from "@/shared/utils/animations";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from "@/shared/components/ui/context-menu";

type CurriculumCardProps = {
  curriculum: CurriculumOption;
  onView?: (curriculum: CurriculumOption) => void;
};

export function CurriculumCard({ curriculum, onView }: CurriculumCardProps) {
  const courseCount = curriculum._count?.courses ?? 0;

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
        onView?.(curriculum);
      }}
    >
      <Card className="h-fit border-t-4 border-t-chart-2 flex flex-col justify-between">
        <CardHeader className="p-4 pb-2 gap-2">
          <CardDescription className="flex items-center justify-between gap-2">
            <StatusBadge status="Active" />
            <span className="text-xs font-mono text-muted-foreground">
              Program Curriculum
            </span>
          </CardDescription>

          <CardTitle className="text-base font-semibold truncate cursor-help" title={curriculum.name}>
            {curriculum.name}
          </CardTitle>

          {curriculum.program ? (
            <CardDescription className="text-xs truncate">
              Program: {curriculum.program.name}
            </CardDescription>
          ) : null}
        </CardHeader>

        {/* Metrics Inside Card Body */}
        <CardContent className="px-4 py-3 flex flex-col gap-1.5 border-t border-border/40 bg-muted/5">
          <p className="text-xs font-mono uppercase tracking-wider text-muted-foreground font-semibold">
            Associated Mappings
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

        <Separator />

        <CardFooter className="gap-2 p-3 bg-muted/15 border-0">
          <Button
            variant="outline"
            size="sm"
            className="flex-1 hover:bg-muted/50 gap-1.5 text-muted-foreground hover:text-foreground h-8 px-3 rounded-lg border border-border"
            onClick={() => onView?.(curriculum)}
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
        <ContextMenuItem onClick={() => onView(curriculum)}>
          <Pencil className="size-3.5" />
          <span>Edit Curriculum</span>
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
}
