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
import { Table, Layers, Columns } from "lucide-react";
import type { TemplateLoop, TemplateField } from "@/modules/templates/types/template-structure";
import type { TemplateNeedsReviewItem } from "@/modules/templates/types/template-classification";

/** Clean string into a user-friendly label */
function cleanFormLabel(raw: string | undefined, fallback: string): string {
  if (!raw) return fallback;
  return String(raw)
    .replace(/^[A-Z0-9IVXLCDM]+[\.\)]\s*/i, "")
    .replace(/[\t\r\n]+/g, " ")
    .replace(/\s{2,}/g, " ")
    .replace(/:+$/, "")
    .trim() || fallback;
}

/** snake_case for machine names */
function toSnakeCase(value: string | undefined, fallback: string): string {
  const snake = String(value ?? "")
    .replace(/[^A-Za-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .toLowerCase();
  return snake || fallback;
}

type FieldDraft = {
  name: string;
  label: string;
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
  const initialTitle = cleanFormLabel(headerTexts[0], "Dynamic Table");

  const [label, setLabel] = useState(initialTitle);
  const [name, setName] = useState(toSnakeCase(initialTitle, "dynamic_table"));
  const [fields, setFields] = useState<FieldDraft[]>([]);
  const [hasHeaderRow, setHasHeaderRow] = useState(true);
  const [minRows, setMinRows] = useState(1);
  const [maxRows, setMaxRows] = useState(Math.max((item?.rows ?? 2) - 1, 5));
  const [labelError, setLabelError] = useState("");

  // Reset the form whenever a new item is opened.
  useEffect(() => {
    if (!open || !item) return;
    const headers = item.headerTexts ?? [];
    const derivedTitle = cleanFormLabel(headers[0], "Dynamic Table");
    setLabel(derivedTitle);
    setName(toSnakeCase(derivedTitle, "dynamic_table"));
    setHasHeaderRow(item.templateRowIndex !== 0);
    setFields(
      headers.map((h, i) => {
        const cleanH = cleanFormLabel(h, `Column ${i + 1}`);
        return {
          name: toSnakeCase(cleanH, `column_${i + 1}`),
          label: cleanH,
          richText: false,
        };
      }),
    );
    setMinRows(1);
    setMaxRows(Math.max((item.rows ?? 2) - 1, 5));
    setLabelError("");
  }, [open, item]);

  function handleSubmit() {
    const trimmedLabel = label.trim();
    if (!trimmedLabel) {
      setLabelError("Table title is required");
      return;
    }
    const finalName = name.trim() || toSnakeCase(trimmedLabel, "dynamic_table");
    const headerRowIndex = item?.headerRowIndex ?? 0;
    const templateRowIndex = hasHeaderRow ? headerRowIndex + 1 : 0;

    const loop: TemplateLoop = {
      name: finalName,
      label: trimmedLabel,
      fields: fields.map((f, i) => ({
        name: f.name.trim() || toSnakeCase(f.label, `column_${i + 1}`),
        label: f.label.trim() || `Column ${i + 1}`,
        cellIndex: i,
        richText: f.richText,
        locked: false,
      })),
      minRows,
      maxRows,
      source: { tableBlockId: item?.blockId, templateRowIndex },
      rendering: { rowMode: "repeat" },
    };
    onCreateLoop(loop);
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl! flex flex-col max-h-[85vh] overflow-hidden p-0 gap-0">
        <DialogHeader className="p-6 pb-4 border-b shrink-0 bg-card/40">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-primary/10 text-primary shrink-0">
              <Table className="size-5" />
            </div>
            <div>
              <DialogTitle className="text-lg font-semibold">Configure Dynamic Table</DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                Set up column labels and row limits for this repeatable table in the syllabus.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Table Name / Title */}
          <div className="space-y-2">
            <Label htmlFor="map-table-label" className="text-xs font-semibold text-foreground">
              Table Title <span className="text-destructive">*</span>
            </Label>
            <Input
              id="map-table-label"
              value={label}
              onChange={(e) => {
                const val = e.target.value;
                setLabel(val);
                setName(toSnakeCase(val, "dynamic_table"));
                if (labelError) setLabelError("");
              }}
              placeholder="e.g. Outcome-Based Curriculum Framework"
              className="h-9"
            />
            {labelError ? (
              <span className="text-xs text-destructive">{labelError}</span>
            ) : (
              <span className="text-[11px] text-muted-foreground">
                Display name shown in syllabus forms and configuration panels.
              </span>
            )}
          </div>

          {/* Table Header Row Option */}
          <div className="flex items-start space-x-2.5 rounded-lg border bg-muted/20 p-3">
            <Checkbox
              id="map-has-header-row"
              checked={hasHeaderRow}
              onCheckedChange={(checked) => setHasHeaderRow(Boolean(checked))}
              className="mt-0.5"
            />
            <div className="space-y-0.5">
              <Label
                htmlFor="map-has-header-row"
                className="text-xs font-medium text-foreground cursor-pointer select-none"
              >
                Table has a column header row
              </Label>
              <p className="text-[11px] text-muted-foreground">
                When checked, Row 1 is preserved as the column header and data starts on Row 2. When unchecked, data starts immediately on Row 1.
              </p>
            </div>
          </div>

          {/* Columns Section */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                <Columns className="size-3.5 text-muted-foreground" />
                <span>Columns & Column Labels</span>
              </div>
              <span className="text-[11px] text-muted-foreground">
                {fields.length} {fields.length === 1 ? "column" : "columns"} detected
              </span>
            </div>

            {fields.length > 0 ? (
              <div className="space-y-2.5 rounded-lg border bg-muted/20 p-3">
                {fields.map((field, i) => (
                  <div
                    key={i}
                    className="flex flex-col sm:flex-row sm:items-center gap-2 p-2.5 rounded-md bg-background border shadow-xs"
                  >
                    <div className="flex items-center gap-2 min-w-24 shrink-0">
                      <span className="inline-flex items-center justify-center size-5 rounded-full bg-primary/10 text-[11px] font-semibold text-primary">
                        {i + 1}
                      </span>
                      <span className="text-xs font-medium text-muted-foreground">
                        Column {i + 1}
                      </span>
                    </div>

                    <div className="flex-1 min-w-0">
                      <Input
                        id={`map-field-${i}`}
                        value={field.label}
                        onChange={(e) =>
                          setFields((current) =>
                            current.map((f, idx) =>
                              idx === i
                                ? {
                                    ...f,
                                    label: e.target.value,
                                    name: toSnakeCase(e.target.value, `column_${i + 1}`),
                                  }
                                : f,
                            ),
                          )
                        }
                        placeholder={`Column ${i + 1} Title`}
                        className="h-8 text-xs font-medium"
                      />
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0 pl-1">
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
                      <Label
                        htmlFor={`map-field-rich-${i}`}
                        className="text-xs text-muted-foreground cursor-pointer select-none"
                      >
                        Multi-line
                      </Label>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="p-4 rounded-lg border border-dashed text-center text-xs text-muted-foreground">
                No column headers detected for this table.
              </div>
            )}
          </div>

          {/* Row Settings */}
          <div className="space-y-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
              <Layers className="size-3.5 text-muted-foreground" />
              <span>Row Limits</span>
            </div>

            <div className="grid grid-cols-2 gap-4 rounded-lg border bg-muted/20 p-3">
              <div className="space-y-1.5">
                <Label htmlFor="map-min-rows" className="text-xs font-medium text-foreground">
                  Minimum Rows
                </Label>
                <Input
                  id="map-min-rows"
                  type="number"
                  value={minRows}
                  onChange={(e) => setMinRows(Math.max(1, Number(e.target.value) || 1))}
                  min={1}
                  className="h-8 text-xs bg-background"
                />
                <span className="text-[10px] text-muted-foreground block">
                  At least 1 row required.
                </span>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="map-max-rows" className="text-xs font-medium text-foreground">
                  Maximum Rows
                </Label>
                <Input
                  id="map-max-rows"
                  type="number"
                  value={maxRows}
                  onChange={(e) => setMaxRows(Math.max(1, Number(e.target.value) || 1))}
                  min={1}
                  className="h-8 text-xs bg-background"
                />
                <span className="text-[10px] text-muted-foreground block">
                  Upper limit for syllabus items.
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 p-4 border-t bg-card/40 shrink-0">
          <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="button" size="sm" onClick={handleSubmit}>
            Save Dynamic Table
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
