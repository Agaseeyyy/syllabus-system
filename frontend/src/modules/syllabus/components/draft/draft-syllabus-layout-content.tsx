"use client";

import type { UseFormReturn } from "react-hook-form";

import { DraftNavigationFooter } from "./draft-navigation-footer";
import { SyllabusSectionEditor } from "@/modules/syllabus/components/editor/syllabus-section-editor";
import type { SectionAiBindings } from "@/modules/syllabus/types/syllabus-section";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/shared/components/ui/empty";
import { ScrollArea } from "@/shared/components/ui/scroll-area";
import { Card, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { Separator } from "@/shared/components/ui/separator";
import type { EditableSyllabusSection } from "@/modules/syllabus/types/editor";
import type { SyllabusContents } from "@/modules/syllabus/types/syllabus";
import type { SyllabusDraftFormValues } from "@/modules/syllabus/types/wizard";
import { isAiCopilotEligibleSection } from "@/modules/syllabus/utils/ai-copilot";
import { existingHasContent } from "@/modules/syllabus/utils/mappers/ai-suggestion-loop-normalizer";

export function DraftSyllabusLayoutContent({
  activeSection,
  activeGroupTitle,
  activeGroupSections,
  form,
  sectionAi,
  pendingAiByKey,
  currentContents,
  poCount,
  onAcceptPendingKey,
  onRejectPendingKey,
  onNavigateToSection,
  assistantTrigger,
  canGoPrevious,
  canGoNext,
  onPrevious,
  onNext,
  onSave,
  isSaving,
  hasChanges,
}: {
  activeSection: EditableSyllabusSection | undefined;
  activeGroupTitle?: string | null;
  activeGroupSections?: EditableSyllabusSection[] | null;
  form: UseFormReturn<SyllabusDraftFormValues>;
  sectionAi: SectionAiBindings | undefined;
  pendingAiByKey?: Record<string, unknown>;
  currentContents?: SyllabusContents;
  poCount?: number;
  onAcceptPendingKey?: (key: string) => void;
  onRejectPendingKey?: (key: string) => void;
  onNavigateToSection?: (id: string) => void;
  assistantTrigger: React.ReactNode;
  canGoPrevious: boolean;
  canGoNext: boolean;
  onPrevious: () => void;
  onNext: () => void;
  onSave: () => void;
  isSaving: boolean;
  hasChanges: boolean;
}) {
  const isGroupView = !!activeGroupTitle && !!activeGroupSections && activeGroupSections.length > 0;

  const getSectionAi = (section: EditableSyllabusSection): SectionAiBindings | undefined => {
    if (!pendingAiByKey || !currentContents || poCount === undefined) return undefined;
    if (!isAiCopilotEligibleSection(section)) return undefined;
    const pending = pendingAiByKey[section.id] as unknown;
    const existing = currentContents[section.id];
    const hasExisting = existingHasContent(existing as never) ? (existing as never) : undefined;
    // pending may be undefined if no suggestion
    if (pending === undefined && hasExisting === undefined) {
      // still need to provide disabled state for AI if eligible
    }
    return {
      pendingForSection: pending as unknown as string & never[],
      existingForSection: hasExisting as unknown as string & never[],
      isGeneratingThisSection: false,
      sectionAiDisabled:
        (section.kind === "variable" && section.readOnly) || poCount === 0,
      sectionAiDisabledHint:
        section.kind === "variable" && section.readOnly
          ? "This field is fixed by the template."
          : poCount === 0
            ? "This syllabus needs at least one program outcome before AI can run."
            : undefined,
      onAcceptSectionPending: () => onAcceptPendingKey?.(section.id),
      onRejectSectionPending: () => onRejectPendingKey?.(section.id),
    } as SectionAiBindings;
  };

  const scrollToSection = (id: string) => {
    const el = document.getElementById(`group-section-${id}`);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <main className="flex min-w-0 flex-1 flex-col">
      <ScrollArea className="min-h-0 flex-1">
        <form
          onSubmit={form.handleSubmit(onSave)}
          className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-6 lg:px-8"
        >
          {isGroupView ? (
            <div className="flex flex-col gap-6">
              <Card className="border-border shadow-sm">
                <CardHeader>
                  <CardTitle className="text-lg">{activeGroupTitle}</CardTitle>
                  <CardDescription>
                    Fill out this section as it should appear in the exported syllabus.
                  </CardDescription>
                </CardHeader>
              </Card>

              <nav
                aria-label="Section anchors"
                className="flex flex-wrap gap-2 rounded-lg border bg-card p-2"
              >
                {activeGroupSections!.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => scrollToSection(s.id)}
                    className="rounded-md border border-border bg-muted px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-accent hover:text-accent-foreground transition-colors"
                  >
                    {s.label}
                  </button>
                ))}
              </nav>

              <div className="flex flex-col gap-6">
                {activeGroupSections!.map((section, idx) => {
                  const bindings = getSectionAi(section);
                  // Use pending-aware binding if exists, otherwise fallback to generic
                  // For sections that have pending, SectionAiDiff will show; for others, editor shows normally
                  const hasPending = pendingAiByKey?.[section.id] !== undefined && pendingAiByKey?.[section.id] !== null;
                  const aiForThis = hasPending ? bindings : bindings?.pendingForSection !== undefined ? bindings : undefined;
                  // If single view's sectionAi matches this section, reuse it for accurate generating state
                  const effectiveAi = section.id === activeSection?.id && sectionAi ? sectionAi : (aiForThis ?? undefined);
                  return (
                    <div key={section.id} id={`group-section-${section.id}`} className="scroll-mt-6">
                      {idx > 0 ? <Separator className="mb-6 opacity-60" /> : null}
                      <SyllabusSectionEditor
                        section={section}
                        control={form.control}
                        setValue={form.setValue}
                        sectionAi={effectiveAi}
                        hideDescription
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          ) : activeSection ? (
            <SyllabusSectionEditor
              key={activeSection.id}
              section={activeSection}
              control={form.control}
              setValue={form.setValue}
              sectionAi={sectionAi}
            />
          ) : (
            <Empty>
              <EmptyHeader>
                <EmptyTitle>No editable fields</EmptyTitle>
                <EmptyDescription>
                  This template only contains locked fields. Nothing needs
                  instructor input on this draft.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          )}
        </form>
      </ScrollArea>

      <DraftNavigationFooter
        canGoPrevious={canGoPrevious}
        canGoNext={canGoNext}
        isSaving={isSaving}
        hasChanges={hasChanges}
        onPrevious={onPrevious}
        onNext={onNext}
        onSave={onSave}
        assistantTrigger={assistantTrigger}
      />
    </main>
  );
}
