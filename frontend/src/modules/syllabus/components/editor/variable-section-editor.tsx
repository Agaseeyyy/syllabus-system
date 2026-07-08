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
import { Textarea } from "@/shared/components/ui/textarea";
import { isHtml } from "@/shared/utils/rich-text";
import type { EditableVariableSection } from "@/modules/syllabus/types/editor";
import type { SectionAiBindings, SectionControl, SyllabusPath } from "@/modules/syllabus/types/syllabus-section";
import { SectionAiInline } from "./section-ai-inline";

type VariableSectionEditorProps = {
  section: EditableVariableSection;
  control: SectionControl;
  sectionAi?: SectionAiBindings;
};

export function VariableSectionEditor({
  section,
  control,
  sectionAi,
}: VariableSectionEditorProps) {
  const fieldName = `contents.${section.id}` as SyllabusPath;

  return (
    <Card>
      <CardHeader>
        <CardTitle>{section.label}</CardTitle>
        <CardDescription>
          Fill out this section as it should appear in the exported syllabus.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <FieldGroup>
          <Controller
            name={fieldName}
            control={control}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel htmlFor={field.name}>{section.label}</FieldLabel>
                {section.field.richText || isHtml(field.value) ? (
                  <RichTextEditor
                    value={String(field.value ?? "")}
                    onChange={field.onChange}
                    disabled={section.readOnly}
                    placeholder={`Enter ${section.label.toLowerCase()}`}
                  />
                ) : (
                  <Textarea
                    {...field}
                    id={field.name}
                    value={String(field.value ?? "")}
                    aria-invalid={fieldState.invalid}
                    readOnly={section.readOnly}
                    className="min-h-10 resize-none"
                    placeholder={`Enter ${section.label.toLowerCase()}`}
                  />
                )}
                {fieldState.invalid ? (
                  <FieldError errors={[fieldState.error]} />
                ) : null}
                {sectionAi ? (
                  <SectionAiInline
                    sectionId={section.id}
                    pending={
                      typeof sectionAi.pendingForSection === "string"
                        ? sectionAi.pendingForSection
                        : undefined
                    }
                    isGenerating={sectionAi.isGeneratingThisSection}
                    disabled={sectionAi.sectionAiDisabled}
                    disabledHint={sectionAi.sectionAiDisabledHint}
                    onAccept={sectionAi.onAcceptSectionPending}
                    onReject={sectionAi.onRejectSectionPending}
                    onRegenerate={sectionAi.onRegenerateSection}
                  />
                ) : null}
              </Field>
            )}
          />
        </FieldGroup>
      </CardContent>
    </Card>
  );
}
