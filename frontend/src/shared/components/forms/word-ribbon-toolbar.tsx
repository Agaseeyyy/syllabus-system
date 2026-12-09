"use client";

import React, { useState, useEffect, useCallback } from "react";
import type { Editor } from "@tiptap/react";
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Indent,
  Outdent,
  RemoveFormatting,
  Type,
  SeparatorHorizontal,
} from "lucide-react";
import { useTemplateFont } from "./template-font-context";
import { useActiveEditorOptional } from "./active-editor-context";
import { WordRibbonListControls } from "./word-ribbon-list-controls";
import { WordRibbonMarkControls } from "./word-ribbon-mark-controls";
import { RichTextTableControls } from "./rich-text-table-controls";
import { RichTextAnnotationControls } from "./rich-text-annotation-controls";
import { Button } from "@/shared/components/ui/button";
import { Separator } from "@/shared/components/ui/separator";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
} from "@/shared/components/ui/dropdown-menu";
import { cn } from "@/shared/utils/utils";
import { getActiveMarks } from "@/shared/utils/rich-text";

// ─── Word-Style Top Formatting Ribbon ───────────────────────────────────────
export function WordRibbonToolbar({
  rightSlot,
  children,
  className,
}: {
  rightSlot?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
}) {
  const context = useActiveEditorOptional();
  const editor = context?.activeEditor ?? null;
  const fieldLabel = context?.activeFieldLabel;

  const templateFont = useTemplateFont();

  const isEditorActive = Boolean(editor && !editor.isDestroyed && editor.isEditable);
  const isDisabled = !isEditorActive;

  // Force re-render on editor selection or transaction updates
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    const handleUpdate = () => setTick((t) => t + 1);
    editor.on("selectionUpdate", handleUpdate);
    editor.on("transaction", handleUpdate);
    return () => {
      if (!editor.isDestroyed) {
        editor.off("selectionUpdate", handleUpdate);
        editor.off("transaction", handleUpdate);
      }
    };
  }, [editor]);

  const activeMarks =
    editor && !editor.isDestroyed && editor.isEditable ? getActiveMarks(editor) : [];

  const runEditorCommand = useCallback(
    (callback: (ed: Editor) => void) => {
      if (isDisabled || !editor || editor.isDestroyed) return;
      try {
        callback(editor);
      } catch {}
    },
    [isDisabled, editor],
  );

  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-3 border-b bg-card/90 backdrop-blur-xs px-4 py-2 select-none shrink-0 transition-colors",
        isDisabled ? "opacity-75" : "opacity-100",
        className,
      )}
      // Keep the active editor focused while interacting with the ribbon.
      // Without this, mousedown on any ribbon control (especially Radix
      // dropdown triggers, which cannot use the per-button onMouseDown
      // preventDefault) moves focus out of the editor, firing tiptap blur —
      // which click-to-edit cells treat as "close the editor", unmounting it
      // before a dropdown option can be chosen.
      onMouseDown={(event) => {
        if (event.currentTarget.contains(event.target as Node)) event.preventDefault();
      }}
      data-word-ribbon-toolbar=""
    >
      {/* Left Group: MS Word Style Formatting Tools */}
      <div
        className={cn(
          "flex flex-wrap items-center gap-1.5 transition-opacity",
          isDisabled && "opacity-40 pointer-events-none",
        )}
      >
        {/* Font Family Indicator */}
        {templateFont && (
          <>
            <div className="flex items-center gap-1.5 px-2 py-1 rounded bg-muted/60 border text-xs text-muted-foreground font-mono">
              <Type className="size-3 text-primary" />
              <span className="truncate max-w-30">{templateFont}</span>
            </div>
            <Separator orientation="vertical" className="h-5 mx-1" />
          </>
        )}

        {/* Character Formatting */}
        <WordRibbonMarkControls
          isDisabled={isDisabled}
          activeMarks={activeMarks}
          runEditorCommand={runEditorCommand}
        />

        <Separator orientation="vertical" className="h-5 mx-1" />

        <WordRibbonListControls
          editor={editor}
          isDisabled={isDisabled}
          runEditorCommand={runEditorCommand}
        />

        <Separator orientation="vertical" className="h-5 mx-1" />

        {/* Manual SDG / GAD / AI annotations. Always mounted: the group is the
            only place that explains the highlight layer, so it must be visible
            before a field has focus (the buttons disable themselves instead). */}
        <RichTextAnnotationControls
          editor={editor}
          disabled={isDisabled}
          runEditorCommand={runEditorCommand}
        />

        <Separator orientation="vertical" className="h-5 mx-1" />

        {/* Indentation */}
        <div className="flex items-center gap-0.5">
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            disabled={isDisabled}
            title="Decrease Indent"
            onMouseDown={(e) => {
              e.preventDefault();
              runEditorCommand((ed) => ed.chain().focus().outdent().run());
            }}
            className="size-8"
          >
            <Outdent className="size-3.5" />
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            disabled={isDisabled}
            title="Increase Indent"
            onMouseDown={(e) => {
              e.preventDefault();
              runEditorCommand((ed) => ed.chain().focus().indent().run());
            }}
            className="size-8"
          >
            <Indent className="size-3.5" />
          </Button>
        </div>

        <Separator orientation="vertical" className="h-5 mx-1" />

        {/* Text Alignment */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="quiet"
              size="bare"
              disabled={isDisabled}
              aria-label="Text Alignment"
              title="Text Alignment"
              className="size-8 cursor-pointer"
            >
              <AlignLeft className="size-3.5" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-40">
            <DropdownMenuLabel>Alignment</DropdownMenuLabel>
            <DropdownMenuItem
              onClick={() =>
                runEditorCommand((ed) => ed.chain().focus().setTextAlign("left").run())
              }
              className="cursor-pointer"
            >
              <AlignLeft className="size-3.5" />
              <span>Left</span>
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() =>
                runEditorCommand((ed) => ed.chain().focus().setTextAlign("center").run())
              }
              className="cursor-pointer"
            >
              <AlignCenter className="size-3.5" />
              <span>Center</span>
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() =>
                runEditorCommand((ed) => ed.chain().focus().setTextAlign("right").run())
              }
              className="cursor-pointer"
            >
              <AlignRight className="size-3.5" />
              <span>Right</span>
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() =>
                runEditorCommand((ed) => ed.chain().focus().setTextAlign("justify").run())
              }
              className="cursor-pointer"
            >
              <AlignJustify className="size-3.5" />
              <span>Justify</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <Separator orientation="vertical" className="h-5 mx-1" />

        {/* Clear formatting */}
        <Button
          type="button"
          variant="quiet"
          size="sm"
          disabled={isDisabled}
          title="Clear formatting"
          onMouseDown={(e) => {
            e.preventDefault();
            runEditorCommand((ed) => ed.chain().focus().unsetAllMarks().clearNodes().run());
          }}
          className="h-8"
        >
          <RemoveFormatting className="size-3.5" />
          <span className="hidden sm:inline">Clear</span>
        </Button>

        <Separator orientation="vertical" className="h-5 mx-1" />

        <RichTextTableControls
          editor={editor}
          isDisabled={isDisabled}
          runEditorCommand={runEditorCommand}
        />

        <Button
          type="button"
          variant="quiet"
          size="bare"
          disabled={isDisabled}
          aria-label="Insert Page Break"
          title="Insert page break — in a table cell: above content starts the table on a new page, below content breaks after it"
          onMouseDown={(e) => {
            e.preventDefault();
            runEditorCommand((ed) => ed.chain().focus().setPageBreak().run());
          }}
          className="size-8 cursor-pointer"
        >
          <SeparatorHorizontal className="size-3.5" />
        </Button>
      </div>

      {/* Right Group: Active Field Status & Extra Actions */}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {isEditorActive ? (
          <div className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-muted/40 border border-border/70 text-xs text-muted-foreground select-none shrink-0 animate-in fade-in duration-200">
            <span className="size-1.5 rounded-full bg-primary animate-pulse shrink-0" />
            <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
              Editing:
            </span>
            <span className="font-medium text-foreground text-xs truncate max-w-42.5">
              {fieldLabel || "Rich Text Field"}
            </span>
          </div>
        ) : (
          <div className="flex items-center gap-1.5 px-2 py-1 rounded-md text-xs text-muted-foreground select-none shrink-0">
            <span className="size-1.5 rounded-full bg-muted-foreground/30 shrink-0" />
            <span className="text-xs text-muted-foreground italic">
              Click any field to format text
            </span>
          </div>
        )}

        {(rightSlot || children) && (
          <>
            {editor && <Separator orientation="vertical" className="h-4 mx-0.5" />}
            {rightSlot}
            {children}
          </>
        )}
      </div>
    </div>
  );
}
