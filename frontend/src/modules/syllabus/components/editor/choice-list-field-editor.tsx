"use client";

import { Check, ChevronsUpDown } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/components/ui/popover";
import { cn } from "@/shared/utils/utils";
import type { SyllabusChoiceCatalog } from "@/modules/syllabus/types/syllabus";

function plainLines(value: string) {
  return value
    .replace(/<\/(?:p|div|li)>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

export function ChoiceListFieldEditor({
  value,
  catalog,
  label,
  onChange,
  selectedIds,
  onSelectedIdsChange,
  disabled = false,
}: {
  value: string;
  catalog: SyllabusChoiceCatalog;
  label: string;
  onChange?: (value: string) => void;
  selectedIds?: string[];
  onSelectedIdsChange?: (ids: string[]) => void;
  disabled?: boolean;
}) {
  const options = catalog.options.filter((option) => !option.archived);
  const currentLines = plainLines(value);
  const selectedLines = new Set(currentLines);
  const selected = options.filter((option) => selectedIds ? selectedIds.includes(option.id) : selectedLines.has(option.label));
  const unavailableLines = currentLines.filter((line) => !options.some((option) => option.label === line));
  const summary = selected.length === 0
    ? currentLines.length > 0 ? "Keep current template content" : `Choose ${catalog.label}`
    : catalog.selectionMode === "single"
      ? selected[0].label
      : `${selected.length} ${catalog.label.toLowerCase()} selected`;

  if (options.length === 0) {
    return (
      <div className="flex min-h-10 flex-col justify-center rounded-md border border-dashed px-3 py-2 text-xs">
        <span>{plainLines(value).join(" · ") || "Template content"}</span>
        <span className="text-muted-foreground">No active list options. The template content remains in use.</span>
      </div>
    );
  }

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-label={`${label} choices`}
          disabled={disabled}
          className="w-full justify-between text-left"
        >
          <span className="truncate">{summary}</span>
          <ChevronsUpDown className="size-3.5 shrink-0 opacity-60" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80">
        <div className="p-2">
        <p className="px-2 py-1 text-xs font-medium">{label} · {catalog.label}</p>
        <p className="px-2 pb-2 text-xs text-muted-foreground">
          {catalog.selectionMode === "single" ? "Choose one option." : "Choose all that apply to this row."}
        </p>
        {unavailableLines.length > 0 && (
          <p className="mx-2 mb-2 rounded-md bg-muted px-2 py-1.5 text-xs text-muted-foreground">
            Current content is kept until you choose an option: {unavailableLines.join(" · ")}
          </p>
        )}
        <div className="flex max-h-64 flex-col gap-1 overflow-y-auto">
          {options.map((option) => {
            const checked = selectedIds ? selectedIds.includes(option.id) : selectedLines.has(option.label);
            return (
              <Button
                key={option.id}
                type="button"
                variant="ghost"
                size="touch"
                aria-pressed={checked}
                disabled={disabled}
                onClick={() => {
                  const next = catalog.selectionMode === "single"
                    ? checked ? [] : [option]
                    : checked ? selected.filter((entry) => entry.id !== option.id) : [...selected, option];
                  if (onSelectedIdsChange) onSelectedIdsChange(next.map(entry => entry.id));
                  else onChange?.(next.map((entry) => entry.label).join("\n"));
                }}
                className="w-full justify-start whitespace-normal text-left"
              >
                <span className={cn("mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-sm border", checked && "border-primary bg-primary text-primary-foreground")}>
                  {checked && <Check className="size-3" />}
                </span>
                <span>{option.label}</span>
              </Button>
            );
          })}
        </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
