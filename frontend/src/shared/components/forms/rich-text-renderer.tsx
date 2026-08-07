"use client";

import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { IndentParagraph } from "./tiptap-indent-extension";
import { cn } from "@/shared/utils/utils";
import { plainTextToHtml } from "@/shared/utils/rich-text";

const EMPTY_HTML = "<p></p>";

export function RichTextRenderer({
  value,
  className,
}: {
  value: string;
  className?: string;
}) {
  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        paragraph: false,
        heading: false,
        blockquote: false,
        code: false,
        codeBlock: false,
        horizontalRule: false,
      }),
      IndentParagraph.configure({
        indentSize: 20,
        maxIndent: 8,
        minIndent: 0,
      }),
    ],
    content: plainTextToHtml(value) || EMPTY_HTML,
    editable: false,
    immediatelyRender: false,
    editorProps: {
      attributes: {
        class: cn(
          "text-sm prose-headings:m-0 prose-p:m-0 prose-ul:my-1 prose-ol:my-1 [&_p]:ml-0! [&_p]:pl-0! [&_p]:indent-0! [&_p]:text-left [&_div]:ml-0! [&_div]:pl-0! [&_div]:indent-0! [&_div]:text-left",
          className,
        ),
      },
    },
  });

  if (!editor) return null;
  return <EditorContent editor={editor} />;
}