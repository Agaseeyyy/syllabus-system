"use client";

import type { Editor } from "@tiptap/react";
import {
  Bold,
  Italic,
  Indent,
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

import { Button } from "@/shared/components/ui/button";
import { Separator } from "@/shared/components/ui/separator";
import { ToggleGroup, ToggleGroupItem } from "@/shared/components/ui/toggle-group";
import { RichTextListControls } from "./rich-text-list-controls";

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

      <RichTextListControls editor={editor} disabled={disabled} />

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
