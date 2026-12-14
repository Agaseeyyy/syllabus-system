"use client";

import { useCallback, useEffect, useRef } from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Placeholder from "@tiptap/extension-placeholder";
import { Table } from "@tiptap/extension-table";
import { TableRow } from "@tiptap/extension-table-row";
import { TableCell } from "@tiptap/extension-table-cell";
import { TableHeader } from "@tiptap/extension-table-header";
import { IndentParagraph } from "./tiptap-indent-extension";
import { PageBreak } from "./tiptap-page-break";
import TextAlign from "@tiptap/extension-text-align";
import { Superscript, Subscript } from "./tiptap-sub-super-extensions";
import { CustomBulletList, CustomOrderedList } from "./tiptap-custom-lists";
import { ImportedTextStyle, ImportedParagraphSpacing, ImportedListSpacing } from "./tiptap-imported-formatting";
import { AnnotationMark } from "./tiptap-annotation-mark";
import { useTemplateFont } from "./template-font-context";
import { useAnnotationDimensions } from "./annotation-dimensions-context";

import { cn } from "@/shared/utils/utils";
import { plainTextToHtml, getActiveMarks, normalizeContentTypography, getImportedListDisplayOrigin } from "@/shared/utils/rich-text";
import { useActiveEditorOptional } from "./active-editor-context";
import { RichTextToolbar } from "./rich-text-toolbar";
import { RichTextAnnotationControls } from "./rich-text-annotation-controls";
import { normalizeEditorHtml } from "./rich-text-normalize";

type RichTextEditorProps = {
  defaultAlignment?: "left" | "center" | "right" | "justify";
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
  defaultAlignment,
}: RichTextEditorProps) {
  const lastEmitted = useRef(value);
  const emitTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const templateFont = useTemplateFont();
  const annotationDimensions = useAnnotationDimensions();
  const resolvedFont = fontFamily ?? templateFont;
  const activeEditorCtx = useActiveEditorOptional();

  const scheduleEmit = useCallback(
    (html: string) => {
      if (emitTimer.current) clearTimeout(emitTimer.current);
      emitTimer.current = setTimeout(() => {
        emitTimer.current = null;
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
      ImportedTextStyle,
      ImportedParagraphSpacing,
      AnnotationMark.configure({ annotationDimensions }),
      ImportedListSpacing,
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
        // Keep automatic defaults out of saved HTML so list/layout defaults
        // remain distinguishable from an explicit toolbar alignment.
        defaultAlignment: null,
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
    content: normalizeContentTypography(plainTextToHtml(value)) || EMPTY_HTML,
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
          "px-3 py-2 text-sm outline-none",
          variant === "inline" ? "min-h-10" : "min-h-24 rounded-b-lg"
        ),
        style: `text-align: ${defaultAlignment ?? "justify"};${resolvedFont ? `font-family: ${resolvedFont};` : ""}`,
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
    onBlur() {
      // Saving can move focus before the debounced update reaches the form.
      if (emitTimer.current) {
        clearTimeout(emitTimer.current);
        emitTimer.current = null;
        onChange(lastEmitted.current);
      }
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
            "[data-radix-popper-content-wrapper], [data-word-ribbon-toolbar] [data-state='open'], [data-list-spacing-dialog]",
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
    const next = normalizeContentTypography(plainTextToHtml(value)) || EMPTY_HTML;
    if (editor.getHTML() !== next) {
      editor.commands.setContent(next, { emitUpdate: false });
    }
    lastEmitted.current = value;
  }, [editor, value]);

  if (!editor) {
    return null;
  }

  const activeMarks = getActiveMarks(editor);

  const hasTable = Boolean(value?.includes("<table") || editor.isActive("table"));
  const shouldRenderToolbar =
    showToolbar !== "never" &&
    showToolbar !== "external" &&
    (showToolbar === "always" || hasTable || variant === "default");

  return (
    <div
      style={{ "--rich-font": resolvedFont,
        "--list-display-origin": `${getImportedListDisplayOrigin(value)}pt`,
        "--field-text-align": defaultAlignment } as React.CSSProperties}
      className={cn(
        "group min-w-0 max-w-full overflow-hidden rounded-lg border border-input bg-background focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50 font-(family-name:--rich-font) transition-all",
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
          <RichTextToolbar editor={editor} disabled={disabled} activeMarks={activeMarks} />
        </div>
      )}

      {/* A focus-gated toolbar would hide the only explanation of the highlight
          layer until the field is clicked, so the group gets its own row that
          stays visible at rest (the buttons disable themselves when unfocused). */}
      {showToolbar !== "never" && showToolbar !== "external" && showToolbar === "focus" && !hasTable && (
        <div className="flex flex-wrap items-center gap-1 border-b bg-muted/20 px-2 py-1">
          <RichTextAnnotationControls editor={editor} disabled={disabled} />
        </div>
      )}

      <div className="min-w-0 max-w-full overflow-x-auto">
        <EditorContent editor={editor} className="min-w-0 max-w-full" />
      </div>
    </div>
  );
}
