"use client";

import { useRouter } from "next/navigation";
import { Eye, Pencil } from "lucide-react";

import {
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
} from "@/shared/components/ui/context-menu";

type QueueRowContextMenuProps = {
  /** Icon element for the primary item, e.g. <Printer className="size-3.5" />. */
  primaryIcon: React.ReactNode;
  primaryLabel: string;
  onPrimaryClick: () => void;
  /** Target for the shared "Open Full View" item. Omit to hide the item
   * (print queue staff only check and edit, they have no reading view). */
  detailHref?: string;
  /** When set (print queue), adds an "Edit Syllabus" item to this editor route. */
  editHref?: string;
  className?: string;
};

/**
 * Row context menu shared by the print- and review-queue tables: a
 * queue-specific primary action plus the common "Open Full View" entry.
 */
export function QueueRowContextMenu({
  primaryIcon,
  primaryLabel,
  onPrimaryClick,
  detailHref,
  editHref,
  className,
}: QueueRowContextMenuProps) {
  const router = useRouter();

  return (
    <ContextMenuContent className={className}>
      <ContextMenuItem onClick={onPrimaryClick}>
        {primaryIcon}
        <span>{primaryLabel}</span>
      </ContextMenuItem>
      {detailHref || editHref ? <ContextMenuSeparator /> : null}
      {detailHref ? (
        <ContextMenuItem onClick={() => router.push(detailHref)}>
          <Eye className="size-3.5" />
          <span>Open Full View</span>
        </ContextMenuItem>
      ) : null}
      {editHref ? (
        <ContextMenuItem onClick={() => router.push(editHref)}>
          <Pencil className="size-3.5" />
          <span>Edit Syllabus</span>
        </ContextMenuItem>
      ) : null}
    </ContextMenuContent>
  );
}
