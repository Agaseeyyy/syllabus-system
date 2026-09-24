"use client";

import type { ReactNode } from "react";
import { Bot, FileText, Lock, Settings2, Trash2 } from "lucide-react";
import type { TemplateStructure } from "@/modules/templates/types/template-structure";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";

type Loop = TemplateStructure["loops"][number];

/**
 * The "Table Options" menu shared by the loop editor header, its sub-section
 * variant, and the workspace tab banner. The trigger element is passed in so
 * each call site keeps its own button styling while the item set lives once.
 */
export function StructureConfigTableOptionsMenu({
  loop,
  tableBlockId,
  spotClassifyingBlockId,
  onSpotClassifyLoop,
  onEditLoop,
  onReclassifyLoopToField,
  onReclassifyLoopToStatic,
  onReclassifyLoopToRemove,
  trigger,
}: {
  loop: Loop;
  tableBlockId?: string;
  spotClassifyingBlockId?: string | null;
  onSpotClassifyLoop?: (loop: Loop) => void;
  onEditLoop?: (loop: Loop) => void;
  onReclassifyLoopToField?: (loop: Loop) => void;
  onReclassifyLoopToStatic?: (loop: Loop) => void;
  onReclassifyLoopToRemove?: (loop: Loop) => void;
  trigger: ReactNode;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56 text-xs">
        <DropdownMenuLabel>Table Configuration</DropdownMenuLabel>
        {onSpotClassifyLoop && (
          <DropdownMenuItem
            onClick={() => onSpotClassifyLoop(loop)}
            disabled={spotClassifyingBlockId === tableBlockId}
            className="gap-2 text-primary"
          >
            <Bot className="size-3.5" />
            <span>Auto-Detect with AI</span>
          </DropdownMenuItem>
        )}
        {onEditLoop && (
          <DropdownMenuItem onClick={() => onEditLoop(loop)} className="gap-2">
            <Settings2 className="size-3.5" />
            <span>Configure Columns & Rows</span>
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuLabel>Reclassify As</DropdownMenuLabel>
        {onReclassifyLoopToField && (
          <DropdownMenuItem onClick={() => onReclassifyLoopToField(loop)} className="gap-2">
            <FileText className="size-3.5" />
            <span>Convert to Document Field</span>
          </DropdownMenuItem>
        )}
        {onReclassifyLoopToStatic && (
          <DropdownMenuItem onClick={() => onReclassifyLoopToStatic(loop)} className="gap-2">
            <Lock className="size-3.5" />
            <span>Keep as Static Table</span>
          </DropdownMenuItem>
        )}
        {onReclassifyLoopToRemove && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={() => onReclassifyLoopToRemove(loop)}
              className="gap-2 text-destructive focus:text-destructive"
            >
              <Trash2 className="size-3.5" />
              <span>Remove from Document</span>
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
