import { Checkbox } from "@/shared/components/ui/checkbox";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
  FieldTitle,
} from "@/shared/components/ui/field";
import type { SyllabusCreationContext } from "../../types/creation-context";

export function StandardChoiceFields({
  catalogs,
  selections,
  onChange,
  disabled = false,
}: {
  catalogs: SyllabusCreationContext["choiceCatalogs"];
  selections: Record<string, string[]>;
  onChange: (fieldName: string, ids: string[]) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex flex-col gap-6">
      {catalogs.flatMap((catalog) =>
        catalog.fieldNames.map((fieldName) => (
          <FieldSet key={`${catalog.key}-${fieldName}`} id={catalog.key === "sdg" ? "course-sdg-options" : undefined} disabled={disabled}>
            <FieldLegend>
              {catalog.key === "sdg" ? "Course SDGs" : catalog.label}
              {catalog.requiredFields.includes(fieldName) ? " (required)" : " (optional)"}
            </FieldLegend>
            <FieldDescription>
              {catalog.selectionMode === "single" ? "Select one choice." : "Select all that apply."}
              {catalog.key === "sdg" && ` ${(selections[fieldName] ?? []).length} selected. Select at least one course SDG to continue; SAM suggestions require your acceptance.`}
            </FieldDescription>
            <FieldGroup data-slot="checkbox-group">
              {catalog.options
                .filter((option) => !option.archived)
                .map((option) => {
                  const checked = selections[fieldName]?.includes(option.id) ?? false;
                  return (
                    <Field key={option.id} orientation="horizontal">
                      <Checkbox
                        id={`${fieldName}-${option.id}`}
                        disabled={disabled}
                        checked={checked}
                        onCheckedChange={(value) =>
                          onChange(
                            fieldName,
                            value === true
                              ? catalog.selectionMode === "single"
                                ? [option.id]
                                : [...(selections[fieldName] ?? []), option.id]
                              : (selections[fieldName] ?? []).filter((id) => id !== option.id),
                          )
                        }
                      />
                      <FieldContent>
                        <FieldLabel htmlFor={`${fieldName}-${option.id}`}>
                          <FieldTitle>{option.label}</FieldTitle>
                        </FieldLabel>
                      </FieldContent>
                    </Field>
                  );
                })}
            </FieldGroup>
          </FieldSet>
        )),
      )}
    </div>
  );
}
