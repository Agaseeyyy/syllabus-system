"use ";
import { CalendarDays, Eye, GitCompare, FileEdit, Trash2 } from "lucide-react";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardAction,
  CardFooter,
} from "@/shared/components/ui/card";
import { AvatarGroup } from "@/shared/components/ui/avatar";
import { Button } from "@/shared/components/ui/button";
import { CourseCodeBadge, StatusBadge } from "@/shared/components/data-display/status-badge";
import { ActionMenu } from "@/shared/components/misc/action-menu";
import { InteractiveCard } from "@/shared/components/feedback/interactive-card";
import { PersonAvatar } from "@/shared/components/branding/person-avatar";
import { cn } from "@/shared/lib/utils";
import type { RepositoryItem } from "@/modules/repository/types";
import type { ActionMenuItem } from "@/shared/components/misc/action-menu";
import { cardItem } from "@/shared/lib/animations";
import { Separator } from "@/shared/components/ui/separator";
import { useRouter } from "next/navigation";
import { useActionState, useMemo, useState } from "react";
import { RepositoryCompareDialog } from "@/shared/components/misc/repository-compare-dialog";
import { deleteRepository } from "@/modules/repository/actions/repository.action";
import { useActionFeedback } from "@/shared/hooks/use-action-feedback";
import { ConfirmDeleteDialog } from "@/shared/components/feedback/confirm-delete-dialog";

// ─── Instructor avatar color map ──────────────────────────────────────────────

const avatarColorMap: Record<
  RepositoryItem["instructors"][number]["instructorColor"],
  string
> = {
  primary: "bg-primary text-primary-foreground",
  "chart-2": "bg-chart-2 text-foreground",
  "chart-3": "bg-chart-3 text-foreground",
  "chart-4": "bg-chart-4 text-foreground",
};

// ─── Props ────────────────────────────────────────────────────────────────────

type RepositoryCardProps = {
  item: RepositoryItem;
  candidates: RepositoryItem[];
};

// ─── Component ────────────────────────────────────────────────────────────────

export function RepositoryCard({ item, candidates }: RepositoryCardProps) {
  const router = useRouter();
  const [compareOpen, setCompareOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const [state, formAction, isPending] = useActionState(
    deleteRepository.bind(null, item.id),
    undefined,
  );
  useActionFeedback({
    state,
    successMessage: state?.message,
    onSuccess: () => setDeleteOpen(false),
  });

  // ─── Menu items ───────────────────────────────────────────────────────────────
  const menuItems = useMemo<ActionMenuItem[]>(
    () => [
      {
        type: "item",
        label: "View",
        icon: Eye,
        onClick: () => router.push(`/instructors/repository/${item.id}`),
      },
      {
        type: "item",
        label: "Compare",
        icon: GitCompare,
        onClick: () => setCompareOpen(true),
      },
      // { type: "item", label: "Use as Draft", icon: FileEdit },
      { type: "separator" },
      {
        type: "item",
        label: "Delete",
        icon: Trash2,
        variant: "destructive",
        onClick: () => {
          setDeleteOpen(true);
        },
      },
    ],
    [item.id, router],
  );

  return (
    <>
      <RepositoryCompareDialog
        currentId={item.id}
        currentCourseCode={item.courseCode}
        candidates={candidates}
        open={compareOpen}
        onOpenChange={setCompareOpen}
      />
      <InteractiveCard
        variants={cardItem}
        hoverY={-3}
        hoverScale={1.02}
        hoverBoxShadow="0 8px 24px rgba(0,0,0,0.08)"
      >
        <ConfirmDeleteDialog
          title="Delete Repository"
          description="Are you sure you want to delete this repository?"
          open={deleteOpen}
          onOpenChange={setDeleteOpen}
          formAction={formAction}
        />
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
              <ActionMenu items={menuItems} triggerClassName="size-6 -mr-1" />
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
          {/* ── Instructor avatars and status ── */}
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

          {/* ── View/Compare buttons ── */}
          <CardFooter className="gap-2">
            <Button
              variant="outline"
              className="flex-1 hover:bg-muted/50 gap-2 text-muted-foreground hover:text-primary"
              onClick={() => router.push(`/instructors/repository/${item.id}`)}
            >
              <Eye data-icon="inline-start" className="size-4" />
              <span className="text-xs font-semibold">View</span>
            </Button>
            <Button
              variant="outline"
              className="flex-1 hover:bg-muted/50 gap-2 text-muted-foreground hover:text-primary"
              onClick={() => setCompareOpen(true)}
            >
              <GitCompare data-icon="inline-start" className="size-4" />
              <span className="text-xs font-semibold">Compare</span>
            </Button>
          </CardFooter>
        </Card>
      </InteractiveCard>
    </>
  );
}
