import { useState } from "react";
import { Controller } from "react-hook-form";
import { toast } from "sonner";
import { FieldCard } from "@/shared/components/workspace/field-card";
import { ClickToEditField } from "@/shared/components/workspace/click-to-edit-field";
import { cn } from "@/shared/utils/utils";
import type { EditableVariableSection } from "@/modules/syllabus/types/editor";
import type { SectionAiBindings, SectionControl, SyllabusPath } from "@/modules/syllabus/types/syllabus-section";
import {
  type CitationStyle,
  CITATION_STYLE_LABELS,
  isReferenceSection as isReferenceSectionHelper,
  reformatReferenceLines,
} from "@/modules/syllabus/utils/book-references";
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
  const [citationStyle, setCitationStyle] = useState<CitationStyle>("apa");
  const fieldName = `contents.${section.id}` as SyllabusPath;
  const hasPending =
    typeof sectionAi?.pendingForSection === "string" &&
    sectionAi.pendingForSection.trim().length > 0;
  const isReferenceSection = isReferenceSectionHelper(section);

  return (
    <Controller
      name={fieldName}
      control={control}
      render={({ field, fieldState }) => {
        const citationToolbar = isReferenceSection ? (
          <div className="flex flex-wrap items-center gap-2">
            <div
              role="radiogroup"
              aria-label="Citation format"
              className="inline-flex rounded-md border border-input bg-background/80 p-0.5 shadow-2xs select-none"
            >
              {(["apa", "acm", "ieee"] as const).map((styleKey) => (
                <button
                  key={styleKey}
                  type="button"
                  role="radio"
                  aria-checked={citationStyle === styleKey}
                  onClick={() => {
                    setCitationStyle(styleKey);
                    if (typeof field.value === "string" && field.value.trim()) {
                      const reformatted = reformatReferenceLines(
                        String(field.value),
                        styleKey,
                      );
                      if (reformatted !== field.value) {
                        field.onChange(reformatted);
                        toast.success(
                          `Reformatted references to ${CITATION_STYLE_LABELS[styleKey].label}.`,
                        );
                      }
                    }
                  }}
                  className={cn(
                    "py-0.5 px-2 rounded text-[11px] font-medium transition-all cursor-pointer",
                    citationStyle === styleKey
                      ? "bg-primary text-primary-foreground shadow-2xs font-semibold"
                      : "text-muted-foreground hover:text-foreground hover:bg-muted/40",
                  )}
                  title={CITATION_STYLE_LABELS[styleKey].description}
                >
                  {CITATION_STYLE_LABELS[styleKey].short}
                </button>
              ))}
            </div>
          </div>
        ) : undefined;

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
              extraHeaderActions={citationToolbar}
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
            extraHeaderActions={citationToolbar}
            readOnly={section.readOnly || isLockedByOther}
            onFocus={onFocus}
            onBlur={onBlur}
          />
        );
      }}
    />
  );
}
