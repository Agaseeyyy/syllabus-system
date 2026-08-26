"use client";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/shared/components/ui/alert-dialog";

import { DraftHeader } from "./draft-header";
import { PdfPreviewDialog } from "./pdf-preview-dialog";
import {
  SyllabusStructureSidebar,
  SyllabusStructureSidebarContent,
} from "./syllabus-structure-sidebar";
import { useAutoSave } from "@/modules/syllabus/hooks/use-auto-save";
import { useDraftSyllabusAi } from "@/modules/syllabus/hooks/use-draft-syllabus-ai";
import { useDraftSyllabusDraftActions } from "@/modules/syllabus/hooks/use-draft-syllabus-draft-actions";
import { useDraftSyllabusForm } from "@/modules/syllabus/hooks/use-draft-syllabus-form";
import { useDraftSyllabusNavigation } from "@/modules/syllabus/hooks/use-draft-syllabus-navigation";
import { useSubmitSyllabus } from "@/modules/syllabus/hooks/use-submit-syllabus";
import { DraftSyllabusLayoutContent } from "./draft-syllabus-layout-content";
import { TemplateFontProvider } from "@/modules/syllabus/components/editor/template-font-context";
import {
  DraftSyllabusLayoutSidebar,
  DraftSyllabusMobileAssistantTrigger,
} from "./draft-syllabus-layout-sidebar";
import { DraftSyllabusLayoutToolbar } from "./draft-syllabus-layout-toolbar";
import { isAiCopilotEligibleSection, isInlineAiCopilotSection } from "@/modules/syllabus/utils/ai-copilot";
import { existingHasContent } from "@/modules/syllabus/utils/mappers/ai-suggestion-loop-normalizer";
import type { SectionAiBindings } from "@/modules/syllabus/types/syllabus-section";
import type { SyllabusDraft } from "@/modules/syllabus/types/syllabus";
import type { ActivityLog } from "@/shared/types/approval";

