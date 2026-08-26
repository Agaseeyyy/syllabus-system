import { Controller } from "react-hook-form";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shared/components/ui/card";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/shared/components/ui/field";
import { RichTextEditor } from "@/shared/components/forms/rich-text-editor";
import type { EditableVariableSection } from "@/modules/syllabus/types/editor";
import type { SectionAiBindings, SectionControl, SyllabusPath } from "@/modules/syllabus/types/syllabus-section";
import { SectionAiDiff } from "./section-ai-diff";

type VariableSectionEditorProps = {
  section: EditableVariableSection;
  control: SectionControl;
  sectionAi?: SectionAiBindings;
  hideDescription?: boolean;
};

export function VariableSectionEditor({
  section,
  control,
  sectionAi,
  hideDescription,
}: VariableSectionEditorProps) {
  const fieldName = `contents.${section.id}` as SyllabusPath;
  const hasPending =
    typeof sectionAi?.pendingForSection === "string" &&
    sectionAi.pendingForSection.trim().length > 0;

  return (
    <Card>
      <CardHeader>
        <CardTitle>{section.label}</CardTitle>
        {!hideDescription ? (
          <CardDescription>
            Fill out this section as it should appear in the exported syllabus.
          </CardDescription>
        ) : null}
      </CardHeader>
      <CardContent>
        <FieldGroup>
          <Controller
            name={fieldName}
            control={control}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel htmlFor={field.name}>{section.label}</FieldLabel>
                {hasPending && sectionAi ? (
                  <SectionAiDiff
                    section={section}
                    pending={sectionAi.pendingForSection as string}
                    existing={
                      typeof sectionAi.existingForSection === "string"
                        ? sectionAi.existingForSection
                        : undefined
                    }
                    onAccept={sectionAi.onAcceptSectionPending}
                    onReject={sectionAi.onRejectSectionPending}
                  />
                ) : (
                  <RichTextEditor
                    value={String(field.value ?? "")}
                    onChange={field.onChange}
                    disabled={section.readOnly}
                    placeholder={`Enter ${section.label.toLowerCase()}`}
                    variant="inline"
                  />
                )}
                {fieldState.invalid ? (
                  <FieldError errors={[fieldState.error]} />
                ) : null}
              </Field>
            )}
          />
        </FieldGroup>
      </CardContent>
    </Card>
  );
}
