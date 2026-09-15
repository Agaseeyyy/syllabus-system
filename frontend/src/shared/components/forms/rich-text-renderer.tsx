"use client";

import { useEffect } from "react";
import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Table } from "@tiptap/extension-table";
import { TableRow } from "@tiptap/extension-table-row";
import { TableCell } from "@tiptap/extension-table-cell";
import { TableHeader } from "@tiptap/extension-table-header";
import { IndentParagraph } from "./tiptap-indent-extension";
import TextAlign from "@tiptap/extension-text-align";
import { Superscript, Subscript } from "./tiptap-sub-super-extensions";
import { PageBreak } from "./tiptap-page-break";
import {
  CustomBulletList,
  CustomOrderedList,
} from "./tiptap-custom-lists";
import { useTemplateFont } from "@/modules/syllabus/components/editor/template-font-context";
import { cn } from "@/shared/utils/utils";
import { plainTextToHtml } from "@/shared/utils/rich-text";

const EMPTY_HTML = "<p></p>";

export function RichTextRenderer({
  value,
  className,
  fontFamily,
}: {
  value: string;
  className?: string;
  fontFamily?: string;
}) {
  const resolvedFont = fontFamily ?? useTemplateFont();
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
      Superscript,
      Subscript,
      IndentParagraph.configure({
        indentSize: 20,
        maxIndent: 8,
        minIndent: 0,
      }),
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
      PageBreak,
    ],
    content: plainTextToHtml(value) || EMPTY_HTML,
    editable: false,
    immediatelyRender: false,
    editorProps: {
      attributes: {
        class: cn(
          "text-sm text-left",
          className,
        ),
        ...(resolvedFont
          ? { style: `font-family: ${resolvedFont};` }
          : {}),
      },
    },
  });

  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    const nextHtml = plainTextToHtml(value) || EMPTY_HTML;
    if (editor.getHTML() !== nextHtml) {
      editor.commands.setContent(nextHtml, { emitUpdate: false });
    }
  }, [editor, value]);

  if (!editor) return null;
  return (
    <div className="min-w-0 max-w-full overflow-x-auto">
      <EditorContent editor={editor} className="min-w-0 max-w-full" />
    </div>
  );
}