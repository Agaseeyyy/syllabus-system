"use client";

import { useCallback, useEffect, useRef } from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Placeholder from "@tiptap/extension-placeholder";
import { Table } from "@tiptap/extension-table";
import { TableRow } from "@tiptap/extension-table-row";
import { TableCell } from "@tiptap/extension-table-cell";
import { TableHeader } from "@tiptap/extension-table-header";
import {
  Bold,
  Italic,
  Indent,
  List,
  ListOrdered,
  Outdent,
  RemoveFormatting,
  Strikethrough,
  Subscript as SubscriptIcon,
  Superscript as SuperscriptIcon,
  Table2,
  Trash2,
  UnderlineIcon,
  SeparatorHorizontal,
} from "lucide-react";
import { IndentParagraph } from "./tiptap-indent-extension";
import { PageBreak } from "./tiptap-page-break";
import TextAlign from "@tiptap/extension-text-align";
import { Superscript, Subscript } from "./tiptap-sub-super-extensions";
import {
  CustomBulletList,
  CustomOrderedList,
  type BulletListStyle,
  type OrderedListStyle,
} from "./tiptap-custom-lists";
import { useTemplateFont } from "./template-font-context";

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
import { ChevronDown, Check } from "lucide-react";
import { cn } from "@/shared/utils/utils";
import { plainTextToHtml } from "@/shared/utils/rich-text";
import { useActiveEditorOptional } from "./active-editor-context";

type RichTextEditorProps = {
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  variant?: "default" | "inline";
  showToolbar?: "always" | "focus" | "never" | "external";
  fieldLabel?: string;
  fontFamily?: string;
  autofocus?: boolean | "start" | "end" | "all";
};

const EMPTY_HTML = "<p></p>";

