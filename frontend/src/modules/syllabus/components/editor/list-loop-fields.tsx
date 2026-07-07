import { Controller } from "react-hook-form";
import { Plus, Trash2 } from "lucide-react";

import { Button } from "@/shared/components/ui/button";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/shared/components/ui/field";
import { RichTextEditor } from "@/shared/components/forms/rich-text-editor";
import { Textarea } from "@/shared/components/ui/textarea";
import { isHtml } from "@/shared/utils/rich-text";
import type { LoopRowsProps, SyllabusPath } from "@/modules/syllabus/types/syllabus-section";

type ListLoopFieldsProps = LoopRowsProps & {
  minLength: number;
  maxLength?: number;
  onAddRow: () => void;
  onRemoveRow: (rowIndex: number) => void;
};

export function ListLoopFields({
  section,
  control,
  rows,
  minLength,
  maxLength,
  onAddRow,
  onRemoveRow,
}: ListLoopFieldsProps) {
  const fieldName = section.fields[0]?.name;
  if (!fieldName) return null;
  const templateField = section.fields[0];

  return (
    <div className="flex flex-col gap-3">
      <FieldGroup className="gap-3">
        {rows.map((_, rowIndex) => {
          const name =
            `contents.${section.id}.${rowIndex}.${fieldName}` as SyllabusPath;

          return (
            <Controller
              key={rowIndex}
              name={name}
              control={control}
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <div className="flex items-start gap-3">
                    <FieldLabel
                      htmlFor={field.name}
                      className="mt-2 w-8 shrink-0 justify-end text-muted-foreground"
                    >
                      {rowIndex + 1}.
                    </FieldLabel>
                    <div className="min-w-0 flex-1">
                      {templateField.richText || isHtml(field.value) ? (
                        <RichTextEditor
                          value={String(field.value ?? "")}
                          onChange={field.onChange}
                          placeholder={`Enter ${section.label.toLowerCase()}`}
                        />
                      ) : (
                        <Textarea
                          {...field}
                          id={field.name}
                          value={String(field.value ?? "")}
                          aria-invalid={fieldState.invalid}
                          className="min-h-10 resize-none"
                          placeholder={`Enter ${section.label.toLowerCase()}`}
                        />
                      )}
                      {fieldState.invalid ? (
                        <FieldError errors={[fieldState.error]} />
                      ) : null}
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="mt-1 shrink-0 text-muted-foreground hover:text-destructive"
                      disabled={rows.length <= minLength}
                      onClick={() => onRemoveRow(rowIndex)}
                      aria-label={`Remove ${section.label} ${rowIndex + 1}`}
                    >
                      <Trash2 data-icon="inline-start" />
                    </Button>
                  </div>
                </Field>
              )}
            />
          );
        })}
      </FieldGroup>

      <Button
        type="button"
        variant="outline"
        className="border-dashed"
        disabled={typeof maxLength === "number" && rows.length >= maxLength}
        onClick={onAddRow}
      >
        <Plus data-icon="inline-start" />
        Add entry
      </Button>
    </div>
  );
}
