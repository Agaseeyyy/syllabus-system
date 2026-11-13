import { Controller } from "react-hook-form";
import type { CSSProperties } from "react";
import { FieldCard } from "@/shared/components/workspace/field-card";
import { ClickToEditField } from "./click-to-edit-field";
import type { EditableVariableSection } from "@/modules/syllabus/types/editor";
import type { SectionAiBindings, SectionControl, SyllabusPath } from "@/modules/syllabus/types/syllabus-section";
import { SectionAiDiff } from "./section-ai-diff";
import { isEditableAutofillField } from "@syllabus-system/shared";
import { hasAiContentChanges } from "@/modules/syllabus/utils/ai-field-content";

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
  return (
    <Controller
      name={fieldName}
      control={control}
      render={({ field }) => {
        if (sectionAi && typeof sectionAi.pendingForSection === "string" && hasAiContentChanges(field.value, sectionAi.pendingForSection)) {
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
              <div style={{ "--field-text-align": section.field.defaultAlignment } as CSSProperties}><SectionAiDiff
                section={section}
                pending={sectionAi.pendingForSection as string}
                existing={
                  typeof field.value === "string"
                    ? field.value
                    : undefined
                }
                onAccept={sectionAi.onAcceptSectionPending}
                onReject={sectionAi.onRejectSectionPending}
                onReviewField={sectionAi.onReviewFieldPending}
                disabled={sectionAi.isApplyingSuggestion}
                fieldReviewDisabledHint={sectionAi.fieldReviewDisabledHint}
                reviewWholeField={sectionAi.reviewWholeField}
                reviewedFields={sectionAi.reviewedFields}
                authorizedNodeIds={sectionAi.authorizedNodeIds}
                operations={sectionAi.operations}
                referenceReview={sectionAi.referenceReview}
                selectionSummary={sectionAi.selectionSummary}
              /></div>
            </FieldCard>
          );
        }

        return (
          <ClickToEditField
            defaultAlignment={section.field.defaultAlignment}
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
