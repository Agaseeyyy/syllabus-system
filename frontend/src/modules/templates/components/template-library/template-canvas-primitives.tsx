"use client";

import { Bot, FileText, MoreHorizontal, Pencil, Table as TableIcon, Trash2 } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { RichTextEditor } from "@/shared/components/forms/rich-text-editor";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";
import { cleanHtmlForDisplay } from "@/shared/utils/rich-text";
import { cn } from "@/shared/utils/utils";

interface CanvasEditableCellProps {
  value: string;
  /** Whether the click-to-edit surface is the active cell (tables always edit inline). */
  isActive: boolean;
  onActivate: () => void;
  onDeactivate: () => void;
  onChange: (value: string) => void;
  fontFamily?: string;
  /** Non-editing wrapper classes (border/hover/padding/min-height). */
  cellClassName: string;
  /** Classes for the rendered rich-text content when not editing. */
  contentClassName: string;
  /** Classes for the "Click to enter…" hint row when the value is empty. */
  emptyHintClassName: string;
  /** Size utility shared by the hint pencil and the hover pencil (e.g. "size-3"). */
  pencilClassName: string;
  emptyText: string;
  /** RichTextEditor className when editing (min-height/border). */
  editorClassName: string;
  editorPlaceholder: string;
  editorFieldLabel: string;
}

/**
 * The institutional-default cell shared by section variables, the loop focus
 * stepper and the loop grid. Locked values render read-only and flip to an
 * inline RichTextEditor on click; a value containing a `<table>` is always
 * editable so the embedded table stays reachable.
 */
export function CanvasEditableCell({
  value,
  isActive,
  onActivate,
  onDeactivate,
  onChange,
  fontFamily,
  cellClassName,
  contentClassName,
  emptyHintClassName,
  pencilClassName,
  emptyText,
  editorClassName,
  editorPlaceholder,
  editorFieldLabel,
}: CanvasEditableCellProps) {
  const hasTable = value.includes("<table");
  const editing = hasTable || isActive;

  if (editing) {
    return (
      <div className="rounded-md ring-2 ring-primary/40 shadow-xs bg-background">
        <RichTextEditor
          value={value}
          onChange={onChange}
          onBlur={() => {
            if (!hasTable) onDeactivate();
          }}
          placeholder={editorPlaceholder}
          variant="inline"
          showToolbar="external"
          fieldLabel={editorFieldLabel}
          autofocus={!hasTable ? "end" : false}
          className={editorClassName}
        />
      </div>
    );
  }

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onActivate}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onActivate();
        }
      }}
      className={cn(
        cellClassName,
        !value && "text-muted-foreground/60 italic text-xs",
      )}
      title="Click to edit"
    >
      {value ? (
        <div
          className={contentClassName}
          style={fontFamily ? { fontFamily } : undefined}
          dangerouslySetInnerHTML={{ __html: cleanHtmlForDisplay(value) }}
        />
      ) : (
        <span className={emptyHintClassName}>
          <Pencil className={cn(pencilClassName, "shrink-0")} />
          <span>{emptyText}</span>
        </span>
      )}
      <Pencil
        className={cn(
          pencilClassName,
          "text-muted-foreground opacity-0 group-hover/cell:opacity-100 shrink-0 transition-opacity mt-0.5",
        )}
      />
    </div>
  );
}

interface CanvasTableOptionsMenuProps {
  loopName: string;
  disabled: boolean;
  onSpotClassifyLoop?: (loopName: string) => void;
  onReclassifyLoopToVariable?: (loopName: string) => void;
  onReclassifyLoopToStatic?: (loopName: string) => void;
  onRemoveLoop?: (loopName: string) => void;
}

/**
 * Table reclassification menu, shared by the single-table section heading and
 * each loop's own header. Renders nothing when no handler is wired up.
 */
export function CanvasTableOptionsMenu({
  loopName,
  disabled,
  onSpotClassifyLoop,
  onReclassifyLoopToVariable,
  onReclassifyLoopToStatic,
  onRemoveLoop,
}: CanvasTableOptionsMenuProps) {
  if (
    !onReclassifyLoopToVariable &&
    !onReclassifyLoopToStatic &&
    !onSpotClassifyLoop &&
    !onRemoveLoop
  ) {
    return null;
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          className="size-7 text-muted-foreground hover:text-foreground cursor-pointer"
          aria-label="Table Options"
        >
          <MoreHorizontal className="size-3.5" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52 text-xs">
        <DropdownMenuLabel className="text-xs">Table Settings</DropdownMenuLabel>
        {onSpotClassifyLoop && (
          <DropdownMenuItem
            onClick={() => onSpotClassifyLoop(loopName)}
            disabled={disabled}
            className="gap-2 cursor-pointer"
          >
            <Bot className="size-3.5 text-primary" />
            <span>Auto-Classify with AI</span>
          </DropdownMenuItem>
        )}
        {onReclassifyLoopToVariable && (
          <DropdownMenuItem
            onClick={() => onReclassifyLoopToVariable(loopName)}
            className="gap-2 cursor-pointer"
          >
            <FileText className="size-3.5 text-primary" />
            <span>Convert to Document Field</span>
          </DropdownMenuItem>
        )}
        {onReclassifyLoopToStatic && (
          <DropdownMenuItem
            onClick={() => onReclassifyLoopToStatic(loopName)}
            className="gap-2 cursor-pointer"
          >
            <TableIcon className="size-3.5 text-muted-foreground" />
            <span>Set as Static Boilerplate</span>
          </DropdownMenuItem>
        )}
        {onRemoveLoop && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={() => onRemoveLoop(loopName)}
              className="gap-2 text-destructive focus:text-destructive cursor-pointer"
            >
              <Trash2 className="size-3.5" />
              <span>Remove Table</span>
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
