"use client";

import type { Editor } from "@tiptap/react";
import {
  Bold,
  Italic,
  Underline as UnderlineIcon,
  Strikethrough,
  Subscript as SubscriptIcon,
  Superscript as SuperscriptIcon,
} from "lucide-react";
import { ToggleGroup, ToggleGroupItem } from "@/shared/components/ui/toggle-group";

type RunEditorCommand = (callback: (ed: Editor) => void) => void;

type WordRibbonMarkControlsProps = {
  isDisabled: boolean;
  activeMarks: string[];
  runEditorCommand: RunEditorCommand;
};

// Character formatting toggles: bold, italic, underline, strike, superscript, subscript.
export function WordRibbonMarkControls({
  isDisabled,
  activeMarks,
  runEditorCommand,
}: WordRibbonMarkControlsProps) {
  return (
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
  );
}
