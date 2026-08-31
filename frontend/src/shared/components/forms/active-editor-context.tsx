"use client";

import React, { createContext, useContext, useState, useCallback, useEffect } from "react";
import type { Editor } from "@tiptap/react";
import {
  Bold,
  Italic,
  Underline as UnderlineIcon,
  Strikethrough,
  Subscript as SubscriptIcon,
  Superscript as SuperscriptIcon,
  List,
  ListOrdered,
  Indent,
  Outdent,
  RemoveFormatting,
  Table2,
  Trash2,
  Edit3,
  Type,
} from "lucide-react";
import { useTemplateFont } from "@/modules/syllabus/components/editor/template-font-context";
import { Button } from "@/shared/components/ui/button";
import { Separator } from "@/shared/components/ui/separator";
import { ToggleGroup, ToggleGroupItem } from "@/shared/components/ui/toggle-group";
import { Badge } from "@/shared/components/ui/badge";
import { cn } from "@/shared/utils/utils";

type ActiveEditorContextType = {
  activeEditor: Editor | null;
  activeFieldLabel: string | null;
  setActiveEditor: (editor: Editor | null, label?: string | null) => void;
};

const ActiveEditorContext = createContext<ActiveEditorContextType | null>(null);

export function ActiveEditorProvider({ children }: { children: React.ReactNode }) {
  const [activeEditor, setActiveEditorState] = useState<Editor | null>(null);
  const [activeFieldLabel, setActiveFieldLabel] = useState<string | null>(null);

  const setActiveEditor = useCallback((editor: Editor | null, label?: string | null) => {
    setActiveEditorState(editor);
    if (label !== undefined) {
      setActiveFieldLabel(label);
    }
  }, []);

  return (
    <ActiveEditorContext.Provider value={{ activeEditor, activeFieldLabel, setActiveEditor }}>
      {children}
    </ActiveEditorContext.Provider>
  );
}

export function useActiveEditor() {
  const context = useContext(ActiveEditorContext);
  if (!context) {
    throw new Error("useActiveEditor must be used within an ActiveEditorProvider");
  }
  return context;
}

