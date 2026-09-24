"use client";

import type { Editor } from "@tiptap/react";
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
  ChevronDown,
} from "lucide-react";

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

type RichTextToolbarProps = {
  editor: Editor;
  disabled: boolean;
  activeMarks: string[];
};

export function RichTextToolbar({ editor, disabled, activeMarks }: RichTextToolbarProps) {
  return (
    <>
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
    </>
  );
}
