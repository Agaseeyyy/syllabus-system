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
} from "lucide-react";
import { IndentParagraph } from "./tiptap-indent-extension";
import { Superscript, Subscript } from "./tiptap-sub-super-extensions";
import {
  CustomBulletList,
  CustomOrderedList,
  type BulletListStyle,
  type OrderedListStyle,
} from "./tiptap-custom-lists";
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
  const resolvedFont = fontFamily ?? useTemplateFont();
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
      Placeholder.configure({
        placeholder,
      }),
    ],
    content: plainTextToHtml(value) || EMPTY_HTML,
    editable: !disabled,
    immediatelyRender: false,
    autofocus: autofocus ?? false,
    editorProps: {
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
      activeEditorCtx?.setActiveEditor(editor, fieldLabel);
    },
    onBlur({ editor }) {
      onBlur?.();
    },
  });

  useEffect(() => {
    if (!editor) return;
    editor.setEditable(!disabled);
  }, [disabled, editor]);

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
              <DropdownMenuLabel className="text-[11px]">Bullet Style</DropdownMenuLabel>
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
              <DropdownMenuLabel className="text-[11px]">Numbering & Outline Style</DropdownMenuLabel>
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

function normalizeEditorHtml(html: string) {
  return html === EMPTY_HTML ? "" : html;
}
