"use client";

import { Eye, GitCompare, Trash2 } from "lucide-react";
import type { ActionMenuItem } from "@/shared/components/ui/action-menu";
import { ActionMenu } from "@/shared/components/ui/action-menu";
import { useRouter } from "next/navigation";
import { useActionState, useMemo, useState } from "react";
import { deleteRepository } from "@/modules/repository/actions/delete-repository.action";
import { useActionFeedback } from "@/shared/hooks/use-action-feedback";
import { RepositoryCompareDialog } from "@/modules/repository/components/repository-compare-dialog";
import { ConfirmDeleteDialog } from "@/shared/components/feedback/confirm-delete-dialog";
import type { RepositoryItem } from "@/modules/repository/types/repository";

export function useRepositoryCardActions(item: RepositoryItem, basePrefix: string) {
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
        onClick: () => router.push(`${basePrefix}/${item.id}`),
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
    [item.id, router, basePrefix],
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