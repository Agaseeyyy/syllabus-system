import { Controller } from "react-hook-form";
import { Plus, Trash2 } from "lucide-react";

import { Button } from "@/shared/components/ui/button";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/shared/components/ui/field";
import { RichTextEditor } from "@/shared/components/forms/rich-text-editor";
import { ClickToEditField } from "./click-to-edit-field";
import type { LoopRowsProps, SyllabusPath } from "@/modules/syllabus/types/syllabus-section";
import { ChoiceListFieldEditor } from "./choice-list-field-editor";
import { getChoiceCatalogKey } from "@syllabus-system/shared";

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
  choiceCatalogs = [],
  choiceDisabled = false,
}: ListLoopFieldsProps) {
  const fieldName = section.fields[0]?.name;
  if (!fieldName) return null;
  const templateField = section.fields[0];
  const mappedCatalog = templateField.valueSource === "choice"
    ? choiceCatalogs.find((item) => item.key === (getChoiceCatalogKey(templateField) ?? ""))
    : undefined;

  return (
    <div className="flex flex-col gap-3">
      <FieldGroup>
        {rows.map((_, rowIndex) => {
          const name = `contents.${section.id}.${rowIndex}.${fieldName}` as SyllabusPath;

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
                      className="mt-2 w-8 shrink-0 justify-end"
                    >
                      {rowIndex + 1}.
                    </FieldLabel>
                    <div className="min-w-0 flex-1">
                      {mappedCatalog ? (
                        <ChoiceListFieldEditor
                          value={String(field.value ?? "")}
                          catalog={mappedCatalog}
                          label={`${section.label} · Row ${rowIndex + 1}`}
                          onChange={field.onChange}
                          disabled={choiceDisabled}
                        />
                      ) : (
                        templateField.valueSource === "choice" ? (
                          <ClickToEditField
                            defaultAlignment={templateField.defaultAlignment}
                            label={section.label}
                            value={String(field.value ?? "")}
                            onChange={field.onChange}
                            isFixed
                            readOnly={choiceDisabled}
                          />
                        ) : (
                          <RichTextEditor
                            defaultAlignment={templateField.defaultAlignment}
                            value={String(field.value ?? "")}
                            onChange={field.onChange}
                            placeholder={`Enter ${section.label.toLowerCase()}`}
                            variant="inline"
                          />
                        )
                      )}
                      {fieldState.invalid ? <FieldError errors={[fieldState.error]} /> : null}
                    </div>
                    <Button
                      type="button"
                      variant="quiet-destructive"
                      size="icon"
                      className="mt-1 shrink-0"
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
        variant="outline" dashed
        disabled={typeof maxLength === "number" && rows.length >= maxLength}
        onClick={onAddRow}
      >
        <Plus data-icon="inline-start" />
        Add entry
      </Button>
    </div>
  );
}
