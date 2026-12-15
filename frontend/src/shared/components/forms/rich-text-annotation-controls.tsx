"use client";

import type { Editor } from "@tiptap/react";
import { useEditorState } from "@tiptap/react";

import { useEffect, useState } from "react";

import {
  ANNOTATION_DIMENSIONS,
  annotationSwatchClass,
  annotationDimensionColor,
  autoAnnotationDimensions,
  type AnnotationDimensionConfig,
} from "@syllabus-system/shared";
import { useAnnotationDimensions } from "./annotation-dimensions-context";
import { cn } from "@/shared/utils/utils";
import {
  annotationShortcutLabel,
  describeAnnotationShortcut,
  subscribeAnnotationShortcuts,
} from "@/shared/utils/annotation-shortcuts";

type RichTextAnnotationControlsProps = {
  /** Null when no field is focused: the group stays visible but disabled. */
  editor?: Editor | null;
  disabled?: boolean;
  /** Ribbon wrapper: keeps the focus and read-only guards in one place. */
  runEditorCommand?: (callback: (editor: Editor) => void) => void;
};

// Non-colour cue per dimension: the same border style marks the text and the
// swatch, so SDG and AI stay distinguishable without relying on hue alone.
// Custom dimensions share the dotted cue the mark itself carries
// (globals.css), with the palette colour as their distinguishing channel.
const CUE_CLASS: Record<string, string> = {
  sdg: "border-b-2 border-solid",
  gad: "border-b-2 border-dashed",
  ai: "border-b-[3px] border-double",
};

type RibbonDimension = { key: string; label: string; name: string; color?: unknown };

/**
 * One control per configured, enabled, auto dimension. With no configured
 * dimensions (settings not loaded for this surface) the three built-ins keep
 * the historical ribbon, so nothing changes when a program has no customs.
 */
function ribbonDimensions(
  configured: readonly AnnotationDimensionConfig[] | undefined,
): RibbonDimension[] {
  return configured ? autoAnnotationDimensions([...configured]) : [...ANNOTATION_DIMENSIONS];
}

/**
 * The highlight buttons. Deliberately plain buttons instead of a Radix
 * ToggleGroup: a ToggleGroup puts `tabindex=-1` on every item (roving focus),
 * which made the layer unreachable by keyboard. Each button is its own tab stop
 * and reports `aria-pressed`.
 */
function AnnotationButtons({
  activeKeys,
  disabled,
  onToggle,
}: {
  activeKeys: string[];
  disabled: boolean;
  onToggle: (key: string) => void;
}) {
  const [announcement, setAnnouncement] = useState("");
  const dimensions = ribbonDimensions(useAnnotationDimensions());

  // Shortcuts run inside the extension, so the live region listens for them
  // rather than guessing from selection changes.
  useEffect(() => subscribeAnnotationShortcuts((key) => setAnnouncement(describeAnnotationShortcut(key))), []);

  return (
    <>
      {dimensions.map((dimension) => {
        const active = activeKeys.includes(dimension.key);
        const shortcut = annotationShortcutLabel(dimension.key);
        return (
          <button
            key={dimension.key}
            type="button"
            tabIndex={0}
            aria-pressed={active}
            aria-label={`${dimension.label} highlight: ${dimension.name}`}
            aria-keyshortcuts={shortcut || undefined}
            title={shortcut ? `${dimension.name} highlight (${shortcut})` : `${dimension.name} highlight`}
            disabled={disabled}
            // Keep the editor selection: focusing the button would collapse it.
            onMouseDown={(event) => {
              event.preventDefault();
              onToggle(dimension.key);
            }}
            className={cn(
              "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md border px-1.5 text-xs font-semibold uppercase tracking-wide transition-colors",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1",
              // Selected = primary tint + primary border + full-strength dot +
              // foreground label (the label stays readable in both themes; the
              // tint alone is only ~1.2:1 against the page).
              active
                ? "border-primary bg-primary/15 text-foreground"
                : "border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground",
              "disabled:pointer-events-none disabled:opacity-50",
            )}
          >
            <span
              aria-hidden
              className={cn(
                "h-3 w-3 shrink-0 rounded-xs border-black/45",
                CUE_CLASS[dimension.key] ?? "border-b-2 border-dotted",
                annotationSwatchClass(annotationDimensionColor(dimension)),
                active ? "opacity-100" : "opacity-70",
              )}
            />
            {dimension.label}
          </button>
        );
      })}
      <span role="status" aria-live="polite" className="sr-only">
        {announcement}
      </span>
    </>
  );
}

/** Selection-tracked on purpose: the active dimensions follow the cursor. */
function ConnectedAnnotationButtons({
  editor,
  disabled,
  runEditorCommand,
}: {
  editor: Editor;
  disabled: boolean;
  runEditorCommand?: RichTextAnnotationControlsProps["runEditorCommand"];
}) {
  const dimensions = ribbonDimensions(useAnnotationDimensions());
  const activeKeys = useEditorState({
    editor,
    selector: ({ editor: current }) =>
      current
        ? dimensions.filter((dimension) => current.isActive("annotation", { key: dimension.key })).map(
            (dimension) => dimension.key,
          )
        : [],
  });
  // Sticky enablement: the editor stays usable while it is the LAST active one,
  // even after focus moves to the ribbon (Tab from the editor must be able to
  // reach these buttons). Only a read-only or destroyed editor disables them.
  const isDisabled = disabled || !editor || editor.isDestroyed || !editor.isEditable;

  const toggle = (key: string) => {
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
    <AnnotationButtons
      activeKeys={(activeKeys as string[] | undefined) ?? []}
      disabled={isDisabled}
      onToggle={toggle}
    />
  );
}

/**
 * Highlight toggles for the manual annotation layer: one per configured,
 * enabled, auto dimension (the three built-ins when none are configured).
 * Shared by the inline editor toolbar and the Word ribbon, and mounted even
 * when no field is focused (the legend is the only explanation of the layer),
 * so it renders disabled rather than disappearing.
 */
export function RichTextAnnotationControls({
  editor,
  disabled = false,
  runEditorCommand,
}: RichTextAnnotationControlsProps) {
  return (
    <div role="group" aria-label="Highlights" className="flex min-w-0 items-center gap-1">
      <span className="shrink-0 text-xs font-medium uppercase tracking-wide text-muted-foreground">
        Highlights
      </span>
      {editor ? (
        <ConnectedAnnotationButtons editor={editor} disabled={disabled} runEditorCommand={runEditorCommand} />
      ) : (
        <AnnotationButtons activeKeys={[]} disabled onToggle={() => {}} />
      )}
    </div>
  );
}
