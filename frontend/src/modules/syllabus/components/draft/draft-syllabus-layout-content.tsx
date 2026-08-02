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
import type { EditableSyllabusSection } from "@/modules/syllabus/types/editor";
import type { SyllabusDraftFormValues } from "@/modules/syllabus/types/wizard";

export function DraftSyllabusLayoutContent({
  activeSection,
  form,
  sectionAi,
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
  form: UseFormReturn<SyllabusDraftFormValues>;
  sectionAi: SectionAiBindings | undefined;
  assistantTrigger: React.ReactNode;
  canGoPrevious: boolean;
  canGoNext: boolean;
  onPrevious: () => void;
  onNext: () => void;
  onSave: () => void;
  isSaving: boolean;
  hasChanges: boolean;
}) {
  return (
    <main className="flex min-w-0 flex-1 flex-col">
      <ScrollArea className="min-h-0 flex-1">
        <form
          onSubmit={form.handleSubmit(onSave)}
          className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-6 lg:px-8"
        >
          {activeSection ? (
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
