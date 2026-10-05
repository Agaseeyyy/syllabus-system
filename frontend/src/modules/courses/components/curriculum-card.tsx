"use client";

import { Eye, Pencil } from "lucide-react";
import type { CurriculumOption } from "@/modules/courses/types/curriculum";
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
import { ApproveButton } from "./approve-button";

type CurriculumCardProps = {
  curriculum: CurriculumOption;
  onView?: (curriculum: CurriculumOption) => void;
  /** PC/ADMIN viewers get an Approve action while the curriculum is pending. */
  canApprove?: boolean;
};

export function CurriculumCard({ curriculum, onView, canApprove }: CurriculumCardProps) {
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
      <Card className="h-fit">
        <CardHeader>
          <CardDescription className="flex items-center justify-between">
            {curriculum.status === "PENDING" ? (
              <StatusBadge status="Pending Review" />
            ) : (
              <StatusBadge status="Active" />
            )}
            <span className="text-xs font-mono text-muted-foreground">
              Program Curriculum
            </span>
          </CardDescription>

          <CardTitle className="cursor-help" title={curriculum.name}>
            {curriculum.name}
          </CardTitle>

          {curriculum.program ? (
            <CardDescription>
              Program: {curriculum.program.name}
            </CardDescription>
          ) : null}
        </CardHeader>

        {/* Metrics Inside Card Body */}
        <CardContent>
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

        <CardFooter className="gap-2">
          {canApprove && curriculum.status === "PENDING" ? (
            <ApproveButton
              kind="curriculum"
              id={curriculum.id}
              label={curriculum.name}
            />
          ) : null}
          <Button
            variant="muted"
            size="sm"
            className="flex-1 h-8"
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
