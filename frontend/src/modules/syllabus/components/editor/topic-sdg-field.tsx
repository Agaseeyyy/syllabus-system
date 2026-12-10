"use client";

import { useController, useWatch } from "react-hook-form";
import { COURSE_SDG_IDS, TOPIC_SDG_IDS, TOPIC_SDG_MAPPING, readSdgIds, readSdgMapping, removeTopicSdgAnnotation, formatSdgLabel, renderTopicSdgAnnotation, sameSdgMappingContent, stripAnnotationMarkup } from "@syllabus-system/shared";
import { ClickToEditField } from "./click-to-edit-field";
import { ChoiceListFieldEditor } from "./choice-list-field-editor";
import { Button } from "@/shared/components/ui/button";
import type { SectionControl, SyllabusPath } from "../../types/syllabus-section";
import type { SyllabusChoiceCatalog } from "../../types/syllabus";

export function TopicSdgField({ value, onChange, label, hideFieldLabel, sectionId, rowIndex, control, catalog, disabled, defaultAlignment }: {
  defaultAlignment?: "left" | "center" | "right" | "justify";
  value: string;
  onChange: (value: string) => void;
  label: string;
  hideFieldLabel?: boolean;
  sectionId: string;
  rowIndex: number;
  control: SectionControl;
  catalog?: SyllabusChoiceCatalog;
  disabled: boolean;
}) {
  const courseIds = readSdgIds(useWatch({ control, name: `contents.${COURSE_SDG_IDS}` as SyllabusPath }));
  const { field } = useController({ control, name: `contents.${sectionId}.${rowIndex}.${TOPIC_SDG_IDS}` as SyllabusPath, defaultValue: "[]" });
  const { field: mapping } = useController({ control, name: `contents.${sectionId}.${rowIndex}.${TOPIC_SDG_MAPPING}` as SyllabusPath, defaultValue: "" });
  const ids = readSdgIds(field.value);
  const record = readSdgMapping(mapping.value);
  const mapped = !value.trim() || (record !== null && sameSdgMappingContent(record.content, value) && record.status !== "review");
  const setGoals = (next: string[]) => {
    const labels = next.map(id => formatSdgLabel(id, catalog!.options.find(option => option.id === id)!.label));
    const content = removeTopicSdgAnnotation(value) + renderTopicSdgAnnotation(labels);
    field.onChange(JSON.stringify(next));
    mapping.onChange(JSON.stringify({ version: 1, status: next.length ? "mapped" : "none", content: stripAnnotationMarkup(content), ids: next }));
    onChange(content);
  };
  const scopedCatalog = catalog && { ...catalog, options: catalog.options.filter(option => courseIds.includes(option.id)) };
  return <ClickToEditField label={label} hideFieldLabel={hideFieldLabel} fieldId={`${sectionId}-${rowIndex}-topic-content`}
    defaultAlignment={defaultAlignment}
    value={value} onChange={onChange} readOnly={disabled}
    extraFooter={
      <div className="flex flex-col gap-1.5">
        <span className="text-xs font-medium">Topic SDGs</span>
        {scopedCatalog?.options.length ? <ChoiceListFieldEditor value="" selectedIds={ids} catalog={scopedCatalog}
          label={`${label} topic SDGs`} onSelectedIdsChange={setGoals} disabled={disabled || !mapped} />
          : <p className="text-xs text-muted-foreground">Choose course SDGs in Selections first.</p>}
        {ids.some(id => !courseIds.includes(id)) && <p role="alert" className="text-xs text-destructive">A topic SDG was removed from the course. Review this selection before saving.</p>}
        {!mapped && <p className="text-xs text-muted-foreground">{record?.status === "review"
          ? `SDG mapping needs review: ${record.reason ?? "The annotation is ambiguous."} Edit the annotation to clarify it; its original text is preserved.`
          : "SAM is identifying existing SDG annotations. The picker becomes available after mapping."}</p>}
        {ids.length > 0 && <Button type="button" variant="ghost" size="sm" disabled={disabled || !mapped}
          onClick={() => setGoals([])}>Clear topic SDGs</Button>}
      </div>
    } />;
}
