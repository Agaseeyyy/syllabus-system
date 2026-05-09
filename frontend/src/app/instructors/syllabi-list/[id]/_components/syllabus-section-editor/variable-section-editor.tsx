import { Controller } from "react-hook-form";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import type {
  EditableVariableSection,
  SyllabusDraftFormValues,
} from "../../types";
import type { SectionControl, SyllabusPath } from "./types";

type VariableSectionEditorProps = {
  section: EditableVariableSection;
  control: SectionControl;
};

export function VariableSectionEditor({
  section,
  control,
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
                <Textarea
                  {...field}
                  id={field.name}
                  value={String(field.value ?? "")}
                  aria-invalid={fieldState.invalid}
                  className="min-h-10 resize-none"
                  placeholder={`Enter ${section.label.toLowerCase()}`}
                />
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
