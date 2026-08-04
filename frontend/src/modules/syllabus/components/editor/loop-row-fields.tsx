import { Controller } from "react-hook-form";

import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/shared/components/ui/field";
import { RichTextEditor } from "@/shared/components/forms/rich-text-editor";
import { toSafeHeaderCase } from "@/shared/utils/utils";
import type { LoopEditorProps, SyllabusPath } from "@/modules/syllabus/types/syllabus-section";

type LoopRowFieldsProps = LoopEditorProps & {
  rowIndex: number;
  visibleFieldNames?: string[];
};

export function LoopRowFields({
  section,
  control,
  rowIndex,
  visibleFieldNames,
}: LoopRowFieldsProps) {
  const visibleFields = visibleFieldNames
    ? section.fields.filter((field) => visibleFieldNames.includes(field.name))
    : section.fields;

  return (
    <FieldGroup className="grid w-full grid-cols-1 gap-x-4 gap-y-5 sm:grid-cols-2">
      {visibleFields.map((templateField) => {
        const label = toSafeHeaderCase(templateField.name);
        const name =
          `contents.${section.id}.${rowIndex}.${templateField.name}` as SyllabusPath;

        return (
          <Controller
            key={templateField.name}
            name={name}
            control={control}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid} className="min-w-0">
                <FieldLabel htmlFor={field.name}>{label}</FieldLabel>
                <RichTextEditor
                  value={String(field.value ?? "")}
                  onChange={field.onChange}
                  placeholder={`Enter ${label.toLowerCase()}`}
                  variant="inline"
                />
                {fieldState.invalid ? (
                  <FieldError errors={[fieldState.error]} />
                ) : null}
              </Field>
            )}
          />
        );
      })}
    </FieldGroup>
  );
}
