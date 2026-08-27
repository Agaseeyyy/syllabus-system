"use client";

import { useState, useEffect } from "react";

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

import { Lock } from "lucide-react";
import { DraftHeader } from "./draft-header";
import { PdfPreviewDialog } from "./pdf-preview-dialog";
import {
  SyllabusStructureSidebar,
  SyllabusStructureSidebarContent,
} from "./syllabus-structure-sidebar";
import { useAutoSave } from "@/modules/syllabus/hooks/use-auto-save";
import { useSyllabusLock } from "@/modules/syllabus/hooks/use-syllabus-lock";
import { useDraftSyllabusAi } from "@/modules/syllabus/hooks/use-draft-syllabus-ai";
import { useDraftSyllabusDraftActions } from "@/modules/syllabus/hooks/use-draft-syllabus-draft-actions";
import { useDraftSyllabusForm } from "@/modules/syllabus/hooks/use-draft-syllabus-form";
import { useDraftSyllabusNavigation } from "@/modules/syllabus/hooks/use-draft-syllabus-navigation";
import { useSubmitSyllabus } from "@/modules/syllabus/hooks/use-submit-syllabus";
import { ImportUnmappedSheet } from "./import-unmapped-sheet";
import { Button } from "@/shared/components/ui/button";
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
import type { SyllabusDraft, SyllabusContents } from "@/modules/syllabus/types/syllabus";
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

  const [unmappedOpen, setUnmappedOpen] = useState(false);
  const [unmappedDismissed, setUnmappedDismissed] = useState(false);

  const importMeta = (watchedContents as Record<string, unknown>)?._importMeta as
    | { unmapped?: { heading: string; excerpt: string }[]; stats?: unknown; filename?: string }
    | undefined;
  const unmappedItems = Array.isArray(importMeta?.unmapped) ? importMeta.unmapped : [];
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
    fieldLocks,
    isFieldLockedByOther,
    getFieldLockedByName,
    lockField,
    unlockField,
  } = useSyllabusLock({
    syllabusId: syllabi.id,
    readOnly,
    onRemoteUpdate: (updatedContents) => {
      form.reset({
        ...form.getValues(),
        contents: updatedContents as unknown as SyllabusContents,
      });
    },
    onRemoteFieldUpdate: (fieldKey, value) => {
      form.setValue(`contents.${fieldKey}` as any, value as any, {
        shouldDirty: false,
      });
    },
  });

  const isCurrentSectionLocked = activeSection?.id ? isFieldLockedByOther(activeSection.id) : false;

  useEffect(() => {
    if (activeSection?.id && !readOnly) {
      lockField(activeSection.id);
    }
  }, [activeSection?.id, readOnly, lockField]);

  const effectiveReadOnly = readOnly || isCurrentSectionLocked;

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
    readOnly: effectiveReadOnly,
  });

  const { flushSave } = useAutoSave(
    form,
    syllabi.id,
    normalizeContentsForTemplate,
    4000,
    readOnly || isCurrentSectionLocked,
    activeSection?.id,
  );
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
        readOnly={effectiveReadOnly}
      />

      {isCurrentSectionLocked && (
        <div className="flex items-center justify-between border-b bg-amber-500/15 border-amber-500/30 px-4 py-2 text-xs text-amber-950 dark:text-amber-200 shrink-0">
          <div className="flex items-center gap-2">
            <Lock className="size-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>
              <strong>Section Locked:</strong> <em>{activeSection?.label}</em> is currently being edited by <em>{getFieldLockedByName(activeSection?.id ?? "")}</em>. Other sections remain open for editing. Changes will auto-sync when saved.
            </span>
          </div>
        </div>
      )}

      {unmappedItems.length > 0 && !unmappedDismissed ? (
        <div className="flex items-center justify-between border-b bg-amber-500/10 px-4 py-1.5 text-xs text-amber-950 dark:text-amber-200 shrink-0">
          <div className="flex items-center gap-2 truncate">
            <span className="font-semibold">Import Notes:</span>
            <span className="truncate">
              {unmappedItems.length} section(s) from {importMeta?.filename || "your imported file"} were not mapped to this template.
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setUnmappedOpen(true)}
              className="h-6 px-2 text-xs bg-background/80 hover:bg-background cursor-pointer"
            >
              View Notes ({unmappedItems.length})
            </Button>
            <button
              type="button"
              onClick={() => setUnmappedDismissed(true)}
              className="text-muted-foreground hover:text-foreground text-xs px-1 cursor-pointer"
              aria-label="Dismiss banner"
            >
              ✕
            </button>
          </div>
        </div>
      ) : null}

      <ImportUnmappedSheet
        open={unmappedOpen}
        onOpenChange={setUnmappedOpen}
        items={unmappedItems}
        filename={importMeta?.filename}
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
          readOnly={effectiveReadOnly}
          isFieldLockedByOther={isFieldLockedByOther}
          getFieldLockedByName={getFieldLockedByName}
          onSectionFocus={lockField}
          onSectionBlur={flushSave}
        />

        {copilotSidebar}
        </div>
      </TemplateFontProvider>
    </div>
  );
}
