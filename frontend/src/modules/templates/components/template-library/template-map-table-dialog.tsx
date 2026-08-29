"use client";

import { useEffect, useMemo, useState } from "react";
import { Button } from "@/shared/components/ui/button";
import { Checkbox } from "@/shared/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/shared/components/ui/dialog";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import { Field, FieldLabel } from "@/shared/components/ui/field";
import type { TemplateLoop, TemplateField } from "@/modules/templates/types/template-structure";
import type { TemplateNeedsReviewItem } from "@/modules/templates/types/template-classification";

/** snake_case for machine names: strip non-alphanumerics, lowercase, collapse runs to "_". */
function toSnakeCase(value: string | undefined, fallback: string): string {
  const snake = String(value ?? "")
    .replace(/[^A-Za-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .toLowerCase();
  return snake || fallback;
}

type FieldDraft = {
  name: string;
  richText: boolean;
};

export type MapTableLoopDialogProps = {
  open: boolean;
  item: TemplateNeedsReviewItem | null;
  onOpenChange: (open: boolean) => void;
  onCreateLoop: (loop: TemplateLoop) => void;
};

export function MapTableLoopDialog({
  open,
  item,
  onOpenChange,
  onCreateLoop,
}: MapTableLoopDialogProps) {
  const headerTexts = item?.headerTexts ?? [];
  const fallbackName = toSnakeCase(headerTexts[0], "mapped_table");
  const initialFields = useMemo<TemplateField[]>(
    () =>
      headerTexts.map((h, i) => ({
        name: toSnakeCase(h, `column_${i + 1}`),
        label: h,
        cellIndex: i,
        richText: false,
      })),
    // Recomputed only when a new target item arrives.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [item?.blockId],
  );

  const [name, setName] = useState(fallbackName);
  const [label, setLabel] = useState(headerTexts[0] ?? "");
  const [fields, setFields] = useState<FieldDraft[]>(
    initialFields.map((f) => ({ name: f.name, richText: false })),
  );
  const [minRows, setMinRows] = useState(1);
  const [maxRows, setMaxRows] = useState(Math.max((item?.rows ?? 2) - 1, 1));
  const [nameError, setNameError] = useState("");

  // Reset the form whenever a new item is opened.
  useEffect(() => {
    if (!open || !item) return;
    const headers = item.headerTexts ?? [];
    const fallback = toSnakeCase(headers[0], "mapped_table");
    setName(fallback);
    setLabel(headers[0] ?? "");
    setFields(
      headers.map((h, i) => ({ name: toSnakeCase(h, `column_${i + 1}`), richText: false })),
    );
    setMinRows(1);
    setMaxRows(Math.max((item.rows ?? 2) - 1, 1));
    setNameError("");
  }, [open, item]);

  const numberOfFields = headerTexts.length;

  function handleSubmit() {
    const trimmed = name.trim();
    if (!trimmed) {
      setNameError("Loop name is required");
      return;
    }
    const loop: TemplateLoop = {
      name: trimmed,
      label: label.trim() || undefined,
      fields: fields.map((f, i) => ({
        name: f.name.trim() || `column_${i + 1}`,
        cellIndex: i,
        richText: f.richText,
        locked: false,
      })),
      minRows,
      maxRows,
      source: { tableBlockId: item?.blockId, templateRowIndex: 1 },
    };
    onCreateLoop(loop);
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg! flex flex-col max-h-[85vh] overflow-y-auto">
      <DialogHeader>
        <DialogTitle>Map table as loop</DialogTitle>
        <DialogDescription>
          Define the loop fields from the detected table columns, then match the
          source block to this loop.
        </DialogDescription>
      </DialogHeader>

      <div className="flex flex-col gap-4 py-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="map-loop-name">Loop name</Label>
          <Input
            id="map-loop-name"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (nameError) setNameError("");
            }}
            placeholder="e.g. course_outcomes"
          />
          {nameError ? (
            <span className="text-xs text-destructive">{nameError}</span>
          ) : null}
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="map-loop-label">Display label</Label>
          <Input
            id="map-loop-label"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="e.g. Course Outcomes"
          />
        </div>

        {numberOfFields > 0 ? (
          <div className="flex flex-col gap-2">
            <FieldLabel>Columns</FieldLabel>
            {fields.map((field, i) => (
              <div key={i} className="flex items-end gap-2">
                <div className="flex flex-1 flex-col gap-1">
                  <Label className="text-xs text-muted-foreground" htmlFor={`map-field-${i}`}>
                    Column {i + 1}
                  </Label>
                  <Input
                    id={`map-field-${i}`}
                    value={field.name}
                    onChange={(e) =>
                      setFields((current) =>
                        current.map((f, idx) =>
                          idx === i ? { ...f, name: e.target.value } : f,
                        ),
                      )
                    }
                  />
                </div>
                <Field className="flex items-center gap-2 pb-2">
                  <Checkbox
                    id={`map-field-rich-${i}`}
                    checked={field.richText}
                    onCheckedChange={(checked) =>
                      setFields((current) =>
                        current.map((f, idx) =>
                          idx === i ? { ...f, richText: Boolean(checked) } : f,
                        ),
                      )
                    }
                  />
                  <Label htmlFor={`map-field-rich-${i}`} className="text-xs">
                    Rich text
                  </Label>
                </Field>
              </div>
            ))}
          </div>
        ) : (
          <span className="text-xs text-muted-foreground">
            No columns detected for this table.
          </span>
        )}

        <div className="grid grid-cols-2 gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="map-min-rows">Min rows</Label>
            <Input
              id="map-min-rows"
              type="number"
              value={minRows}
              onChange={(e) => setMinRows(Number(e.target.value))}
              min={1}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="map-max-rows">Max rows</Label>
            <Input
              id="map-max-rows"
              type="number"
              value={maxRows}
              onChange={(e) => setMaxRows(Number(e.target.value))}
              min={1}
            />
          </div>
        </div>
      </div>

      <div className="flex justify-end gap-2 pt-2">
        <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
          Cancel
        </Button>
        <Button type="button" onClick={handleSubmit}>
          Create loop
        </Button>
      </div>
      </DialogContent>
    </Dialog>
  );
}
