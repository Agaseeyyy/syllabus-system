"use client";

import type { Control, UseFormSetValue } from "react-hook-form";

import { LoopSectionEditor } from "./loop-section-editor";
import { VariableSectionEditor } from "./variable-section-editor";
import type { EditableSyllabusSection } from "@/modules/syllabus/types/editor";
import type { SyllabusDraftFormValues } from "@/modules/syllabus/types/wizard";
import type { SectionAiBindings } from "@/modules/syllabus/types/syllabus-section";

export type { SectionAiBindings };

type SyllabusSectionEditorProps = {
  section: EditableSyllabusSection;
  control: Control<SyllabusDraftFormValues>;
  setValue: UseFormSetValue<SyllabusDraftFormValues>;
  sectionAi?: SectionAiBindings;
  hideDescription?: boolean;
};

export function SyllabusSectionEditor({
  section,
  control,
  setValue,
  sectionAi,
  hideDescription,
}: SyllabusSectionEditorProps) {
  if (section.kind === "variable") {
    return (
      <VariableSectionEditor
        section={section}
        control={control}
        sectionAi={sectionAi}
        hideDescription={hideDescription}
      />
    );
  }

  return (
    <LoopSectionEditor
      section={section}
      control={control}
      setValue={setValue}
      sectionAi={sectionAi}
      hideDescription={hideDescription}
    />
  );
}
