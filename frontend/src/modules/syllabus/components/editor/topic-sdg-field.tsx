"use client";

import { useController, useWatch } from "react-hook-form";
import { COURSE_SDG_IDS, TOPIC_SDG_IDS, readSdgIds, removeTopicSdgAnnotation, formatSdgLabel, renderTopicSdgAnnotation } from "@syllabus-system/shared";
import { ClickToEditField } from "./click-to-edit-field";
import { ChoiceListFieldEditor } from "./choice-list-field-editor";
import { Button } from "@/shared/components/ui/button";
import type { SectionControl, SyllabusPath } from "../../types/syllabus-section";
import type { SyllabusChoiceCatalog } from "../../types/syllabus";

export function TopicSdgField({ value, onChange, label, sectionId, rowIndex, control, catalog, disabled }: {
  value: string;
  onChange: (value: string) => void;
  label: string;
  sectionId: string;
  rowIndex: number;
  control: SectionControl;
  catalog?: SyllabusChoiceCatalog;
  disabled: boolean;
}) {
  const courseIds = readSdgIds(useWatch({ control, name: `contents.${COURSE_SDG_IDS}` as SyllabusPath }));
  const { field } = useController({ control, name: `contents.${sectionId}.${rowIndex}.${TOPIC_SDG_IDS}` as SyllabusPath, defaultValue: "[]" });
  const ids = readSdgIds(field.value);
  const scopedCatalog = catalog && { ...catalog, options: catalog.options.filter(option => courseIds.includes(option.id)) };
  return <ClickToEditField label={label} fieldId={`${sectionId}-${rowIndex}-topic-content`}
    value={value} onChange={onChange} readOnly={disabled}
    extraFooter={
      <div className="flex flex-col gap-1.5">
        <span className="text-xs font-medium">Topic SDGs</span>
        {scopedCatalog?.options.length ? <ChoiceListFieldEditor value="" selectedIds={ids} catalog={scopedCatalog}
          label={`${label} topic SDGs`} onSelectedIdsChange={next => {
            field.onChange(JSON.stringify(next));
            const labels = next.map(id => formatSdgLabel(id, catalog!.options.find(option => option.id === id)!.label));
            onChange(removeTopicSdgAnnotation(value) + renderTopicSdgAnnotation(labels));
          }} disabled={disabled} />
          : <p className="text-xs text-muted-foreground">Choose course SDGs in Selections first.</p>}
        {ids.some(id => !courseIds.includes(id)) && <p role="alert" className="text-xs text-destructive">A topic SDG was removed from the course. Review this selection before saving.</p>}
        {ids.length > 0 && <Button type="button" variant="ghost" size="sm" disabled={disabled}
          onClick={() => { field.onChange("[]"); onChange(removeTopicSdgAnnotation(value)); }}>Clear topic SDGs</Button>}
      </div>
    } />;
}
