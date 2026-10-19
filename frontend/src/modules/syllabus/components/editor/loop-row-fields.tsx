import { Controller } from "react-hook-form";
import { ClickToEditField } from "./click-to-edit-field";
import { toSafeHeaderCase } from "@/shared/utils/utils";
import type { LoopEditorProps, SyllabusPath } from "@/modules/syllabus/types/syllabus-section";
import { ChoiceListFieldEditor } from "./choice-list-field-editor";
import { getChoiceCatalogKey, isEditableAutofillField } from "@syllabus-system/shared";
import type { SyllabusChoiceCatalog } from "@/modules/syllabus/types/syllabus";
import { TopicSdgField } from "./topic-sdg-field";

type LoopRowFieldsProps = LoopEditorProps & {
  rowIndex: number;
  visibleFieldNames?: string[];
  choiceCatalogs?: SyllabusChoiceCatalog[];
  choiceDisabled?: boolean;
};

export function LoopRowFields({
  section,
  control,
  rowIndex,
  visibleFieldNames,
  choiceCatalogs = [],
  choiceDisabled = false,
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
              render={({ field }) => {
                const value = String(field.value ?? "");
                const catalogKey = getChoiceCatalogKey(templateField) ?? "";
                const catalog = choiceCatalogs.find((item) => item.key === catalogKey);
                if (section.topicContentField === templateField.name) return <TopicSdgField value={value} onChange={field.onChange}
                  defaultAlignment={templateField.defaultAlignment}
                  label={label} sectionId={section.id} rowIndex={rowIndex} control={control}
                  catalog={choiceCatalogs.find(item => item.key === "sdg")}
                  disabled={choiceDisabled || isLocked && !isEditableAutofillField(templateField)} />;
                if (templateField.valueSource === "choice" && catalog) {
                  return (
                    <div className="flex flex-col gap-1.5 rounded-lg border border-primary/20 bg-card/60 p-3.5 shadow-2xs">
                      <span className="text-xs font-semibold">{label}</span>
                      <ChoiceListFieldEditor
                        value={value}
                        catalog={catalog}
                        label={`${label} · Row ${rowIndex + 1}`}
                        onChange={field.onChange}
                        disabled={choiceDisabled}
                      />
                    </div>
                  );
                }
                return (
                  <ClickToEditField
                    defaultAlignment={templateField.defaultAlignment}
                    label={label}
                    fieldId={`${section.id}-${rowIndex}-${templateField.name}`}
                    value={value}
                    onChange={field.onChange}
                    isFixed={isLocked || templateField.valueSource === "choice"}
                    isAutoFilled={isEditableAutofillField(templateField)}
                    placeholder={`Enter ${label.toLowerCase()}...`}
                    readOnly={choiceDisabled}
                  />
                );
              }}
            />
          );
        })}
      </div>
    </div>
  );
}
