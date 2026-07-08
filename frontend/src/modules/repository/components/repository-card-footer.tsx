"use client";
import { CalendarDays, Eye, GitCompare } from "lucide-react";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardFooter,
} from "@/shared/components/ui/card";
import { AvatarGroup } from "@/shared/components/ui/avatar";
import { Button } from "@/shared/components/ui/button";
import { CourseCodeBadge, StatusBadge } from "@/shared/components/data-display/status-badge";
import { PersonAvatar } from "@/shared/components/branding/person-avatar";
import { cn } from "@/shared/lib/utils";
import { avatarColorMap } from "@/modules/repository/lib/constants";
import type { RepositoryItem } from "@/modules/repository/types/repository";
import { Separator } from "@/shared/components/ui/separator";

type RepositoryCardFooterProps = {
  item: RepositoryItem;
  onView: () => void;
  onCompare: () => void;
};

export function RepositoryCardFooter({
  item,
  onView,
  onCompare,
}: RepositoryCardFooterProps) {
  return (
    <>
      <CardFooter className="flex items-center justify-between gap-2 bg-sidebar border-0 py-0">
        {item.instructors.length > 0 ? (
          <AvatarGroup>
            {item.instructors.map((instructor) => (
              <PersonAvatar
                key={instructor.id}
                size="default"
                initials={instructor.instructorInitials}
                title={instructor.name}
                fallbackClassName={cn(
                  "text-xs font-bold ring-2 ring-card",
                  avatarColorMap[instructor.instructorColor],
                )}
                src={instructor.image}
                name={instructor.name}
              />
            ))}
          </AvatarGroup>
        ) : (
          <PersonAvatar
            initials="NA"
            title="No instructor assigned"
            size="default"
            fallbackClassName="text-xs font-bold ring-2 ring-card bg-muted text-muted-foreground"
          />
        )}
        <StatusBadge status={item.status} />
      </CardFooter>

      <CardFooter className="gap-2">
        <Button
          variant="outline"
          className="flex-1 hover:bg-muted/50 gap-2 text-muted-foreground hover:text-primary"
          onClick={onView}
        >
          <Eye data-icon="inline-start" className="size-4" />
          <span className="text-xs font-semibold">View</span>
        </Button>
        <Button
          variant="outline"
          className="flex-1 hover:bg-muted/50 gap-2 text-muted-foreground hover:text-primary"
          onClick={onCompare}
        >
          <GitCompare data-icon="inline-start" className="size-4" />
          <span className="text-xs font-semibold">Compare</span>
        </Button>
      </CardFooter>
    </>
  );
}