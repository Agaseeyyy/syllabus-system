"use client";

import { Eye, GitCompare, Trash2 } from "lucide-react";
import type { ActionMenuItem } from "@/shared/components/misc/action-menu";
import { ActionMenu } from "@/shared/components/misc/action-menu";
import { useRouter } from "next/navigation";
import { useActionState, useMemo, useState } from "react";
import { deleteRepository } from "@/modules/repository/actions/delete-repository.action";
import { useActionFeedback } from "@/shared/hooks/use-action-feedback";
import { RepositoryCompareDialog } from "@/shared/components/misc/repository-compare-dialog";
import { ConfirmDeleteDialog } from "@/shared/components/feedback/confirm-delete-dialog";
import type { RepositoryItem } from "@/modules/repository/types/repository";

export function useRepositoryCardActions(item: RepositoryItem) {
  const router = useRouter();
  const [compareOpen, setCompareOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const [state, formAction, isPending] = useActionState(
    deleteRepository.bind(null, item.id),
    undefined,
  );

  useActionFeedback({
    state,
    successMessage: "Repository deleted.",
    onSuccess: () => setDeleteOpen(false),
  });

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

  return {
    menuItems,
    compareOpen,
    setCompareOpen,
    deleteOpen,
    setDeleteOpen,
    formAction,
    isPending,
  };
}

type RepositoryCardActionsProps = {
  item: RepositoryItem;
  candidates: RepositoryItem[];
};

export function RepositoryCardActions({
  item,
  candidates,
}: RepositoryCardActionsProps) {
  const {
    menuItems,
    compareOpen,
    setCompareOpen,
    deleteOpen,
    setDeleteOpen,
    formAction,
    isPending,
  } = useRepositoryCardActions(item);

  return (
    <>
      <RepositoryCompareDialog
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
      <ActionMenu items={menuItems} triggerClassName="size-6 -mr-1" />
    </>
  );
}