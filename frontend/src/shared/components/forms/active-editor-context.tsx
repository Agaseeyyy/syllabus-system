"use client";

import React, { createContext, useContext, useState, useCallback, useEffect, useMemo } from "react";
import type { Editor } from "@tiptap/react";
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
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
  ChevronDown,
  SeparatorHorizontal,
} from "lucide-react";
import { useTemplateFont } from "@/modules/syllabus/components/editor/template-font-context";
import { Button } from "@/shared/components/ui/button";
import { Separator } from "@/shared/components/ui/separator";
import { ToggleGroup, ToggleGroupItem } from "@/shared/components/ui/toggle-group";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from "@/shared/components/ui/dropdown-menu";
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

  const value = useMemo(
    () => ({ activeEditor, activeFieldLabel, setActiveEditor }),
    [activeEditor, activeFieldLabel, setActiveEditor]
  );

  return (
    <ActiveEditorContext.Provider value={value}>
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

  const isEditorActive = Boolean(editor && !editor.isDestroyed && editor.isEditable);
  const isDisabled = !isEditorActive;
  const hasTable = Boolean(isEditorActive && editor?.isActive("table"));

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
    editor && !editor.isDestroyed && editor.isEditable
      ? ([
          editor.isActive("bold") ? "bold" : null,
          editor.isActive("italic") ? "italic" : null,
          editor.isActive("underline") ? "underline" : null,
          editor.isActive("strike") ? "strike" : null,
          editor.isActive("superscript") ? "superscript" : null,
          editor.isActive("subscript") ? "subscript" : null,
          editor.isActive("bulletList") ? "bulletList" : null,
          editor.isActive("orderedList") ? "orderedList" : null,
        ].filter(Boolean) as string[])
      : [];

  const runEditorCommand = useCallback(
    (callback: (ed: Editor) => void) => {
      if (isDisabled || !editor || editor.isDestroyed) return;
      try {
        callback(editor);
      } catch (_) {}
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
      onMouseDown={(e) => e.preventDefault()}
      data-word-ribbon-toolbar=""
    >
      {/* Left Group: MS Word Style Formatting Tools */}
      <div
        className={cn(
          "flex flex-wrap items-center gap-1.5 transition-opacity",
          isDisabled && "opacity-40 pointer-events-none"
        )}
      >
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
          disabled={isDisabled}
          className="gap-0.5"
        >
          <ToggleGroupItem
            value="bold"
            aria-label="Bold (Ctrl+B)"
            title="Bold (Ctrl+B)"
            disabled={isDisabled}
            onMouseDown={(e) => {
              e.preventDefault();
              runEditorCommand((ed) => ed.chain().focus().toggleBold().run());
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
              runEditorCommand((ed) => ed.chain().focus().toggleItalic().run());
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
              runEditorCommand((ed) => ed.chain().focus().toggleUnderline().run());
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
              runEditorCommand((ed) => ed.chain().focus().toggleStrike().run());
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
              runEditorCommand((ed) => ed.chain().focus().toggleSuperscript().run());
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
              runEditorCommand((ed) => ed.chain().focus().toggleSubscript().run());
            }}
            className="size-8 p-0 text-xs data-[state=on]:bg-primary/15 data-[state=on]:text-primary"
          >
            <SubscriptIcon className="size-3.5" />
          </ToggleGroupItem>
        </ToggleGroup>

        <Separator orientation="vertical" className="h-5 mx-1" />

        {/* Bullet List with Marker Dropdown */}
        <div className="inline-flex items-center rounded-md border border-input p-0.5 bg-background">
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label="Bullet List"
            title="Bullet List"
            disabled={isDisabled}
            data-state={editor?.isActive("bulletList") ? "on" : "off"}
            onMouseDown={(e) => {
              e.preventDefault();
              runEditorCommand((ed) => ed.chain().focus().toggleBulletList().run());
            }}
            className="size-7 p-0 text-xs data-[state=on]:bg-primary/15 data-[state=on]:text-primary cursor-pointer"
          >
            <List className="size-3.5" />
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                disabled={isDisabled}
                className="size-4 p-0 text-muted-foreground hover:text-foreground cursor-pointer"
                aria-label="Bullet List Styles"
              >
                <ChevronDown className="size-3" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-48 text-xs">
              <DropdownMenuLabel className="text-xs">Bullet Style</DropdownMenuLabel>
              <DropdownMenuItem
                onClick={() => {
                  runEditorCommand((ed) => {
                    if (!ed.isActive("bulletList")) ed.chain().focus().toggleBulletList().run();
                    ed.chain().focus().setBulletListStyle("disc").run();
                  });
                }}
                className="gap-2 cursor-pointer"
              >
                <span className="font-mono text-sm">•</span>
                <span>Bullet (Disc)</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => {
                  runEditorCommand((ed) => {
                    if (!ed.isActive("bulletList")) ed.chain().focus().toggleBulletList().run();
                    ed.chain().focus().setBulletListStyle("circle").run();
                  });
                }}
                className="gap-2 cursor-pointer"
              >
                <span className="font-mono text-sm">◦</span>
                <span>Hollow Circle</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => {
                  runEditorCommand((ed) => {
                    if (!ed.isActive("bulletList")) ed.chain().focus().toggleBulletList().run();
                    ed.chain().focus().setBulletListStyle("square").run();
                  });
                }}
                className="gap-2 cursor-pointer"
              >
                <span className="font-mono text-sm">▪</span>
                <span>Solid Square</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => {
                  runEditorCommand((ed) => {
                    if (!ed.isActive("bulletList")) ed.chain().focus().toggleBulletList().run();
                    ed.chain().focus().setBulletListStyle("dash").run();
                  });
                }}
                className="gap-2 cursor-pointer"
              >
                <span className="font-mono text-sm">–</span>
                <span>Hyphen / Dash</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => {
                  runEditorCommand((ed) => {
                    if (!ed.isActive("bulletList")) ed.chain().focus().toggleBulletList().run();
                    ed.chain().focus().setBulletListStyle("check").run();
                  });
                }}
                className="gap-2 cursor-pointer"
              >
                <span className="font-mono text-sm">✓</span>
                <span>Checkmark</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        {/* Numbered List with Multi-level/Outline Dropdown */}
        <div className="inline-flex items-center rounded-md border border-input p-0.5 bg-background">
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label="Numbered List"
            title="Numbered List (Outline 1., 1.1)"
            disabled={isDisabled}
            data-state={editor?.isActive("orderedList") ? "on" : "off"}
            onMouseDown={(e) => {
              e.preventDefault();
              runEditorCommand((ed) => ed.chain().focus().toggleOrderedList().run());
            }}
            className="size-7 p-0 text-xs data-[state=on]:bg-primary/15 data-[state=on]:text-primary cursor-pointer"
          >
            <ListOrdered className="size-3.5" />
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                disabled={isDisabled}
                className="size-4 p-0 text-muted-foreground hover:text-foreground cursor-pointer"
                aria-label="Numbered List Styles"
              >
                <ChevronDown className="size-3" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-56 text-xs">
              <DropdownMenuLabel className="text-xs">Numbering & Outline Style</DropdownMenuLabel>
              <DropdownMenuItem
                onClick={() => {
                  runEditorCommand((ed) => {
                    if (!ed.isActive("orderedList")) ed.chain().focus().toggleOrderedList().run();
                    ed.chain().focus().setOrderedListStyle("outline").run();
                  });
                }}
                className="gap-2 cursor-pointer font-medium text-primary"
              >
                <span className="font-mono text-xs">1.1</span>
                <span>Outline (1., 1.1, 1.1.1)</span>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={() => {
                  runEditorCommand((ed) => {
                    if (!ed.isActive("orderedList")) ed.chain().focus().toggleOrderedList().run();
                    ed.chain().focus().setOrderedListStyle("decimal").run();
                  });
                }}
                className="gap-2 cursor-pointer"
              >
                <span className="font-mono text-xs">1.</span>
                <span>Standard Decimal (1, 2, 3)</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => {
                  runEditorCommand((ed) => {
                    if (!ed.isActive("orderedList")) ed.chain().focus().toggleOrderedList().run();
                    ed.chain().focus().setOrderedListStyle("alpha-lower").run();
                  });
                }}
                className="gap-2 cursor-pointer"
              >
                <span className="font-mono text-xs">a.</span>
                <span>Lower Alphabetical (a, b, c)</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => {
                  runEditorCommand((ed) => {
                    if (!ed.isActive("orderedList")) ed.chain().focus().toggleOrderedList().run();
                    ed.chain().focus().setOrderedListStyle("alpha-upper").run();
                  });
                }}
                className="gap-2 cursor-pointer"
              >
                <span className="font-mono text-xs">A.</span>
                <span>Upper Alphabetical (A, B, C)</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => {
                  runEditorCommand((ed) => {
                    if (!ed.isActive("orderedList")) ed.chain().focus().toggleOrderedList().run();
                    ed.chain().focus().setOrderedListStyle("roman-lower").run();
                  });
                }}
                className="gap-2 cursor-pointer"
              >
                <span className="font-mono text-xs">i.</span>
                <span>Lower Roman (i, ii, iii)</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => {
                  runEditorCommand((ed) => {
                    if (!ed.isActive("orderedList")) ed.chain().focus().toggleOrderedList().run();
                    ed.chain().focus().setOrderedListStyle("roman-upper").run();
                  });
                }}
                className="gap-2 cursor-pointer"
              >
                <span className="font-mono text-xs">I.</span>
                <span>Upper Roman (I, II, III)</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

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
              variant="ghost"
              size="icon-xs"
              disabled={isDisabled}
              aria-label="Text Alignment"
              title="Text Alignment"
              className="size-8 p-0 text-muted-foreground hover:text-foreground cursor-pointer"
            >
              <AlignLeft className="size-3.5" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-40 text-xs">
            <DropdownMenuLabel className="text-xs">Alignment</DropdownMenuLabel>
            <DropdownMenuItem
              onClick={() => runEditorCommand((ed) => ed.chain().focus().setTextAlign("left").run())}
              className="gap-2 cursor-pointer"
            >
              <AlignLeft className="size-3.5" />
              <span>Left</span>
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => runEditorCommand((ed) => ed.chain().focus().setTextAlign("center").run())}
              className="gap-2 cursor-pointer"
            >
              <AlignCenter className="size-3.5" />
              <span>Center</span>
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => runEditorCommand((ed) => ed.chain().focus().setTextAlign("right").run())}
              className="gap-2 cursor-pointer"
            >
              <AlignRight className="size-3.5" />
              <span>Right</span>
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => runEditorCommand((ed) => ed.chain().focus().setTextAlign("justify").run())}
              className="gap-2 cursor-pointer"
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
          variant="ghost"
          size="sm"
          disabled={isDisabled}
          title="Clear formatting"
          onMouseDown={(e) => {
            e.preventDefault();
            runEditorCommand((ed) => ed.chain().focus().unsetAllMarks().clearNodes().run());
          }}
          className="h-8 px-2 text-xs text-muted-foreground hover:text-foreground gap-1"
        >
          <RemoveFormatting className="size-3.5" />
          <span className="hidden sm:inline">Clear</span>
        </Button>

        <Separator orientation="vertical" className="h-5 mx-1" />

        {/* Table Tools: Insert Table & Table Actions */}
        <div className="inline-flex items-center rounded-md border border-input p-0.5 bg-background gap-0.5">
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            disabled={isDisabled}
            aria-label="Insert Table"
            title="Insert Table (3x3)"
            data-state={hasTable ? "on" : "off"}
            onMouseDown={(e) => {
              e.preventDefault();
              runEditorCommand((ed) =>
                ed.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()
              );
            }}
            className="size-7 p-0 text-xs text-muted-foreground hover:text-foreground data-[state=on]:bg-primary/15 data-[state=on]:text-primary cursor-pointer"
          >
            <Table2 className="size-3.5" />
          </Button>

          {hasTable && (
            <div className="flex items-center gap-0.5 border-l border-border/60 pl-1 animate-in fade-in duration-150">
              <Button
                type="button"
                variant="ghost"
                size="xs"
                className="h-6 px-1.5 text-xs font-semibold hover:bg-muted cursor-pointer"
                title="Add Row Below"
                onMouseDown={(e) => {
                  e.preventDefault();
                  runEditorCommand((ed) => ed.chain().focus().addRowAfter().run());
                }}
              >
                +Row
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="xs"
                className="h-6 px-1.5 text-xs font-semibold hover:bg-muted cursor-pointer"
                title="Add Column Right"
                onMouseDown={(e) => {
                  e.preventDefault();
                  runEditorCommand((ed) => ed.chain().focus().addColumnAfter().run());
                }}
              >
                +Col
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="xs"
                className="h-6 px-1 text-xs text-destructive hover:bg-destructive/10 cursor-pointer"
                title="Delete Row"
                onMouseDown={(e) => {
                  e.preventDefault();
                  runEditorCommand((ed) => ed.chain().focus().deleteRow().run());
                }}
              >
                -Row
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="xs"
                className="h-6 px-1 text-xs text-destructive hover:bg-destructive/10 cursor-pointer"
                title="Delete Column"
                onMouseDown={(e) => {
                  e.preventDefault();
                  runEditorCommand((ed) => ed.chain().focus().deleteColumn().run());
                }}
              >
                -Col
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                className="size-6 text-destructive hover:bg-destructive/10 cursor-pointer"
                title="Delete Table"
                onMouseDown={(e) => {
                  e.preventDefault();
                  runEditorCommand((ed) => ed.chain().focus().deleteTable().run());
                }}
              >
                <Trash2 className="size-3" />
              </Button>
            </div>
          )}
        </div>

        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          disabled={isDisabled}
          aria-label="Insert Page Break"
          title="Insert page break — in a table cell: above content starts the table on a new page, below content breaks after it"
          onMouseDown={(e) => {
            e.preventDefault();
            runEditorCommand((ed) => ed.chain().focus().setPageBreak().run());
          }}
          className="size-8 p-0 text-muted-foreground hover:text-foreground cursor-pointer"
        >
          <SeparatorHorizontal className="size-3.5" />
        </Button>
      </div>

      {/* Right Group: Active Field Status & Extra Actions */}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {isEditorActive ? (
          <div className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-muted/40 border border-border/70 text-xs text-muted-foreground select-none shrink-0 animate-in fade-in duration-200">
            <span className="size-1.5 rounded-full bg-primary animate-pulse shrink-0" />
            <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Editing:</span>
            <span className="font-medium text-foreground text-xs truncate max-w-[170px]">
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