export function RichTextEditor({
  value,
  onChange,
  onBlur,
  placeholder,
  disabled = false,
  className,
  variant = "default",
  showToolbar = "always",
  fieldLabel,
  fontFamily,
  autofocus,
}: RichTextEditorProps) {
  const lastEmitted = useRef(value);
  const emitTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const templateFont = useTemplateFont();
  const resolvedFont = fontFamily ?? templateFont;
  const activeEditorCtx = useActiveEditorOptional();

  const scheduleEmit = useCallback(
    (html: string) => {
      if (emitTimer.current) clearTimeout(emitTimer.current);
      emitTimer.current = setTimeout(() => {
        if (lastEmitted.current === html) onChange(html);
      }, 250);
    },
    [onChange],
  );

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        paragraph: false,
        heading: false,
        blockquote: false,
        code: false,
        codeBlock: false,
        horizontalRule: false,
        bulletList: false,
        orderedList: false,
      }),
      CustomBulletList,
      CustomOrderedList,
      IndentParagraph.configure({
        indentSize: 20,
        maxIndent: 8,
        minIndent: 0,
      }),
      // Applies text-align to paragraphs (IndentParagraph keeps name
      // "paragraph") and table cells/headers. Its setTextAlign command is
      // the single command for all aligned nodes — do not declare another
      // one on IndentParagraph or they shadow each other.
      TextAlign.configure({
        types: ["paragraph", "tableCell", "tableHeader", "heading"],
      }),
      Table.configure({
        resizable: true,
        HTMLAttributes: {
          class: "border-collapse table-fixed",
        },
      }),
      TableRow,
      TableHeader,
      TableCell,
      Superscript,
      Subscript,
      PageBreak,
      Placeholder.configure({
        placeholder,
      }),
    ],
    content: plainTextToHtml(value) || EMPTY_HTML,
    editable: !disabled,
    immediatelyRender: false,
    autofocus: autofocus ?? false,
    editorProps: {
      handleDOMEvents: {
        keydown: (_view, event) => {
          if (
            (event.key === "b" || event.key === "B") &&
            (event.ctrlKey || event.metaKey)
          ) {
            // Stop propagation so global window listeners (like Sidebar toggle) do not intercept Ctrl+B
            event.stopPropagation();
          }
          return false;
        },
      },
      attributes: {
        class: cn(
          "px-3 py-2 text-sm outline-none text-left",
          variant === "inline" ? "min-h-10" : "min-h-24 rounded-b-lg"
        ),
        ...(resolvedFont
          ? { style: `font-family: ${resolvedFont};` }
          : {}),
      },
    },
    onUpdate({ editor }) {
      const html = normalizeEditorHtml(editor.getHTML());
      lastEmitted.current = html;
      scheduleEmit(html);
    },
    onFocus({ editor }) {
      activeEditorCtxRef.current?.setActiveEditor(editor, fieldLabel);
    },
    onBlur({ editor }) {
      // When showToolbar="external", the shared ribbon operates on this
      // editor after focus has moved to it (Radix dropdowns grab focus on
      // open by design). Closing the host cell on blur would unmount the
      // editor mid-interaction, so the blur callback is deferred: it only
      // runs when focus settles somewhere that is NOT the ribbon.
      if (showToolbar === "external") {
        window.setTimeout(() => {
          const active = document.activeElement;
          const ribbonHasFocus =
            active instanceof Element &&
            !!active.closest("[data-word-ribbon-toolbar]");
          // A Radix dropdown/popper open from the ribbon counts as ribbon
          // interaction even though focus sits in the portal content. Check
          // both the portal wrapper and any trigger marked open — the popper
          // element can lag the click by a frame on first open.
          const popperOpen = !!document.querySelector(
            "[data-radix-popper-content-wrapper], [data-word-ribbon-toolbar] [data-state='open']",
          );
          if (ribbonHasFocus || popperOpen) return;
          onBlur?.();
        }, 0);
        return;
      }
      onBlur?.();
    },
  });

  const activeEditorCtxRef = useRef(activeEditorCtx);
  const editorRef = useRef(editor);
  // Latest-value refs for the tiptap callbacks and the unmount cleanup below,
  // which are created once and must not close over a stale editor/context.
  // Written in an effect rather than during render: a render React discards
  // must not leave its values behind in the refs.
  useEffect(() => {
    activeEditorCtxRef.current = activeEditorCtx;
    editorRef.current = editor;
  });

  // If autofocus activated on mount, register as active editor
  useEffect(() => {
    if (editor && editor.isFocused) {
      activeEditorCtxRef.current?.setActiveEditor(editor, fieldLabel);
    }
  }, [editor, fieldLabel]);

  useEffect(() => {
    if (!editor) return;
    editor.setEditable(!disabled);
  }, [disabled, editor]);

  // Clear active editor ONLY when this editor instance unmounts
  useEffect(() => {
    return () => {
      const ctx = activeEditorCtxRef.current;
      const ed = editorRef.current;
      if (ctx?.activeEditor === ed) {
        ctx.setActiveEditor(null, null);
      }
    };
  }, []);

  useEffect(() => {
    if (!editor) return;
    if (value === lastEmitted.current) return;
    const next = plainTextToHtml(value) || EMPTY_HTML;
    if (editor.getHTML() !== next) {
      editor.commands.setContent(next, { emitUpdate: false });
    }
    lastEmitted.current = value;
  }, [editor, value]);

  if (!editor) {
    return null;
  }

  const activeMarks = [
    editor.isActive("bold") ? "bold" : null,
    editor.isActive("italic") ? "italic" : null,
    editor.isActive("underline") ? "underline" : null,
    editor.isActive("strike") ? "strike" : null,
    editor.isActive("superscript") ? "superscript" : null,
    editor.isActive("subscript") ? "subscript" : null,
    editor.isActive("bulletList") ? "bulletList" : null,
    editor.isActive("orderedList") ? "orderedList" : null,
  ].filter(Boolean) as string[];

  const hasTable = Boolean(value?.includes("<table") || editor.isActive("table"));
  const shouldRenderToolbar =
    showToolbar !== "never" &&
    showToolbar !== "external" &&
    (showToolbar === "always" || hasTable || variant === "default");

  return (
    <div
      style={resolvedFont ? { fontFamily: resolvedFont } : undefined}
      className={cn(
        "group min-w-0 max-w-full overflow-hidden rounded-lg border border-input bg-background focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50 transition-all",
        disabled && "opacity-50",
        className,
      )}
    >
      {shouldRenderToolbar && (
        <div
          className={cn(
            "flex flex-wrap items-center gap-1 border-b bg-muted/20 px-2 py-1 select-none",
            showToolbar === "focus" && !hasTable && "hidden group-focus-within:flex"
          )}
        >
        <ToggleGroup type="multiple" value={activeMarks} size="sm">
          <ToggleGroupItem
            value="bold"
            aria-label="Bold"
            onClick={() => editor.chain().focus().toggleBold().run()}
          >
            <Bold data-icon="inline-start" />
          </ToggleGroupItem>
          <ToggleGroupItem
            value="italic"
            aria-label="Italic"
            onClick={() => editor.chain().focus().toggleItalic().run()}
          >
            <Italic data-icon="inline-start" />
          </ToggleGroupItem>
          <ToggleGroupItem
            value="underline"
            aria-label="Underline"
            onClick={() => editor.chain().focus().toggleUnderline().run()}
          >
            <UnderlineIcon data-icon="inline-start" />
          </ToggleGroupItem>
          <ToggleGroupItem
            value="strike"
            aria-label="Strikethrough"
            onClick={() => editor.chain().focus().toggleStrike().run()}
          >
            <Strikethrough data-icon="inline-start" />
          </ToggleGroupItem>
          <ToggleGroupItem
            value="superscript"
            aria-label="Superscript (Ctrl+.)"
            title="Superscript (Ctrl+.)"
            onClick={() => editor.chain().focus().toggleSuperscript().run()}
          >
            <SuperscriptIcon data-icon="inline-start" />
          </ToggleGroupItem>
          <ToggleGroupItem
            value="subscript"
            aria-label="Subscript (Ctrl+,)"
            title="Subscript (Ctrl+,)"
            onClick={() => editor.chain().focus().toggleSubscript().run()}
          >
            <SubscriptIcon data-icon="inline-start" />
          </ToggleGroupItem>
        </ToggleGroup>

        <Separator orientation="vertical" className="h-6" />

        {/* Bullet List with Marker Dropdown */}
        <div className="inline-flex items-center rounded-md border border-input p-0.5 bg-background">
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label="Bullet List"
            title="Bullet List"
            disabled={disabled}
            data-state={editor.isActive("bulletList") ? "on" : "off"}
            onClick={() => editor.chain().focus().toggleBulletList().run()}
            className="size-7 p-0 data-[state=on]:bg-primary/15 data-[state=on]:text-primary"
          >
            <List className="size-3.5" />
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                disabled={disabled}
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
                  if (!editor.isActive("bulletList")) editor.chain().focus().toggleBulletList().run();
                  editor.chain().focus().setBulletListStyle("disc").run();
                }}
                className="gap-2 cursor-pointer"
              >
                <span className="font-mono text-sm">•</span>
                <span>Bullet (Disc)</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => {
                  if (!editor.isActive("bulletList")) editor.chain().focus().toggleBulletList().run();
                  editor.chain().focus().setBulletListStyle("circle").run();
                }}
                className="gap-2 cursor-pointer"
              >
                <span className="font-mono text-sm">◦</span>
                <span>Hollow Circle</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => {
                  if (!editor.isActive("bulletList")) editor.chain().focus().toggleBulletList().run();
                  editor.chain().focus().setBulletListStyle("square").run();
                }}
                className="gap-2 cursor-pointer"
              >
                <span className="font-mono text-sm">▪</span>
                <span>Solid Square</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => {
                  if (!editor.isActive("bulletList")) editor.chain().focus().toggleBulletList().run();
                  editor.chain().focus().setBulletListStyle("dash").run();
                }}
                className="gap-2 cursor-pointer"
              >
                <span className="font-mono text-sm">–</span>
                <span>Hyphen / Dash</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => {
                  if (!editor.isActive("bulletList")) editor.chain().focus().toggleBulletList().run();
                  editor.chain().focus().setBulletListStyle("check").run();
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
            disabled={disabled}
            data-state={editor.isActive("orderedList") ? "on" : "off"}
            onClick={() => editor.chain().focus().toggleOrderedList().run()}
            className="size-7 p-0 data-[state=on]:bg-primary/15 data-[state=on]:text-primary"
          >
            <ListOrdered className="size-3.5" />
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                disabled={disabled}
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
                  if (!editor.isActive("orderedList")) editor.chain().focus().toggleOrderedList().run();
                  editor.chain().focus().setOrderedListStyle("outline").run();
                }}
                className="gap-2 cursor-pointer font-medium text-primary"
              >
                <span className="font-mono text-xs">1.1</span>
                <span>Outline (1., 1.1, 1.1.1)</span>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={() => {
                  if (!editor.isActive("orderedList")) editor.chain().focus().toggleOrderedList().run();
                  editor.chain().focus().setOrderedListStyle("decimal").run();
                }}
                className="gap-2 cursor-pointer"
              >
                <span className="font-mono text-xs">1.</span>
                <span>Standard Decimal (1, 2, 3)</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => {
                  if (!editor.isActive("orderedList")) editor.chain().focus().toggleOrderedList().run();
                  editor.chain().focus().setOrderedListStyle("alpha-lower").run();
                }}
                className="gap-2 cursor-pointer"
              >
                <span className="font-mono text-xs">a.</span>
                <span>Lower Alphabetical (a, b, c)</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => {
                  if (!editor.isActive("orderedList")) editor.chain().focus().toggleOrderedList().run();
                  editor.chain().focus().setOrderedListStyle("alpha-upper").run();
                }}
                className="gap-2 cursor-pointer"
              >
                <span className="font-mono text-xs">A.</span>
                <span>Upper Alphabetical (A, B, C)</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => {
                  if (!editor.isActive("orderedList")) editor.chain().focus().toggleOrderedList().run();
                  editor.chain().focus().setOrderedListStyle("roman-lower").run();
                }}
                className="gap-2 cursor-pointer"
              >
                <span className="font-mono text-xs">i.</span>
                <span>Lower Roman (i, ii, iii)</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => {
                  if (!editor.isActive("orderedList")) editor.chain().focus().toggleOrderedList().run();
                  editor.chain().focus().setOrderedListStyle("roman-upper").run();
                }}
                className="gap-2 cursor-pointer"
              >
                <span className="font-mono text-xs">I.</span>
                <span>Upper Roman (I, II, III)</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        <Separator orientation="vertical" className="h-6" />

        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => editor.chain().focus().indent().run()}
          disabled={disabled}
        >
          <Indent data-icon="inline-start" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => editor.chain().focus().outdent().run()}
          disabled={disabled}
        >
          <Outdent data-icon="inline-start" />
        </Button>

        <Separator orientation="vertical" className="h-6" />

        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() =>
            editor
              .chain()
              .focus()
              .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
              .run()
          }
          disabled={disabled}
          aria-label="Insert table"
          title="Insert table"
        >
          <Table2 data-icon="inline-start" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => editor.chain().focus().addRowAfter().run()}
          disabled={disabled || !editor.isActive("table")}
          title="Add row"
        >
          <span className="text-xs font-semibold">+Row</span>
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => editor.chain().focus().addColumnAfter().run()}
          disabled={disabled || !editor.isActive("table")}
          title="Add column"
        >
          <span className="text-xs font-semibold">+Col</span>
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => editor.chain().focus().deleteTable().run()}
          disabled={disabled || !editor.isActive("table")}
          title="Delete table"
        >
          <Trash2 data-icon="inline-start" />
        </Button>

        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => editor.chain().focus().setPageBreak().run()}
          disabled={disabled}
          aria-label="Insert page break"
          title="Insert page break (Ctrl+Shift+Enter) — in a table cell: above content starts the table on a new page, below content breaks after it"
        >
          <SeparatorHorizontal data-icon="inline-start" />
        </Button>

        <Separator orientation="vertical" className="h-6" />

        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() =>
            editor.chain().focus().unsetAllMarks().clearNodes().run()
          }
          disabled={disabled}
        >
          <RemoveFormatting data-icon="inline-start" />
          Clear
        </Button>
      </div>
      )}

      <div className="min-w-0 max-w-full overflow-x-auto">
        <EditorContent editor={editor} className="min-w-0 max-w-full" />
      </div>
    </div>
  );
}

