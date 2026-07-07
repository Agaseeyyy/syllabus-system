import { Controller } from "react-hook-form";

import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/shared/components/ui/field";
import { RichTextEditor } from "@/shared/components/forms/rich-text-editor";
import { Textarea } from "@/shared/components/ui/textarea";
import { isHtml } from "@/shared/utils/rich-text";
import { toSafeHeaderCase } from "@/shared/lib/utils";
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
                {templateField.richText || isHtml(field.value) ? (
                  <RichTextEditor
                    value={String(field.value ?? "")}
                    onChange={field.onChange}
                    placeholder={`Enter ${label.toLowerCase()}`}
                  />
                ) : (
                  <Textarea
                    {...field}
                    id={field.name}
                    value={String(field.value ?? "")}
                    aria-invalid={fieldState.invalid}
                    className="min-h-10 resize-none overflow-hidden"
                    placeholder={`Enter ${label.toLowerCase()}`}
                  />
                )}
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
