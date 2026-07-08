"use client";

import { CalendarDays } from "lucide-react";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardAction,
} from "@/shared/components/ui/card";
import { CourseCodeBadge } from "@/shared/components/data-display/status-badge";
import { InteractiveCard } from "@/shared/components/feedback/interactive-card";
import { cn } from "@/shared/lib/utils";
import { cardItem } from "@/shared/lib/animations";
import { Separator } from "@/shared/components/ui/separator";
import { useRouter } from "next/navigation";
import type { RepositoryItem } from "@/modules/repository/types/repository";
import { RepositoryCardActions } from "./repository-card-actions";
import { RepositoryCardFooter } from "./repository-card-footer";

type RepositoryCardProps = {
  item: RepositoryItem;
  candidates: RepositoryItem[];
};

export function RepositoryCard({ item, candidates }: RepositoryCardProps) {
  const router = useRouter();

  return (
    <InteractiveCard
      variants={cardItem}
      hoverY={-3}
      hoverScale={1.02}
      hoverBoxShadow="0 8px 24px rgba(0,0,0,0.08)"
    >
      <Card
        className={cn(
          "h-full border-t-8 ",
          item.status === "Deprecated"
            ? "border-t-destructive"
            : "border-t-chart-3",
        )}
      >
        {/* ── Header with badge and action menu ── */}
        <CardHeader className="gap-3">
          <CardDescription>
            <CourseCodeBadge
              code={item.courseCode}
              color={item.status === "Deprecated" ? "destructive" : "chart-3"}
            />
          </CardDescription>
          <CardAction>
            <RepositoryCardActions item={item} candidates={candidates} />
          </CardAction>

          {/* ── Course title ── */}
          <CardTitle
            className="text-base font-semibold truncate cursor-help"
            title={item.title}
          >
            {item.title}
          </CardTitle>

          {/* ── Semester ── */}
          <CardDescription className="flex items-center gap-1.5 text-xs">
            <CalendarDays className="size-3 shrink-0" />
            {item.semester}, {item.academicYear}
          </CardDescription>
        </CardHeader>

        <Separator className="mx-4" />

        {/* ── Footer ── */}
        <RepositoryCardFooter
          item={item}
          onView={() => router.push(`/instructors/repository/${item.id}`)}
          onCompare={() => {}}
        />
      </Card>
    </InteractiveCard>
  );
}