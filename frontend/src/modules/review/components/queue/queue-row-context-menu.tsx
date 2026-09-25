"use client";

import { useRouter } from "next/navigation";
import { Eye } from "lucide-react";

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
  /** Target for the shared "Open Full View" item. */
  detailHref: string;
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
  className,
}: QueueRowContextMenuProps) {
  const router = useRouter();

  return (
    <ContextMenuContent className={className}>
      <ContextMenuItem onClick={onPrimaryClick}>
        {primaryIcon}
        <span>{primaryLabel}</span>
      </ContextMenuItem>
      <ContextMenuSeparator />
      <ContextMenuItem onClick={() => router.push(detailHref)}>
        <Eye className="size-3.5" />
        <span>Open Full View</span>
      </ContextMenuItem>
    </ContextMenuContent>
  );
}
