"use client";

import { useId, useState } from "react";
import type { Editor } from "@tiptap/react";
import { Table2, Trash2 } from "lucide-react";

import { Button } from "@/shared/components/ui/button";
import { Checkbox } from "@/shared/components/ui/checkbox";
import { Field, FieldGroup, FieldLabel } from "@/shared/components/ui/field";
import { Input } from "@/shared/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from "@/shared/components/ui/popover";

type RunEditorCommand = (callback: (editor: Editor) => void) => void;

type RichTextTableControlsProps = {
  editor: Editor | null;
  isDisabled: boolean;
  runEditorCommand: RunEditorCommand;
};

const MAX_TABLE_ROWS = 20;
const MAX_TABLE_COLUMNS = 12;

export function RichTextTableControls({
  editor,
  isDisabled,
  runEditorCommand,
}: RichTextTableControlsProps) {
  const controlId = useId();
  const [isInsertOpen, setIsInsertOpen] = useState(false);
  const [rowCount, setRowCount] = useState("3");
  const [columnCount, setColumnCount] = useState("3");
  const [withHeaderRow, setWithHeaderRow] = useState(true);

  const activeEditor = editor && !editor.isDestroyed ? editor : null;
  const canEditTable = Boolean(activeEditor && activeEditor.isEditable && !isDisabled);
  const hasTable = Boolean(canEditTable && activeEditor?.isActive("table"));
  const can = canEditTable ? activeEditor?.can() : null;
  const parsedRows = Number(rowCount);
  const parsedColumns = Number(columnCount);
  const canInsertTable =
    Number.isInteger(parsedRows)
    && parsedRows >= 1
    && parsedRows <= MAX_TABLE_ROWS
    && Number.isInteger(parsedColumns)
    && parsedColumns >= 1
    && parsedColumns <= MAX_TABLE_COLUMNS;

  return (
    <div className="inline-flex flex-wrap items-center rounded-md border border-input bg-background p-0.5 gap-0.5">
      <Popover open={isInsertOpen} onOpenChange={setIsInsertOpen}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="toggle"
            size="icon-xs"
            disabled={!canEditTable}
            aria-label="Insert table"
            title="Insert a table"
            data-state={hasTable ? "on" : "off"}
            onMouseDown={(event) => event.preventDefault()}
            className="size-7 cursor-pointer"
          >
            <Table2 className="size-3.5" />
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-64" onOpenAutoFocus={(event) => event.preventDefault()}>
          <PopoverTitle>Insert table</PopoverTitle>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor={`${controlId}-rows`}>
                Rows
              </FieldLabel>
              <Input
                id={`${controlId}-rows`}
                type="number"
                min={1}
                max={MAX_TABLE_ROWS}
                step={1}
                value={rowCount}
                onChange={(event) => setRowCount(event.target.value)}
                aria-label="Table rows"
                className="h-8"
              />
            </Field>
            <Field>
              <FieldLabel htmlFor={`${controlId}-columns`}>
                Columns
              </FieldLabel>
              <Input
                id={`${controlId}-columns`}
                type="number"
                min={1}
                max={MAX_TABLE_COLUMNS}
                step={1}
                value={columnCount}
                onChange={(event) => setColumnCount(event.target.value)}
                aria-label="Table columns"
                className="h-8"
              />
            </Field>
          </FieldGroup>
          <Field orientation="horizontal">
            <Checkbox
              id={`${controlId}-header-row`}
              checked={withHeaderRow}
              onCheckedChange={(checked) => setWithHeaderRow(checked === true)}
            />
            <FieldLabel htmlFor={`${controlId}-header-row`}>
              Use a header row
            </FieldLabel>
          </Field>
          <p className="text-xs leading-snug text-muted-foreground">
            Select adjacent cells and use Merge for grouped headers or full-width divider rows.
          </p>
          <Button
            type="button"
            size="sm"
            className="w-full"
            disabled={!canEditTable || !canInsertTable}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              runEditorCommand((active) => {
                active
                  .chain()
                  .focus()
                  .insertTable({
                    rows: parsedRows,
                    cols: parsedColumns,
                    withHeaderRow,
                  })
                  .run();
              });
              setIsInsertOpen(false);
            }}
          >
            Insert table
          </Button>
        </PopoverContent>
      </Popover>

      {hasTable && (
        <div className="flex flex-wrap items-center gap-0.5 border-l border-border/60 pl-1">
          <Button
            type="button"
            variant="ghost"
            size="xs"
            disabled={!can?.mergeCells()}
            title="Merge selected cells"
            onMouseDown={(event) => {
              event.preventDefault();
              runEditorCommand((active) => active.chain().focus().mergeCells().run());
            }}
          >
            Merge
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="xs"
            disabled={!can?.splitCell()}
            title="Split the selected cell"
            onMouseDown={(event) => {
              event.preventDefault();
              runEditorCommand((active) => active.chain().focus().splitCell().run());
            }}
          >
            Split
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="xs"
            disabled={!can?.addRowBefore()}
            title="Add row above"
            onMouseDown={(event) => {
              event.preventDefault();
              runEditorCommand((active) => active.chain().focus().addRowBefore().run());
            }}
          >
            ↑ Row
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="xs"
            disabled={!can?.addRowAfter()}
            title="Add row below"
            onMouseDown={(event) => {
              event.preventDefault();
              runEditorCommand((active) => active.chain().focus().addRowAfter().run());
            }}
          >
            ↓ Row
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="xs"
            disabled={!can?.addColumnBefore()}
            title="Add column left"
            onMouseDown={(event) => {
              event.preventDefault();
              runEditorCommand((active) => active.chain().focus().addColumnBefore().run());
            }}
          >
            ← Col
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="xs"
            disabled={!can?.addColumnAfter()}
            title="Add column right"
            onMouseDown={(event) => {
              event.preventDefault();
              runEditorCommand((active) => active.chain().focus().addColumnAfter().run());
            }}
          >
            → Col
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="xs"
            disabled={!can?.toggleHeaderRow()}
            title="Toggle header cells for this row"
            onMouseDown={(event) => {
              event.preventDefault();
              runEditorCommand((active) => active.chain().focus().toggleHeaderRow().run());
            }}
          >
            Header row
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="xs"
            disabled={!can?.toggleHeaderCell()}
            title="Toggle this cell between header and regular cell"
            onMouseDown={(event) => {
              event.preventDefault();
              runEditorCommand((active) => active.chain().focus().toggleHeaderCell().run());
            }}
          >
            Header cell
          </Button>
          <Button
            type="button"
            variant="quiet-destructive"
            size="xs"
            disabled={!can?.deleteRow()}
            title="Delete current row"
            onMouseDown={(event) => {
              event.preventDefault();
              runEditorCommand((active) => active.chain().focus().deleteRow().run());
            }}
          >
            − Row
          </Button>
          <Button
            type="button"
            variant="quiet-destructive"
            size="xs"
            disabled={!can?.deleteColumn()}
            title="Delete current column"
            onMouseDown={(event) => {
              event.preventDefault();
              runEditorCommand((active) => active.chain().focus().deleteColumn().run());
            }}
          >
            − Col
          </Button>
          <Button
            type="button"
            variant="quiet-destructive"
            size="icon-xs"
            disabled={!can?.deleteTable()}
            className="size-6 cursor-pointer"
            title="Delete table"
            aria-label="Delete table"
            onMouseDown={(event) => {
              event.preventDefault();
              runEditorCommand((active) => active.chain().focus().deleteTable().run());
            }}
          >
            <Trash2 className="size-3" />
          </Button>
        </div>
      )}
    </div>
  );
}
