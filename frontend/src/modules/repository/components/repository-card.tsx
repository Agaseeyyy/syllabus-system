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
import { cardItem } from "@/shared/utils/animations";
import { Separator } from "@/shared/components/ui/separator";
import { usePathname, useRouter } from "next/navigation";
import type { RepositoryItem } from "@/modules/repository/types/repository";
import { RepositoryCardActions } from "./repository-card-actions";
import { RepositoryCardFooter } from "./repository-card-footer";

type RepositoryCardProps = {
  item: RepositoryItem;
  candidates: RepositoryItem[];
};

export function RepositoryCard({ item, candidates }: RepositoryCardProps) {
  const router = useRouter();
  const pathname = usePathname();

  const basePrefix = pathname.startsWith("/program-chair")
    ? "/program-chair/repository"
    : "/instructors/repository";

  return (
    <InteractiveCard
      variants={cardItem}
      hoverY={-3}
      hoverScale={1.02}
      hoverBoxShadow="0 8px 24px rgba(0,0,0,0.08)"
    >
      <Card className="h-full">
        {/* ── Header with badge and action menu ── */}
        <CardHeader className="gap-3">
          <CardDescription>
            <CourseCodeBadge code={item.courseCode} color="secondary" />
          </CardDescription>
          <CardAction>
            <RepositoryCardActions
              item={item}
              candidates={candidates}
              basePrefix={basePrefix}
            />
          </CardAction>

          {/* ── Course title ── */}
          <CardTitle
            className="text-base font-medium truncate cursor-help"
            title={item.title}
          >
            {item.title}
          </CardTitle>

          {/* ── Semester ── */}
          <CardDescription className="flex items-center gap-1.5 text-xs">
            <CalendarDays className="size-3 shrink-0" />
            {item.academicYear
              ? `${item.semester}, ${item.academicYear}`
              : item.semester}
          </CardDescription>
        </CardHeader>

        <Separator className="mx-4" />

        {/* ── Footer ── */}
        <RepositoryCardFooter
          item={item}
          onView={() => router.push(`${basePrefix}/${item.id}`)}
        />
      </Card>
    </InteractiveCard>
  );
}