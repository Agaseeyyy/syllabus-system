"use client";

import type { CSSProperties, Dispatch, SetStateAction } from "react";
import {
  Bot,
  FileText,
  Lock,
  MoreHorizontal,
  Pencil,
  Plus,
  Table as TableIcon,
  Trash2,
  Unlock,
} from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { Badge } from "@/shared/components/ui/badge";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/shared/components/ui/tooltip";
import { RichTextEditor } from "@/shared/components/forms/rich-text-editor";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";
import { cleanHtmlForDisplay, getImportedListDisplayOrigin } from "@/shared/utils/rich-text";
import { cn } from "@/shared/utils/utils";
import { getFieldBehaviorLabel } from "./field-behavior-label";
import type { TemplateDocumentSection } from "@/modules/templates/utils/template-document-sections";
import type { TemplateChoiceList } from "@/modules/templates/types/template-structure";

export type CanvasLoop = TemplateDocumentSection["loops"][number];
export type CanvasLoopColumn = NonNullable<CanvasLoop["fields"]>[number];

/** Cell-editing callbacks and state shared by the loop container and its canvas views. */
export interface CanvasLoopCellProps {
  activeCellKey: string | null;
  fontFamily?: string;
  setLoopActiveIndex: Dispatch<SetStateAction<Record<string, number>>>;
  onActivateCell: (key: string) => void;
  onDeactivateCell: () => void;
  onToggleLoopFieldLock: (loopName: string, fieldName: string, locked: boolean) => void;
  selectionLists: TemplateChoiceList[];
  onLoopFieldChoiceCatalogChange: (loopName: string, fieldName: string, catalogKey: string | null) => void;
  onLoopItemValueChange: (
    loopName: string,
    itemPath: number[],
    fieldName: string,
    value: string,
  ) => void;
  onAddItem: (loopName: string, parentPath?: number[]) => void;
  onRemoveItem: (loopName: string, path: number[]) => void;
}

/** Props shared by both loop canvas views (focus stepper and table grid). */
export interface CanvasLoopViewProps extends CanvasLoopCellProps {
  cellPlaceholder?: (rowIndex: number, field: CanvasLoopColumn) => string;
  loop: CanvasLoop;
  items: Record<string, unknown>[];
  nonSpecialCols: CanvasLoopColumn[];
  lockedColumns: CanvasLoopColumn[];
  editableColumns: CanvasLoopColumn[];
  activeRowIndex: number;
}

interface CanvasEditableCellProps {
  defaultAlignment?: "left" | "center" | "right" | "justify";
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
  defaultAlignment,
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
          defaultAlignment={defaultAlignment}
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
      className={cn(cellClassName, !value && "text-muted-foreground/60 italic text-xs")}
      title="Click to edit"
    >
      {value ? (
        <div
          className={cn(contentClassName, "font-(family-name:--rich-font)")}
          style={{ "--rich-font": fontFamily, "--field-text-align": defaultAlignment, "--list-display-origin": `${getImportedListDisplayOrigin(value)}pt` } as CSSProperties}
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
          variant="quiet"
          size="icon-xs"
          className="size-7 cursor-pointer"
          aria-label="Table Options"
        >
          <MoreHorizontal className="size-3.5" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuLabel>Table Settings</DropdownMenuLabel>
        {onSpotClassifyLoop && (
          <DropdownMenuItem
            onClick={() => onSpotClassifyLoop(loopName)}
            disabled={disabled}
            className="cursor-pointer"
          >
            <Bot className="size-3.5 text-primary" />
            <span>Auto-Classify with AI</span>
          </DropdownMenuItem>
        )}
        {onReclassifyLoopToVariable && (
          <DropdownMenuItem
            onClick={() => onReclassifyLoopToVariable(loopName)}
            className="cursor-pointer"
          >
            <FileText className="size-3.5 text-primary" />
            <span>Convert to Document Field</span>
          </DropdownMenuItem>
        )}
        {onReclassifyLoopToStatic && (
          <DropdownMenuItem
            onClick={() => onReclassifyLoopToStatic(loopName)}
            className="cursor-pointer"
          >
            <TableIcon className="size-3.5" />
            <span>Set as Static Boilerplate</span>
          </DropdownMenuItem>
        )}
        {onRemoveLoop && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={() => onRemoveLoop(loopName)}
              variant="destructive"
              className="cursor-pointer"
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

/** Segmented Fixed/Editable control shown in a loop column header. */
export function ColumnLockSegment({
  col,
  onToggle,
}: {
  col: CanvasLoopColumn;
  onToggle: (locked: boolean) => void;
}) {
  if (col.valueSource && col.valueSource !== "template" && col.valueSource !== "user") {
    return (
      <Badge variant="outline" size="pill" className="shrink-0">
        {getFieldBehaviorLabel(col.valueSource)}
      </Badge>
    );
  }

  const isColLocked = Boolean(col.locked);
  return (
    <div
      role="radiogroup"
      aria-label={`${col.label || col.name} lock status`}
      className="inline-flex items-center rounded-md border border-input bg-background p-0.5 shadow-2xs text-xs font-normal select-none shrink-0"
    >
      <button
        type="button"
        role="radio"
        aria-checked={isColLocked}
        onClick={() => onToggle(true)}
        className={cn(
          "flex items-center gap-1 px-1.5 py-0.5 rounded text-xs font-medium transition-all cursor-pointer",
          isColLocked
            ? "bg-primary text-primary-foreground shadow-xs font-semibold"
            : "text-muted-foreground hover:text-foreground hover:bg-muted/60",
        )}
        title="Lock column as fixed institutional content"
      >
        <Lock className="size-2.5" />
        <span>Fixed</span>
      </button>
      <button
        type="button"
        role="radio"
        aria-checked={!isColLocked}
        onClick={() => onToggle(false)}
        className={cn(
          "flex items-center gap-1 px-1.5 py-0.5 rounded text-xs font-medium transition-all cursor-pointer",
          !isColLocked
            ? "bg-muted text-foreground font-semibold border border-border/50"
            : "text-muted-foreground hover:text-foreground hover:bg-muted/60",
        )}
        title="Make column editable by faculty during syllabus creation"
      >
        <Unlock className="size-2.5" />
        <span>Editable</span>
      </button>
    </div>
  );
}

/** Add-Fixed-Row CTA shared by the loop views: disabled with a hint until a column is Fixed. */
export function AddFixedRowAction({
  isDisabled,
  disabledHint,
  onAdd,
}: {
  isDisabled: boolean;
  disabledHint: string;
  onAdd: () => void;
}) {
  if (isDisabled) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <span className="inline-block cursor-not-allowed">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled className="h-8 pointer-events-none"
            >
              <Plus className="size-3.5 text-primary" />
              <span>Add Fixed Row</span>
            </Button>
          </span>
        </TooltipTrigger>
        <TooltipContent side="top">
          <p>{disabledHint}</p>
        </TooltipContent>
      </Tooltip>
    );
  }
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={onAdd}
      className="h-8 cursor-pointer"
    >
      <Plus className="size-3.5 text-primary" />
      <span>Add Fixed Row</span>
    </Button>
  );
}
