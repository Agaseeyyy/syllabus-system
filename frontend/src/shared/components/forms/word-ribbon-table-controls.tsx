"use client";

import type { Editor } from "@tiptap/react";
import { Table2, Trash2 } from "lucide-react";
import { Button } from "@/shared/components/ui/button";

type RunEditorCommand = (callback: (ed: Editor) => void) => void;

type WordRibbonTableControlsProps = {
  isDisabled: boolean;
  hasTable: boolean;
  canMergeCells: boolean;
  canSplitCell: boolean;
  runEditorCommand: RunEditorCommand;
};

// Insert-table toggle plus row/column operations, revealed when a table is active.
export function WordRibbonTableControls({
  isDisabled,
  hasTable,
  canMergeCells,
  canSplitCell,
  runEditorCommand,
}: WordRibbonTableControlsProps) {
  return (
    <div className="inline-flex items-center rounded-md border border-input p-0.5 bg-background gap-0.5">
      <Button
        type="button"
        variant="toggle"
        size="icon-xs"
        disabled={isDisabled}
        aria-label="Insert Table"
        title="Insert Table (3x3)"
        data-state={hasTable ? "on" : "off"}
        onMouseDown={(e) => {
          e.preventDefault();
          runEditorCommand((ed) =>
            ed.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(),
          );
        }}
        className="size-7 cursor-pointer"
      >
        <Table2 className="size-3.5" />
      </Button>

      {hasTable && (
        <div className="flex items-center gap-0.5 border-l border-border/60 pl-1 animate-in fade-in duration-150">
          <Button
            type="button"
            variant="ghost"
            size="xs"
            className="cursor-pointer"
            title="Merge selected cells"
            disabled={isDisabled || !canMergeCells}
            onMouseDown={(e) => {
              e.preventDefault();
              runEditorCommand((ed) => ed.chain().focus().mergeCells().run());
            }}
          >
            Merge
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="xs"
            className="cursor-pointer"
            title="Split selected cell"
            disabled={isDisabled || !canSplitCell}
            onMouseDown={(e) => {
              e.preventDefault();
              runEditorCommand((ed) => ed.chain().focus().splitCell().run());
            }}
          >
            Split
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="xs"
            className="cursor-pointer"
            title="Add Row Below"
            onMouseDown={(e) => {
              e.preventDefault();
              runEditorCommand((ed) => ed.chain().focus().addRowAfter().run());
            }}
          >
            +Row
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="xs"
            className="cursor-pointer"
            title="Add Column Right"
            onMouseDown={(e) => {
              e.preventDefault();
              runEditorCommand((ed) => ed.chain().focus().addColumnAfter().run());
            }}
          >
            +Col
          </Button>
          <Button
            type="button"
            variant="quiet-destructive"
            size="xs"
            className="cursor-pointer"
            title="Delete Row"
            onMouseDown={(e) => {
              e.preventDefault();
              runEditorCommand((ed) => ed.chain().focus().deleteRow().run());
            }}
          >
            -Row
          </Button>
          <Button
            type="button"
            variant="quiet-destructive"
            size="xs"
            className="cursor-pointer"
            title="Delete Column"
            onMouseDown={(e) => {
              e.preventDefault();
              runEditorCommand((ed) => ed.chain().focus().deleteColumn().run());
            }}
          >
            -Col
          </Button>
          <Button
            type="button"
            variant="quiet-destructive"
            size="icon-xs"
            className="size-6 cursor-pointer"
            title="Delete Table"
            onMouseDown={(e) => {
              e.preventDefault();
              runEditorCommand((ed) => ed.chain().focus().deleteTable().run());
            }}
          >
            <Trash2 className="size-3" />
          </Button>
        </div>
      )}
    </div>
  );
}
