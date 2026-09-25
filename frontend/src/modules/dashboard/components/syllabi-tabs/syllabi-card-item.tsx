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
import { ActionMenu } from "@/shared/components/ui/action-menu";
import { InteractiveCard } from "@/shared/components/feedback/interactive-card";
import { ProgressSummary } from "@/modules/dashboard/components/progress-summary";
import Link from "next/link";

import type { SyllabiCard } from "@/shared/types/dashboard";
import { completionColorMap, progressColorMap } from "@/modules/dashboard/lib/dashboard-colors";
import { useSyllabiMenuItems } from "@/modules/dashboard/hooks/use-syllabi-menu-items";

function getCardAction(status: SyllabiCard["status"], id: string): { label: string; href: string } {
  switch (status) {
    case "Draft":
      return { label: "Continue", href: `/instructors/syllabi-list/${id}?mode=edit` };
    case "Pending Review":
    case "Approved":
      return { label: "View", href: `/instructors/syllabi-list/${id}` };
    case "Revision Needed":
      return { label: "Revise", href: `/instructors/syllabi-list/${id}?mode=edit` };
  }
}

export function SyllabiCardItem({ card }: { card: SyllabiCard }) {
  const action = getCardAction(card.status, card.id);
  const menuItems = useSyllabiMenuItems(card.status, card.id);

  return (
    <InteractiveCard>
      <Card size="sm" className="@container/card h-full">
        <CardHeader>
          <CardDescription>
            <CourseCodeBadge code={card.courseCode} color="secondary" />
          </CardDescription>
          <CardAction>
            <ActionMenu items={menuItems} triggerClassName="-mr-1" />
          </CardAction>
          <CardTitle title={card.title} className="cursor-help">
            {card.title}
          </CardTitle>
          <CardDescription>{card.updatedAt}</CardDescription>
        </CardHeader>

        <CardContent>
          <ProgressSummary
            value={card.completion}
            label={<span className="text-foreground">Completion</span>}
            valueClassName={completionColorMap[card.color]}
            progressClassName={progressColorMap[card.color]}
          />
        </CardContent>

        <CardFooter className="justify-between">
          <StatusBadge status={card.status} />
          <Button variant="quiet" asChild>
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