function normalizeEditorHtml(html: string): string {
  if (!html || html === EMPTY_HTML) return "";
  if (!html.includes("<table")) return html;

  // Normalize table column widths to proportional percentages so they remain
  // responsive, consistent, and don't warp when toggling the preview pane.
  return html.replace(/<table\b([^>]*)>([\s\S]*?)<\/table>/gi, (match, tblAttrs, tblInner) => {
    const firstTrMatch = tblInner.match(/<tr[^>]*>([\s\S]*?)<\/tr>/i);
    if (!firstTrMatch) return match;

    const tdMatches = firstTrMatch[1].match(/<t[dh]\b[^>]*>/gi) || [];
    const nCols = tdMatches.length;
    if (nCols <= 0) return match;

    const colgroupMatch = tblInner.match(/<colgroup[^>]*>([\s\S]*?)<\/colgroup>/i);
    const explicitWidths: (number | null)[] = new Array(nCols).fill(null);
    let explicitCount = 0;
    let totalExplicit = 0;

    if (colgroupMatch) {
      const colRegex = /<col\b([^>]*)>/gi;
      let colM: RegExpExecArray | null;
      let colIdx = 0;
      while ((colM = colRegex.exec(colgroupMatch[1])) !== null && colIdx < nCols) {
        const attrs = colM[1];
        const hasOnlyMinWidth = /min-width/i.test(attrs) && !/(?:^|[;\s"'])width:\s*[0-9.]+/i.test(attrs);
        const styleWidthM = attrs.match(/(?:^|[;\s"'])width:\s*([0-9.]+)(px|%|pt)?/i);
        const widthAttrM = attrs.match(/\bwidth=["']([0-9.]+)(px|%|pt)?["']/i);
        if (!hasOnlyMinWidth && styleWidthM) {
          const w = parseFloat(styleWidthM[1]);
          if (!isNaN(w) && w > 0) {
            explicitWidths[colIdx] = w;
            explicitCount++;
            totalExplicit += w;
          }
        } else if (widthAttrM) {
          const w = parseFloat(widthAttrM[1]);
          if (!isNaN(w) && w > 0) {
            explicitWidths[colIdx] = w;
            explicitCount++;
            totalExplicit += w;
          }
        }
        colIdx++;
      }
    }

    if (explicitCount === 0) {
      let cIdx = 0;
      const tdAttrRegex = /<t[dh]\b([^>]*)>/gi;
      let tdM: RegExpExecArray | null;
      while ((tdM = tdAttrRegex.exec(firstTrMatch[1])) !== null && cIdx < nCols) {
        const attrs = tdM[1];
        const colwidthM = attrs.match(/colwidth=["']([0-9,]+)["']/i);
        if (colwidthM) {
          const w = parseFloat(colwidthM[1].split(",")[0]);
          if (!isNaN(w) && w > 0) {
            explicitWidths[cIdx] = w;
            explicitCount++;
            totalExplicit += w;
          }
        }
        cIdx++;
      }
    }

    let colPercentages: number[] = [];
    if (explicitCount === 0) {
      const equalPct = Math.floor(100 / nCols);
      for (let c = 0; c < nCols; c++) {
        colPercentages.push(c === nCols - 1 ? 100 - equalPct * (nCols - 1) : equalPct);
      }
    } else if (explicitCount === nCols) {
      colPercentages = explicitWidths.map((w) => Math.round(((w ?? 0) / totalExplicit) * 100));
      const sumPct = colPercentages.reduce((a, b) => a + b, 0);
      if (sumPct !== 100 && colPercentages.length > 0) {
        colPercentages[colPercentages.length - 1] += 100 - sumPct;
      }
    } else {
      const unconstrainedCount = nCols - explicitCount;
      const baseEditorWidth = Math.max(700, totalExplicit + unconstrainedCount * 150);
      const remainingWidth = Math.max(unconstrainedCount * 80, baseEditorWidth - totalExplicit);
      const flexColWidth = remainingWidth / unconstrainedCount;
      const finalWidths = explicitWidths.map((w) => (w !== null ? w : flexColWidth));
      const totalW = finalWidths.reduce((sum, w) => sum + w, 0);
      colPercentages = finalWidths.map((w) => Math.round((w / totalW) * 100));
      const sumPct = colPercentages.reduce((a, b) => a + b, 0);
      if (sumPct !== 100 && colPercentages.length > 0) {
        colPercentages[colPercentages.length - 1] += 100 - sumPct;
      }
    }

    const newCols = colPercentages.map((pct) => `<col style="width: ${pct}%;">`).join("");
    const newColgroup = `<colgroup>${newCols}</colgroup>`;

    let newInner = tblInner;
    if (colgroupMatch) {
      newInner = newInner.replace(/<colgroup[^>]*>[\s\S]*?<\/colgroup>/i, newColgroup);
    } else {
      newInner = newColgroup + newInner;
    }

    const cleanTblAttrs = tblAttrs.replace(/style=["'][^"']*min-width:[^"']*["']/i, "").trim();
    return `<table ${cleanTblAttrs}>${newInner}</table>`;
  });
}
