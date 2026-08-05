"use client";

import { ActionMenu } from "@/shared/components/ui/action-menu";
import { ConfirmDeleteDialog } from "@/shared/components/feedback/confirm-delete-dialog";
import { RepositoryCompareDialog } from "@/modules/repository/components/repository-compare-dialog";
import { useRepositoryCardActions } from "@/modules/repository/hooks/use-repository-card-actions";
import type { RepositoryItem } from "@/modules/repository/types/repository";

type RepositoryCardActionsProps = {
  item: RepositoryItem;
  candidates: RepositoryItem[];
  basePrefix: string;
};

export function RepositoryCardActions({
  item,
  candidates,
  basePrefix,
}: RepositoryCardActionsProps) {
  const {
    menuItems,
    compareOpen,
    setCompareOpen,
    deleteOpen,
    setDeleteOpen,
    formAction,
    isPending,
  } = useRepositoryCardActions(item, basePrefix);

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
      <ConfirmDeleteDialog
        title="Delete Repository"
        description="Are you sure you want to delete this repository?"
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        formAction={formAction}
      />
      <ActionMenu items={menuItems} triggerClassName="-mr-1" />
    </>
  );
}
