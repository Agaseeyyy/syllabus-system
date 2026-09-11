import { Controller } from "react-hook-form";
import { FieldCard } from "@/shared/components/workspace/field-card";
import { ClickToEditField } from "@/shared/components/workspace/click-to-edit-field";
import type { EditableVariableSection } from "@/modules/syllabus/types/editor";
import type { SectionAiBindings, SectionControl, SyllabusPath } from "@/modules/syllabus/types/syllabus-section";
import { SectionAiDiff } from "./section-ai-diff";

type VariableSectionEditorProps = {
  section: EditableVariableSection;
  control: SectionControl;
  sectionAi?: SectionAiBindings;
  hideDescription?: boolean;
  isLockedByOther?: boolean;
  lockedByName?: string;
  onFocus?: () => void;
  onBlur?: () => void;
};

export function VariableSectionEditor({
  section,
  control,
  sectionAi,
  hideDescription,
  isLockedByOther = false,
  lockedByName,
  onFocus,
  onBlur,
}: VariableSectionEditorProps) {
  const fieldName = `contents.${section.id}` as SyllabusPath;
  const hasPending =
    typeof sectionAi?.pendingForSection === "string" &&
    sectionAi.pendingForSection.trim().length > 0;

  return (
    <Controller
      name={fieldName}
      control={control}
      render={({ field, fieldState }) => {
        if (hasPending && sectionAi) {
          return (
            <FieldCard
              label={section.label}
              fieldId={section.id}
              isFixed={section.readOnly}
              isLockedByOther={isLockedByOther}
              lockedByName={lockedByName}
              hasAiDiff={true}
              onAcceptAi={sectionAi.onAcceptSectionPending}
              onRejectAi={sectionAi.onRejectSectionPending}
              isGeneratingAi={sectionAi.isGeneratingThisSection}
              onFocus={onFocus}
              onBlur={onBlur}
            >
              <SectionAiDiff
                section={section}
                pending={sectionAi.pendingForSection as string}
                existing={
                  typeof sectionAi.existingForSection === "string"
                    ? sectionAi.existingForSection
                    : undefined
                }
                onAccept={sectionAi.onAcceptSectionPending}
                onReject={sectionAi.onRejectSectionPending}
              />
            </FieldCard>
          );
        }

        return (
          <ClickToEditField
            label={section.label}
            fieldId={section.id}
            value={String(field.value ?? "")}
            onChange={field.onChange}
            isFixed={section.readOnly}
            isLockedByOther={isLockedByOther}
            lockedByName={lockedByName}
            readOnly={section.readOnly || isLockedByOther}
            onFocus={onFocus}
            onBlur={onBlur}
          />
        );
      }}
    />
  );
}