export function DraftSyllabusLayout({
  syllabi,
  readOnly = false,
  initialComments = [],
}: {
  syllabi: SyllabusDraft;
  readOnly?: boolean;
  initialComments?: ActivityLog[];
}) {
  const { form, watchedContents, normalizeContentsForTemplate } =
    useDraftSyllabusForm(syllabi);
  const {
    sections,
    activeIndex,
    setActiveIndex,
    activeSection,
    activeGroupTitle,
    activeGroupSections,
    groupedByTitle,
    activeProgress,
    progressBySection,
    overallProgress,
    navigateToSection,
    navigateToGroup,
    goToPreviousSection,
    goToNextSection,
  } = useDraftSyllabusNavigation(syllabi, watchedContents);
  const ai = useDraftSyllabusAi({
    syllabi,
    form,
    sections,
    normalizeContentsForTemplate,
    setActiveIndex,
  });
  const {
    previewOpen,
    setPreviewOpen,
    previewUrl,
    previewError,
    isPreviewing,
    downloadingFormat,
    handleSave,
    handlePreview,
    handleDownload,
  } = useDraftSyllabusDraftActions({
    syllabi,
    form,
    watchedContents,
    normalizeContentsForTemplate,
    readOnly,
  });

  useAutoSave(form, syllabi.id, normalizeContentsForTemplate);
  const { handleSubmit, isSubmitting } = useSubmitSyllabus(form, syllabi.id, normalizeContentsForTemplate);

  const structureSidebarNav = {
    sections,
    activeId: activeSection?.id ?? "",
    activeGroupTitle,
    progressBySection,
    pendingSuggestionSectionIds: ai.pendingSuggestionSectionIds,
    syllabusId: syllabi.id,
    initialComments,
    onNavigate: navigateToSection,
    onNavigateGroup: navigateToGroup,
  };

  const copilotProps = {
    activeSection,
    selectedProgramOutcomes: syllabi.selectedProgramOutcomes,
    fullDraftInstruction: ai.fullDraftInstruction,
    onFullDraftInstructionChange: ai.setFullDraftInstruction,
    isGeneratingFull: ai.isGenerating,
    scopeOptions: sections
      .filter(isAiCopilotEligibleSection)
      .map((section) => ({
        id: section.id,
        label: section.label,
        value: section.id,
      })),
    selectedSectionIds: ai.selectedSectionIds,
    onSelectedSectionIdsChange: ai.setSelectedSectionIds,
    pendingSectionCount: ai.pendingSectionCount,
    onGenerateFullDraft: ai.runGenerate,
    onReviewSuggestions: ai.reviewPendingSuggestions,
    onAcceptAllPending: ai.acceptAllPending,

    suggestedBooks: ai.suggestedBooks,
    isSuggestingBooks: ai.isSuggestingBooks,
    suggestBooksError: ai.suggestBooksError,
    bookQuery: ai.bookQuery,
    onBookQueryChange: ai.setBookQuery,
    onSearchBooks: () => ai.suggestBooks(ai.bookQuery),
    onAddBookToReferences: ai.addBookToReferences,
  };

  const poCount = syllabi.selectedProgramOutcomes.length;
  const currentContents = form.getValues("contents");
  const sectionAi: SectionAiBindings | undefined =
    activeSection && isAiCopilotEligibleSection(activeSection)
      ? {
          pendingForSection: ai.pendingAiByKey[activeSection.id],
          existingForSection: existingHasContent(
            currentContents[activeSection.id],
          )
            ? currentContents[activeSection.id]
            : undefined,
          isGeneratingThisSection: ai.isGenerating,
          sectionAiDisabled:
            (activeSection.kind === "variable" && activeSection.readOnly) ||
            poCount === 0,
          sectionAiDisabledHint:
            activeSection.kind === "variable" && activeSection.readOnly
              ? "This field is fixed by the template."
              : poCount === 0
                ? "This syllabus needs at least one program outcome before AI can run."
                : undefined,
          onAcceptSectionPending: () => ai.acceptPendingKey(activeSection.id),
          onRejectSectionPending: () => ai.rejectPendingKey(activeSection.id),
        }
      : undefined;

  const copilotSidebar = <DraftSyllabusLayoutSidebar {...copilotProps} />;
  const mobileAssistantTrigger = (
    <DraftSyllabusMobileAssistantTrigger {...copilotProps} />
  );

  return (
    <div className="flex h-svh flex-col overflow-hidden bg-background">
      <AlertDialog
        open={ai.replaceConfirm !== null}
        onOpenChange={(open) => {
          if (!open) ai.setReplaceConfirm(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{ai.replaceConfirm?.title ?? ""}</AlertDialogTitle>
            <AlertDialogDescription>
              {ai.replaceConfirm?.description ?? ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel type="button">Cancel</AlertDialogCancel>
            <AlertDialogAction
              type="button"
              onClick={() => {
                ai.replaceConfirm?.onConfirm();
                ai.setReplaceConfirm(null);
              }}
            >
              Replace
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <DraftHeader
        sidebarContent={<SyllabusStructureSidebarContent {...structureSidebarNav} />}
        course={syllabi.course}
        academicYear={syllabi.academicYear}
        semester={syllabi.semester}
        yearLevel={syllabi.yearLevel}
        status={syllabi.status}
        overallProgress={overallProgress}
        onPreview={handlePreview}
        isPreviewing={isPreviewing}
        onDownload={handleDownload}
        downloadingFormat={downloadingFormat}
        onSave={form.handleSubmit(handleSave)}
        isSaving={form.formState.isSubmitting}
        hasChanges={form.formState.isDirty}
        onSubmit={handleSubmit}
        isSubmitting={isSubmitting}
      />

      <PdfPreviewDialog
        open={previewOpen}
        onOpenChange={setPreviewOpen}
        fileUrl={previewUrl}
        isLoading={isPreviewing}
        error={previewError}
      />

      <TemplateFontProvider templateId={syllabi.template.id}>
        <div className="flex min-h-0 flex-1 overflow-hidden bg-muted/40">
        <SyllabusStructureSidebar {...structureSidebarNav} />

        <DraftSyllabusLayoutContent
          activeSection={activeSection}
          activeGroupTitle={activeGroupTitle}
          activeGroupSections={activeGroupSections}
          form={form}
          sectionAi={sectionAi}
          pendingAiByKey={ai.pendingAiByKey}
          currentContents={currentContents}
          poCount={poCount}
          onAcceptPendingKey={ai.acceptPendingKey}
          onRejectPendingKey={ai.rejectPendingKey}
          onNavigateToSection={navigateToSection}
          assistantTrigger={mobileAssistantTrigger}
          canGoPrevious={activeGroupTitle ? true : activeIndex > 0 && sections.length > 0}
          canGoNext={activeGroupTitle ? true : sections.length > 0 && activeIndex < sections.length - 1}
          onPrevious={goToPreviousSection}
          onNext={goToNextSection}
          onSave={form.handleSubmit(handleSave)}
          isSaving={form.formState.isSubmitting}
          hasChanges={form.formState.isDirty}
        />

        {copilotSidebar}
        </div>
      </TemplateFontProvider>
    </div>
  );
}
