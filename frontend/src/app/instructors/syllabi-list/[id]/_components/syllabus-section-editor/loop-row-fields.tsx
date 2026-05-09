import { Controller } from "react-hook-form";

import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { toSafeHeaderCase } from "@/lib/utils";
import type { LoopEditorProps, SyllabusPath } from "./types";

type LoopRowFieldsProps = LoopEditorProps & {
  rowIndex: number;
};

export function LoopRowFields({
  section,
  control,
  rowIndex,
}: LoopRowFieldsProps) {
  return (
    <FieldGroup className="grid w-full grid-cols-1 gap-x-4 gap-y-5 sm:grid-cols-2">
      {section.fields.map((templateField) => {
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
                <Textarea
                  {...field}
                  id={field.name}
                  value={String(field.value ?? "")}
                  aria-invalid={fieldState.invalid}
                  className="min-h-10 resize-none overflow-hidden"
                  placeholder={`Enter ${label.toLowerCase()}`}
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
