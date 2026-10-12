"use client";

import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import type { TemplateChoiceList } from "@/modules/templates/types/template-structure";

export function TemplateChoiceListSelect({
  fieldName,
  binding,
  valueSource,
  catalogKey,
  selectionLists,
  onChange,
}: {
  fieldName: string;
  binding?: string;
  valueSource?: string;
  catalogKey?: string;
  selectionLists: TemplateChoiceList[];
  onChange: (catalogKey: string | null) => void;
}) {
  const canMap = !["program", "course", "grading", "calendar"].includes(valueSource ?? "") &&
    !["program_outcomes", "program_indicators", "program_chair_name", "program_chair_designation", "dean_name", "dean_designation", "grading_system", "grading_computation"].includes(binding ?? "");
  if (!canMap) return null;

  const lists = selectionLists.filter((list) => !list.archived || list.key === catalogKey);
  const currentMissing = catalogKey && !lists.some((list) => list.key === catalogKey)
    ? { key: catalogKey, label: `${catalogKey} (unavailable)`, archived: true }
    : null;
  const selectedList = lists.find((list) => list.key === catalogKey);
  const selectedLabel = selectedList?.label ?? currentMissing?.label;
  const unassignedMapping = valueSource === "choice" && !catalogKey;
  if (lists.length === 0 && !currentMissing && !unassignedMapping && !catalogKey) return null;

  return (
    <Select
      value={catalogKey ?? ""}
      onValueChange={(value) => onChange(value === "__none" ? null : value)}
    >
      <SelectTrigger size="sm" className="w-44 max-w-full" aria-label={`Settings list for ${fieldName}`}>
        <SelectValue placeholder="Choose a list">{selectedLabel}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          {catalogKey && <SelectItem value="__none">Remove list</SelectItem>}
          {lists.length === 0 && !currentMissing && (
            <SelectItem value="__empty" disabled>No settings lists available</SelectItem>
          )}
          {currentMissing && <SelectItem value={currentMissing.key}>{currentMissing.label}</SelectItem>}
          {lists.map((list) => (
            <SelectItem key={list.key} value={list.key}>
              {list.label}{list.optionCount !== undefined ? ` · ${list.optionCount} options` : ""}{list.scope === "program" ? " (program list)" : ""}{list.archived ? " (archived)" : ""}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );
}