export function useActiveEditorOptional() {
  return useContext(ActiveEditorContext);
}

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
  const editor = context?.activeEditor;
  const fieldLabel = context?.activeFieldLabel;

  const templateFont = useTemplateFont();

  // Force re-render on editor selection or transaction updates
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!editor) return;
    const handleUpdate = () => setTick((t) => t + 1);
    editor.on("selectionUpdate", handleUpdate);
    editor.on("transaction", handleUpdate);
    return () => {
      editor.off("selectionUpdate", handleUpdate);
      editor.off("transaction", handleUpdate);
    };
  }, [editor]);

  const activeMarks = [
    editor?.isActive("bold") ? "bold" : null,
    editor?.isActive("italic") ? "italic" : null,
    editor?.isActive("underline") ? "underline" : null,
    editor?.isActive("strike") ? "strike" : null,
    editor?.isActive("superscript") ? "superscript" : null,
    editor?.isActive("subscript") ? "subscript" : null,
    editor?.isActive("bulletList") ? "bulletList" : null,
    editor?.isActive("orderedList") ? "orderedList" : null,
  ].filter(Boolean) as string[];

  const hasTable = Boolean(editor?.isActive("table"));
  const isDisabled = !editor;

  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-3 border-b bg-card/90 backdrop-blur-xs px-4 py-2 select-none shrink-0 transition-colors",
        isDisabled ? "opacity-75" : "opacity-100",
        className,
      )}
    >
      {/* Left Group: MS Word Style Formatting Tools */}
      <div className="flex flex-wrap items-center gap-1.5">
        {/* Font Family Indicator */}
        {templateFont && (
          <>
            <div className="flex items-center gap-1.5 px-2 py-1 rounded bg-muted/60 border text-xs text-muted-foreground font-mono">
              <Type className="size-3 text-primary" />
              <span className="truncate max-w-[120px]">{templateFont}</span>
            </div>
            <Separator orientation="vertical" className="h-5 mx-1" />
          </>
        )}

        {/* Character Formatting */}
        <ToggleGroup
          type="multiple"
          value={activeMarks}
          size="sm"
          className="gap-0.5"
        >
          <ToggleGroupItem
            value="bold"
            aria-label="Bold (Ctrl+B)"
            title="Bold (Ctrl+B)"
            disabled={isDisabled}
            onMouseDown={(e) => {
              e.preventDefault();
              editor?.chain().focus().toggleBold().run();
            }}
            className="size-8 p-0 text-xs font-bold data-[state=on]:bg-primary/15 data-[state=on]:text-primary"
          >
            <Bold className="size-3.5" />
          </ToggleGroupItem>

          <ToggleGroupItem
            value="italic"
            aria-label="Italic (Ctrl+I)"
            title="Italic (Ctrl+I)"
            disabled={isDisabled}
            onMouseDown={(e) => {
              e.preventDefault();
              editor?.chain().focus().toggleItalic().run();
            }}
            className="size-8 p-0 text-xs data-[state=on]:bg-primary/15 data-[state=on]:text-primary"
          >
            <Italic className="size-3.5" />
          </ToggleGroupItem>

          <ToggleGroupItem
            value="underline"
            aria-label="Underline (Ctrl+U)"
            title="Underline (Ctrl+U)"
            disabled={isDisabled}
            onMouseDown={(e) => {
              e.preventDefault();
              editor?.chain().focus().toggleUnderline().run();
            }}
            className="size-8 p-0 text-xs data-[state=on]:bg-primary/15 data-[state=on]:text-primary"
          >
            <UnderlineIcon className="size-3.5" />
          </ToggleGroupItem>

          <ToggleGroupItem
            value="strike"
            aria-label="Strikethrough"
            title="Strikethrough"
            disabled={isDisabled}
            onMouseDown={(e) => {
              e.preventDefault();
              editor?.chain().focus().toggleStrike().run();
            }}
            className="size-8 p-0 text-xs data-[state=on]:bg-primary/15 data-[state=on]:text-primary"
          >
            <Strikethrough className="size-3.5" />
          </ToggleGroupItem>

          <ToggleGroupItem
            value="superscript"
            aria-label="Superscript (Ctrl+.)"
            title="Superscript (Ctrl+.)"
            disabled={isDisabled}
            onMouseDown={(e) => {
              e.preventDefault();
              editor?.chain().focus().toggleSuperscript().run();
            }}
            className="size-8 p-0 text-xs data-[state=on]:bg-primary/15 data-[state=on]:text-primary"
          >
            <SuperscriptIcon className="size-3.5" />
          </ToggleGroupItem>

          <ToggleGroupItem
            value="subscript"
            aria-label="Subscript (Ctrl+,)"
            title="Subscript (Ctrl+,)"
            disabled={isDisabled}
            onMouseDown={(e) => {
              e.preventDefault();
              editor?.chain().focus().toggleSubscript().run();
            }}
            className="size-8 p-0 text-xs data-[state=on]:bg-primary/15 data-[state=on]:text-primary"
          >
            <SubscriptIcon className="size-3.5" />
          </ToggleGroupItem>
        </ToggleGroup>

        <Separator orientation="vertical" className="h-5 mx-1" />

        {/* Paragraph & List Formatting */}
        <ToggleGroup
          type="multiple"
          value={activeMarks}
          size="sm"
          className="gap-0.5"
        >
          <ToggleGroupItem
            value="bulletList"
            aria-label="Bullet List"
            title="Bullet List"
            disabled={isDisabled}
            onMouseDown={(e) => {
              e.preventDefault();
              editor?.chain().focus().toggleBulletList().run();
            }}
            className="size-8 p-0 text-xs data-[state=on]:bg-primary/15 data-[state=on]:text-primary"
          >
            <List className="size-3.5" />
          </ToggleGroupItem>

          <ToggleGroupItem
            value="orderedList"
            aria-label="Numbered List"
            title="Numbered List"
            disabled={isDisabled}
            onMouseDown={(e) => {
              e.preventDefault();
              editor?.chain().focus().toggleOrderedList().run();
            }}
            className="size-8 p-0 text-xs data-[state=on]:bg-primary/15 data-[state=on]:text-primary"
          >
            <ListOrdered className="size-3.5" />
          </ToggleGroupItem>
        </ToggleGroup>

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
              editor?.chain().focus().outdent().run();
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
              editor?.chain().focus().indent().run();
            }}
            className="size-8"
          >
            <Indent className="size-3.5" />
          </Button>
        </div>

        <Separator orientation="vertical" className="h-5 mx-1" />

        {/* Clear formatting */}
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={isDisabled}
          title="Clear formatting"
          onMouseDown={(e) => {
            e.preventDefault();
            editor?.chain().focus().unsetAllMarks().clearNodes().run();
          }}
          className="h-8 px-2 text-xs text-muted-foreground hover:text-foreground gap-1"
        >
          <RemoveFormatting className="size-3.5" />
          <span className="hidden sm:inline">Clear</span>
        </Button>

        {/* Table tools (shown when cursor is inside a table) */}
        {hasTable && (
          <>
            <Separator orientation="vertical" className="h-5 mx-1" />
            <div className="flex items-center gap-1 bg-muted/40 rounded-md px-1.5 py-0.5 border">
              <Table2 className="size-3.5 text-primary" />
              <Button
                type="button"
                variant="ghost"
                size="xs"
                className="h-6 px-1.5 text-[11px]"
                onMouseDown={(e) => {
                  e.preventDefault();
                  editor?.chain().focus().addRowAfter().run();
                }}
              >
                + Row
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="xs"
                className="h-6 px-1.5 text-[11px] text-destructive hover:bg-destructive/10"
                onMouseDown={(e) => {
                  e.preventDefault();
                  editor?.chain().focus().deleteRow().run();
                }}
              >
                Delete Row
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                className="size-6 text-destructive hover:bg-destructive/10"
                title="Delete Table"
                onMouseDown={(e) => {
                  e.preventDefault();
                  editor?.chain().focus().deleteTable().run();
                }}
              >
                <Trash2 className="size-3" />
              </Button>
            </div>
          </>
        )}
      </div>

      {/* Right Group: Active Field Status & Extra Actions */}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {editor ? (
          <div className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-primary/10 border border-primary/20 text-primary animate-in fade-in duration-200">
            <Edit3 className="size-3 shrink-0" />
            <span className="font-medium text-[11px] truncate max-w-[160px]">
              {fieldLabel || "Active Field"}
            </span>
          </div>
        ) : null}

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
