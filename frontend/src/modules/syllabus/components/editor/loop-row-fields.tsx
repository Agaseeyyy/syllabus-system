import { Controller } from "react-hook-form";
import { ClickToEditField } from "./click-to-edit-field";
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
    <div className="@container w-full">
      <div className="grid grid-cols-1 @lg:grid-cols-2 @3xl:grid-cols-3 gap-3.5">
          {visibleFields.map((templateField) => {
          const label = templateField.label || toSafeHeaderCase(templateField.name);
          const name =
            `contents.${section.id}.${rowIndex}.${templateField.name}` as SyllabusPath;
          const isLocked = Boolean(templateField.locked);

          return (
            <Controller
              key={templateField.name}
              name={name}
              control={control}
              render={({ field }) => (
                <ClickToEditField
                  label={label}
                  fieldId={`${section.id}-${rowIndex}-${templateField.name}`}
                  value={String(field.value ?? "")}
                  onChange={field.onChange}
                  isFixed={isLocked}
                  placeholder={`Enter ${label.toLowerCase()}...`}
                />
              )}
            />
          );
        })}
      </div>
    </div>
  );
}
