"use client";

import { Eye, GitCompare, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useActionState, useMemo, useState } from "react";

import { deleteRepository } from "@/modules/repository/actions/delete-repository.action";
import type { RepositoryItem } from "@/modules/repository/types/repository";
import type { ActionMenuItem } from "@/shared/components/ui/action-menu";
import { useActionFeedback } from "@/shared/hooks/use-action-feedback";

export function useRepositoryCardActions(
  item: RepositoryItem,
  basePrefix: string,
  canDelete: boolean,
  onDeleted?: (id: string) => void,
) {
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
    onSuccess: () => {
      setDeleteOpen(false);
      onDeleted?.(item.id);
      router.refresh();
    },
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
      ...(canDelete
        ? [
            { type: "separator" as const },
            {
              type: "item" as const,
              label: "Delete",
              icon: Trash2,
              variant: "destructive" as const,
              onClick: () => setDeleteOpen(true),
            },
          ]
        : []),
    ],
    [item.id, router, basePrefix, canDelete],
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
