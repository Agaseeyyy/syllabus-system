"use client";

import { Controller } from "react-hook-form";
import { FieldCard } from "@/shared/components/workspace/field-card";
import type { EditableVariableSection } from "@/modules/syllabus/types/editor";
import type { SectionControl, SyllabusPath } from "@/modules/syllabus/types/syllabus-section";
import { ClickToEditField } from "./click-to-edit-field";
import { isEditableAutofillField } from "@syllabus-system/shared";

type ManagedSignatoryFieldEditorProps = {
  section: EditableVariableSection;
  designationSection: EditableVariableSection;
  control: SectionControl;
  isLockedByOther?: boolean;
  lockedByName?: string;
  onFocus?: () => void;
  onBlur?: () => void;
};

export function ManagedSignatoryFieldEditor({
  section,
  designationSection,
  control,
  isLockedByOther = false,
  lockedByName,
  onFocus,
  onBlur,
}: ManagedSignatoryFieldEditorProps) {
  return (
    <Controller
      name={`contents.${section.id}` as SyllabusPath}
      control={control}
      render={({ field: nameField }) => (
        <Controller
          name={`contents.${designationSection.id}` as SyllabusPath}
          control={control}
          render={({ field: designationField }) => {
            const name = String(nameField.value ?? "").trim();
            const designation = String(designationField.value ?? "").trim();

            return (
              <FieldCard
                label={section.label}
                fieldId={section.id}
                isFixed={Boolean(section.readOnly && designationSection.readOnly)}
                isAutoFilled={isEditableAutofillField(section.field)}
                isLockedByOther={isLockedByOther}
                lockedByName={lockedByName}
                onFocus={onFocus}
                onBlur={onBlur}
              >
                {!section.readOnly || !designationSection.readOnly ? (
                  <div className="flex flex-col gap-2">
                    <ClickToEditField label="Name" value={String(nameField.value ?? "")} onChange={nameField.onChange}
                      readOnly={section.readOnly || isLockedByOther} />
                    <ClickToEditField label="Designation" value={String(designationField.value ?? "")} onChange={designationField.onChange}
                      readOnly={designationSection.readOnly || isLockedByOther} />
                  </div>
                ) : <div className="min-h-12 rounded-md border border-border/40 bg-muted/20 px-3 py-2 text-xs text-foreground/80">
                  {name ? <p className="font-semibold text-foreground">{name}</p> : null}
                  {designation ? <p className={name ? "mt-0.5" : "font-semibold text-foreground"}>{designation}</p> : null}
                  {!name && !designation ? <span className="text-muted-foreground italic">No content.</span> : null}
                </div>}
              </FieldCard>
            );
          }}
        />
      )}
    />
  );
}
