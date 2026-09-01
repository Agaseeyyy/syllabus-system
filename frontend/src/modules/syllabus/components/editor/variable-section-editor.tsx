import { useState } from "react";
import { Controller } from "react-hook-form";
import { Wand2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/shared/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shared/components/ui/card";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/shared/components/ui/field";
import { RichTextEditor } from "@/shared/components/forms/rich-text-editor";
import { cn } from "@/shared/utils/utils";
import type { EditableVariableSection } from "@/modules/syllabus/types/editor";
import type { SectionAiBindings, SectionControl, SyllabusPath } from "@/modules/syllabus/types/syllabus-section";
import {
  type CitationStyle,
  CITATION_STYLE_LABELS,
  reformatReferenceLines,
} from "@/modules/syllabus/utils/book-references";
import { SectionAiDiff } from "./section-ai-diff";

type VariableSectionEditorProps = {
  section: EditableVariableSection;
  control: SectionControl;
  sectionAi?: SectionAiBindings;
  hideDescription?: boolean;
};

export function VariableSectionEditor({
  section,
  control,
  sectionAi,
  hideDescription,
}: VariableSectionEditorProps) {
  const [citationStyle, setCitationStyle] = useState<CitationStyle>("apa");
  const fieldName = `contents.${section.id}` as SyllabusPath;
  const hasPending =
    typeof sectionAi?.pendingForSection === "string" &&
    sectionAi.pendingForSection.trim().length > 0;
  const isReferenceSection = /reference|resource|reading|textbook/i.test(
    `${section.id} ${section.label}`,
  );

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-2">
          <CardTitle>{section.label}</CardTitle>
          {isReferenceSection && (
            <span className="text-[10px] uppercase tracking-wider font-semibold text-primary/80 bg-primary/10 px-2 py-0.5 rounded">
              Format: {CITATION_STYLE_LABELS[citationStyle].short}
            </span>
          )}
        </div>
        {!hideDescription ? (
          <CardDescription>
            Fill out this section as it should appear in the exported syllabus.
          </CardDescription>
        ) : null}
      </CardHeader>
      <CardContent>
        <FieldGroup>
          <Controller
            name={fieldName}
            control={control}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid} className="gap-2.5">
                <div className="flex items-center justify-between gap-2">
                  <FieldLabel htmlFor={field.name}>{section.label}</FieldLabel>
                </div>

                {/* Contextual Citation Style Toolbar for References / Readings */}
                {isReferenceSection && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/70 bg-muted/30 px-3 py-2 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-medium text-muted-foreground">
                        Citation Style:
                      </span>
                      <div
                        role="radiogroup"
                        aria-label="Citation format"
                        className="inline-flex rounded-md border border-input bg-background p-0.5 shadow-2xs select-none"
                      >
                        {(["apa", "acm", "ieee"] as const).map((styleKey) => (
                          <button
                            key={styleKey}
                            type="button"
                            role="radio"
                            aria-checked={citationStyle === styleKey}
                            onClick={() => setCitationStyle(styleKey)}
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

                    {typeof field.value === "string" && field.value.trim() && (
                      <Button
                        type="button"
                        variant="outline"
                        size="xs"
                        className="h-6 text-[11px] gap-1 cursor-pointer"
                        onClick={() => {
                          const reformatted = reformatReferenceLines(
                            String(field.value),
                            citationStyle,
                          );
                          field.onChange(reformatted);
                          toast.success(
                            `Reformatted references to ${CITATION_STYLE_LABELS[citationStyle].label}`,
                          );
                        }}
                        title={`Reformat existing list into ${CITATION_STYLE_LABELS[citationStyle].label}`}
                      >
                        <Wand2 className="size-3 text-primary" />
                        <span>Reformat to {CITATION_STYLE_LABELS[citationStyle].short}</span>
                      </Button>
                    )}
                  </div>
                )}

                {hasPending && sectionAi ? (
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
                ) : (
                  <RichTextEditor
                    value={String(field.value ?? "")}
                    onChange={field.onChange}
                    disabled={section.readOnly}
                    placeholder={`Enter ${section.label.toLowerCase()}`}
                    variant="inline"
                  />
                )}
                {fieldState.invalid ? (
                  <FieldError errors={[fieldState.error]} />
                ) : null}
              </Field>
            )}
          />
        </FieldGroup>
      </CardContent>
    </Card>
  );
}
