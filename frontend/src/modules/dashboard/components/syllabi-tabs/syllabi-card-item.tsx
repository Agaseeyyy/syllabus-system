"use client";

import { ArrowRightIcon } from "lucide-react";
import {
  Card,
  CardHeader,
  CardDescription,
  CardTitle,
  CardAction,
  CardFooter,
  CardContent,
} from "@/shared/components/ui/card";
import { Button } from "@/shared/components/ui/button";
import { StatusBadge, CourseCodeBadge } from "@/shared/components/data-display/status-badge";
import { ActionMenu } from "@/shared/components/misc/action-menu";
import { InteractiveCard } from "@/shared/components/feedback/interactive-card";
import { ProgressSummary } from "@/shared/components/data-display/progress-summary";
import { cardItem } from "@/shared/lib/animations";
import Link from "next/link";

import type { SyllabiCard } from "@/shared/types/dashboard";
import { completionColorMap, progressColorMap } from "@/shared/lib/dashboard-colors";
import { useSyllabiMenuItems } from "../../hooks/use-syllabi-menu-items";

function getCardAction(
  status: SyllabiCard["status"],
  id: string,
): { label: string; href: string } {
  switch (status) {
    case "Draft":
      return { label: "Continue", href: `/instructors/syllabi-list/${id}` };
    case "Pending Review":
      return { label: "View Details", href: `/instructors/syllabi-list/${id}` };
    case "Approved":
      return { label: "Download PDF", href: "/syllabi-list" };
    case "Revision Needed":
      return { label: "Revise", href: `/instructors/draft-syllabus/${id}` };
  }
}

export function SyllabiCardItem({ card }: { card: SyllabiCard }) {
  const action = getCardAction(card.status, card.id);
  const menuItems = useSyllabiMenuItems(card.status, card.id);

  return (
    <InteractiveCard variants={cardItem}>
      <Card className="@container/card py-3 gap-5 h-full">
        <CardHeader>
          <CardDescription>
            <CourseCodeBadge code={card.courseCode} color={card.color} />
          </CardDescription>
          <CardAction>
            <ActionMenu items={menuItems} triggerClassName="size-6 -mr-1" />
          </CardAction>
          <CardTitle
            title={card.title}
            className="text-base font-semibold tabular-nums fluid-md truncate cursor-help"
          >
            {card.title}
          </CardTitle>
          <CardDescription className="text-muted-foreground text-xs">
            {card.updatedAt}
          </CardDescription>
        </CardHeader>

        <CardContent className="text-xs">
          <ProgressSummary
            value={card.completion}
            label={<span className="text-foreground">Completion</span>}
            valueClassName={completionColorMap[card.color]}
            progressClassName={progressColorMap[card.color]}
          />
        </CardContent>

        <CardFooter className="flex-row items-center justify-between text-sm">
          <StatusBadge status={card.status} />
          <Button
            variant="ghost"
            className="font-semibold text-muted-foreground hover:text-primary"
            asChild
          >
            <Link href={action.href}>
              {action.label}
              {card.status === "Draft" && (
                <ArrowRightIcon data-icon="inline-end" className="size-3" />
              )}
            </Link>
          </Button>
        </CardFooter>
      </Card>
    </InteractiveCard>
  );
}
