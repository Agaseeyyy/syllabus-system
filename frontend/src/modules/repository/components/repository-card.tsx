"use client";

import { CalendarDays, Eye, GitCompare, Trash2 } from "lucide-react";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardAction,
} from "@/shared/components/ui/card";
import { CourseCodeBadge } from "@/shared/components/data-display/status-badge";
import { InteractiveCard } from "@/shared/components/feedback/interactive-card";
import { Separator } from "@/shared/components/ui/separator";
import { usePathname, useRouter } from "next/navigation";
import type { RepositoryItem } from "@/modules/repository/types/repository";
import { ActionMenu } from "@/shared/components/ui/action-menu";
import { ConfirmDeleteDialog } from "@/shared/components/feedback/confirm-delete-dialog";
import { RepositoryCompareDialog } from "@/modules/repository/components/repository-compare-dialog";
import { useRepositoryCardActions } from "@/modules/repository/hooks/use-repository-card-actions";
import { getRepositoryBasePath } from "@/modules/repository/utils/repository-href";
import { RepositoryCardFooter } from "./repository-card-footer";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/shared/components/ui/context-menu";

type RepositoryCardProps = {
  item: RepositoryItem;
  candidates: RepositoryItem[];
  canDelete: boolean;
  onDeleted?: (id: string) => void;
};

export function RepositoryCard({ item, candidates, canDelete, onDeleted }: RepositoryCardProps) {
  const router = useRouter();
  const pathname = usePathname();

  const basePrefix = getRepositoryBasePath(pathname);

  const {
    menuItems,
    compareOpen,
    setCompareOpen,
    deleteOpen,
    setDeleteOpen,
    formAction,
  } = useRepositoryCardActions(item, basePrefix, canDelete, onDeleted);

  return (
    <>
      <RepositoryCompareDialog
        basePrefix={basePrefix}
        currentId={item.id}
        currentCourseCode={item.courseCode}
        candidates={candidates}
        open={compareOpen}
        onOpenChange={setCompareOpen}
      />
      {canDelete && (
        <ConfirmDeleteDialog
          title="Delete Repository"
          description="Are you sure you want to delete this repository?"
          open={deleteOpen}
          onOpenChange={setDeleteOpen}
          formAction={formAction}
        />
      )}
      <ContextMenu>
        <ContextMenuTrigger asChild>
          <InteractiveCard
            hoverY={-3}
            hoverScale={1.02}
            hoverBoxShadow="0 8px 24px rgba(0,0,0,0.08)"
            className="cursor-pointer select-none"
            onClick={(e) => {
              const target = e.target as HTMLElement;
              if (target.closest("button, a, [data-prevent-card-click]")) return;
              router.push(`${basePrefix}/${item.id}`);
            }}
          >
            <Card className="h-full">
              {/* ── Header with badge and action menu ── */}
              <CardHeader>
                <CardDescription>
                  <CourseCodeBadge code={item.courseCode} color="secondary" />
                </CardDescription>
                <CardAction>
                  <ActionMenu items={menuItems} triggerClassName="-mr-1" />
                </CardAction>

                {/* ── Course title ── */}
                <CardTitle className="cursor-help" title={item.title}>
                  <div className="truncate">{item.title}</div>
                </CardTitle>

                {/* ── Semester ── */}
                <CardDescription>
                  <span className="flex items-center gap-1.5">
                    <CalendarDays className="size-3 shrink-0" />
                    {item.academicYear
                      ? `${item.semester}, ${item.academicYear}`
                      : item.semester}
                  </span>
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
        </ContextMenuTrigger>
        <ContextMenuContent className="w-44">
          <ContextMenuItem
            onClick={() => router.push(`${basePrefix}/${item.id}`)}
          >
            <Eye className="size-3.5" />
            <span>View Syllabus</span>
          </ContextMenuItem>
          <ContextMenuItem onClick={() => setCompareOpen(true)}>
            <GitCompare className="size-3.5" />
            <span>Compare</span>
          </ContextMenuItem>
          {canDelete && (
            <>
              <ContextMenuSeparator />
              <ContextMenuItem
                variant="destructive"
                onClick={() => setDeleteOpen(true)}
              >
                <Trash2 className="size-3.5" />
                <span>Delete</span>
              </ContextMenuItem>
            </>
          )}
        </ContextMenuContent>
      </ContextMenu>
    </>
  );
}
