"use client";

import type { Control, UseFormSetValue } from "react-hook-form";

import { LoopSectionEditor } from "./loop-section-editor";
import { VariableSectionEditor } from "./variable-section-editor";
import type {
  EditableSyllabusSection,
  SyllabusDraftFormValues,
} from "../../types";

type SyllabusSectionEditorProps = {
  section: EditableSyllabusSection;
  control: Control<SyllabusDraftFormValues>;
  setValue: UseFormSetValue<SyllabusDraftFormValues>;
};

export function SyllabusSectionEditor({
  section,
  control,
  setValue,
}: SyllabusSectionEditorProps) {
  if (section.kind === "variable") {
    return <VariableSectionEditor section={section} control={control} />;
  }

  return (
    <LoopSectionEditor
      section={section}
      control={control}
      setValue={setValue}
    />
  );
}
