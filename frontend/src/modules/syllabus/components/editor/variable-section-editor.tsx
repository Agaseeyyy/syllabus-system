import { Controller } from "react-hook-form";
import { FieldCard } from "@/shared/components/workspace/field-card";
import { ClickToEditField } from "./click-to-edit-field";
import type { EditableVariableSection } from "@/modules/syllabus/types/editor";
import type { SectionAiBindings, SectionControl, SyllabusPath } from "@/modules/syllabus/types/syllabus-section";
import { SectionAiDiff } from "./section-ai-diff";
import { isEditableAutofillField } from "@syllabus-system/shared";

type VariableSectionEditorProps = {
  section: EditableVariableSection;
  control: SectionControl;
  sectionAi?: SectionAiBindings;
  isLockedByOther?: boolean;
  lockedByName?: string;
  onFocus?: () => void;
  onBlur?: () => void;
  readOnly?: boolean;
};

export function VariableSectionEditor({
  section,
  control,
  sectionAi,
  isLockedByOther = false,
  lockedByName,
  onFocus,
  onBlur,
  readOnly = false,
}: VariableSectionEditorProps) {
  const fieldName = `contents.${section.id}` as SyllabusPath;
  const hasPending =
    typeof sectionAi?.pendingForSection === "string" &&
    sectionAi.pendingForSection.trim().length > 0;

  return (
    <Controller
      name={fieldName}
      control={control}
      render={({ field }) => {
        if (hasPending && sectionAi) {
          return (
            <FieldCard
              label={section.label}
              fieldId={section.id}
              isFixed={section.readOnly}
              isAutoFilled={isEditableAutofillField(section.field)}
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
                onReviewField={sectionAi.onReviewFieldPending}
                disabled={sectionAi.isApplyingSuggestion}
                fieldReviewDisabledHint={sectionAi.fieldReviewDisabledHint}
                reviewedFields={sectionAi.reviewedFields}
                authorizedNodeIds={sectionAi.authorizedNodeIds}
                operations={sectionAi.operations}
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
            isAutoFilled={isEditableAutofillField(section.field)}
            isLockedByOther={isLockedByOther}
            lockedByName={lockedByName}
            readOnly={section.readOnly || readOnly || isLockedByOther}
            onFocus={onFocus}
            onBlur={onBlur}
          />
        );
      }}
    />
  );
}
