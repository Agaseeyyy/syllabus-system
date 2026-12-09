"use client";

import type { Editor } from "@tiptap/react";
import { useEditorState } from "@tiptap/react";

import { ToggleGroup, ToggleGroupItem } from "@/shared/components/ui/toggle-group";
import { ANNOTATION_DIMENSIONS, type AnnotationKey } from "@syllabus-system/shared";
import { cn } from "@/shared/utils/utils";

type RichTextAnnotationControlsProps = {
  editor: Editor;
  disabled?: boolean;
  /** Ribbon wrapper: keeps the focus and read-only guards in one place. */
  runEditorCommand?: (callback: (editor: Editor) => void) => void;
};

/**
 * SDG / GAD / AI toggles for the manual annotation layer. Shared by the inline
 * editor toolbar and the Word ribbon, so the mark is reachable on every
 * rich-text surface with the same active state and the same swatch colours.
 */
export function RichTextAnnotationControls({
  editor,
  disabled = false,
  runEditorCommand,
}: RichTextAnnotationControlsProps) {
  // Selection-tracked on purpose: the mark only exists while the instructor
  // has text selected, so the active dimensions must follow the cursor.
  const activeKeys = useEditorState({
    editor,
    selector: ({ editor: current }) =>
      current
        ? ANNOTATION_DIMENSIONS.filter((dimension) => current.isActive("annotation", { key: dimension.key })).map(
            (dimension) => dimension.key,
          )
        : [],
  });

  const toggle = (key: AnnotationKey) => {
    const run = (target: Editor) => {
      target.chain().focus().toggleAnnotation({ key }).run();
    };
    if (runEditorCommand) {
      runEditorCommand(run);
      return;
    }
    run(editor);
  };

  return (
    <ToggleGroup type="multiple" value={activeKeys} size="sm" disabled={disabled}>
      {ANNOTATION_DIMENSIONS.map((dimension) => (
        <ToggleGroupItem
          key={dimension.key}
          value={dimension.key}
          aria-label={`Highlight ${dimension.name}`}
          title={`Highlight ${dimension.name} text`}
          disabled={disabled}
          onMouseDown={(event) => {
            // Keep the editor selection: focusing the button would collapse it.
            event.preventDefault();
            toggle(dimension.key);
          }}
        >
          <span className={cn("size-2 shrink-0 rounded-full", dimension.cssClass)} aria-hidden />
          {dimension.label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}
