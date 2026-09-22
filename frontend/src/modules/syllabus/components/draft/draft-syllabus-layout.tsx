"use client";

import { useState, useEffect, useMemo, useCallback } from "react";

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

import { useAutoSave } from "@/modules/syllabus/hooks/use-auto-save";
import { useSyllabusLock } from "@/modules/syllabus/hooks/use-syllabus-lock";
import { useDraftSyllabusAi } from "@/modules/syllabus/hooks/use-draft-syllabus-ai";
import { useDraftSyllabusDraftActions } from "@/modules/syllabus/hooks/use-draft-syllabus-draft-actions";
import { useDraftSyllabusForm } from "@/modules/syllabus/hooks/use-draft-syllabus-form";
import { useDraftSyllabusNavigation } from "@/modules/syllabus/hooks/use-draft-syllabus-navigation";
import { useSubmitSyllabus } from "@/modules/syllabus/hooks/use-submit-syllabus";
import type { SubmitConfirm } from "@/modules/syllabus/hooks/use-submit-syllabus";
import { ImportUnmappedSheet } from "./import-unmapped-sheet";
import { Button } from "@/shared/components/ui/button";
import { useSyllabusDetailBase } from "@/shared/hooks/use-syllabus-detail-href";
import { Sheet, SheetContent, SheetTitle } from "@/shared/components/ui/sheet";
import { DraftSyllabusLayoutContent } from "./draft-syllabus-layout-content";
import { TemplateFontProvider } from "@/modules/syllabus/components/editor/template-font-context";
import {
  DraftSyllabusLayoutSidebar,
  DraftSyllabusMobileAssistantTrigger,
} from "./draft-syllabus-layout-sidebar";
import { isAiCopilotEligibleSection, isInlineAiCopilotSection } from "@/modules/syllabus/utils/ai-copilot";
import { existingHasContent } from "@/modules/syllabus/utils/mappers/ai-suggestion-loop-normalizer";
import { WorkspaceHeader, WorkspaceSidebar, type WorkspaceSectionItem } from "@/shared/components/workspace";
import { buildTemplateDocumentSections, type TemplateDocumentSection } from "@/modules/templates/utils/template-document-sections";
import { DraftPreviewPane } from "./draft-preview-pane";
import { DownloadMenu } from "@/shared/components/download/download-menu";
import { ActiveEditorProvider } from "@/shared/components/forms/active-editor-context";
import { AICopilotPanel } from "@/modules/syllabus/components/ai-copilot/ai-copilot-panel";
import { BotIcon } from "lucide-react";
import { cn, getOrdinalSuffix } from "@/shared/utils/utils";
import type { SectionAiBindings } from "@/modules/syllabus/types/syllabus-section";
import type { SyllabusDraft, SyllabusContents } from "@/modules/syllabus/types/syllabus";
import type { ActivityLog } from "@/shared/types/approval";

export function DraftSyllabusLayout({
  syllabi,
  readOnly = false,
  initialComments = [],
  initialSectionId,
}: {
  syllabi: SyllabusDraft;
  readOnly?: boolean;
  initialComments?: ActivityLog[];
  initialSectionId?: string;
}) {
  const syllabiListHref = useSyllabusDetailBase();
  const { form, watchedContents, normalizeContentsForTemplate } =
    useDraftSyllabusForm(syllabi);

  const [unmappedOpen, setUnmappedOpen] = useState(false);
  const [unmappedDismissed, setUnmappedDismissed] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [isSplitPreviewOpen, setIsSplitPreviewOpen] = useState(false);
  const [isAiPanelOpen, setIsAiPanelOpen] = useState(false);
  // Docked panels only fit on large screens; below lg (1024px) the sections
  // sidebar opens as an overlay Sheet, below xl (1280px) the AI panel does,
  // and below 2xl (1536px) the split preview does — a usable sidebar +
  // editor + preview three-pane needs that much width. Sheets must not
  // render before the breakpoint is known: server render has no matchMedia,
  // and an open Radix dialog during hydration breaks the tree.
  const [isWideLayout, setIsWideLayout] = useState(false);
  const [isSidebarDocked, setIsSidebarDocked] = useState(false);
  const [isPreviewDocked, setIsPreviewDocked] = useState(false);
  const [panelsMounted, setPanelsMounted] = useState(false);
  useEffect(() => {
    const xl = window.matchMedia("(min-width: 1280px)");
    const lg = window.matchMedia("(min-width: 1024px)");
    const xxl = window.matchMedia("(min-width: 1536px)");
    const onChange = () => {
      setIsWideLayout(xl.matches);
      setIsSidebarDocked(lg.matches);
      setIsPreviewDocked(xxl.matches);
      setIsSidebarOpen(lg.matches);
      setPanelsMounted(true);
    };
    onChange();
    xl.addEventListener("change", onChange);
    lg.addEventListener("change", onChange);
    xxl.addEventListener("change", onChange);
    return () => {
      xl.removeEventListener("change", onChange);
      lg.removeEventListener("change", onChange);
      xxl.removeEventListener("change", onChange);
    };
  }, []);

  const openRevisionLogs = (initialComments || []).filter(
    (log) => log.action === "REQUESTED_CHANGES" || log.action === "REVISED",
  );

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
    incompleteSections,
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
    readOnly || isCurrentSectionLocked,
    activeSection?.id,
  );
  const [submitConfirm, setSubmitConfirm] = useState<SubmitConfirm | null>(null);
  const { handleSubmit, isSubmitting } = useSubmitSyllabus(
    form,
    syllabi.id,
    normalizeContentsForTemplate,
    incompleteSections,
    setSubmitConfirm,
  );

  const handleSectionBlur = async (fieldKey: string) => {
    await flushSave(fieldKey);
    unlockField(fieldKey);
  };

  const copilotProps = {
    activeSection,
    selectedProgramOutcomes: syllabi.selectedProgramOutcomes,
    fullDraftInstruction: ai.fullDraftInstruction,
    onFullDraftInstructionChange: ai.setFullDraftInstruction,
    isGeneratingFull: ai.isGenerating,
    generationProgress: ai.generationProgress,
    generationEvents: ai.generationEvents,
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

  const docSections = useMemo(() => {
    const rawStructure = syllabi.template.structure ?? { variables: [], loops: [] };
    const safeStructure = {
      variables: (rawStructure.variables ?? []).map((v) => ({
        ...v,
        locked: Boolean(v.locked),
      })),
      loops: (rawStructure.loops ?? []).map((l) => ({
        ...l,
        fields: (l.fields ?? []).map((f) => ({
          ...f,
          locked: Boolean(f.locked),
        })),
      })),
      sectionOrder: rawStructure.sectionOrder ?? [],
    };
    return buildTemplateDocumentSections(
      safeStructure as any,
      (syllabi.template.lockedFields ?? {}) as any
    );
  }, [syllabi.template.structure, syllabi.template.lockedFields]);

  const [activeDocSectionId, setActiveDocSectionId] = useState<string>(initialSectionId ?? "");

  useEffect(() => {
    if (docSections.length > 0) {
      setActiveDocSectionId((current) => {
        // 1. If currently active section is still valid, retain it
        if (current && docSections.some((s) => s.id === current)) {
          return current;
        }
        // 2. If initialSectionId from URL/server is valid, use it for initial load
        if (initialSectionId && docSections.some((s) => s.id === initialSectionId)) {
          return initialSectionId;
        }
        // 3. Fallback to the first section
        return docSections[0].id;
      });
    }
  }, [docSections, initialSectionId]);

  const handleSelectDocSection = useCallback((sectionId: string) => {
    setActiveDocSectionId(sectionId);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("section", sectionId);
      window.history.replaceState(null, "", url.toString());
    }
  }, []);

  const activeDocSection = useMemo(() => {
    return docSections.find((s) => s.id === activeDocSectionId) ?? docSections[0];
  }, [docSections, activeDocSectionId]);

  const sidebarSections = useMemo<WorkspaceSectionItem[]>(() => {
    return docSections.map((ds) => {
      const varNames = ds.variables.map((v) => v.name);
      const loopNames = ds.loops.map((l) => l.name);
      const allKeys = [...varNames, ...loopNames];
      const isLocked = allKeys.some((k) => isFieldLockedByOther(k));
      const lockedBy = allKeys.map((k) => getFieldLockedByName(k)).find(Boolean);
      const revisionCount = openRevisionLogs.filter((log) =>
        allKeys.some((k) => log.sectionPath === k || String(log.sectionPath).toLowerCase().includes(k.toLowerCase())) ||
        (log.sectionPath && String(log.sectionPath).toLowerCase().includes(ds.title.toLowerCase()))
      ).length;
      const hasPending = allKeys.some((k) => ai.pendingAiByKey[k] !== undefined);

      let completedCount = 0;
      let totalCount = 0;

      for (const key of allKeys) {
        const prog = progressBySection[key];
        if (prog) {
          completedCount += prog.completed;
          totalCount += prog.total;
        }
      }

      const status: "empty" | "active" | "done" =
        totalCount === 0 || completedCount >= totalCount
          ? "done"
          : completedCount === 0
            ? "empty"
            : "active";

      return {
        id: ds.id,
        title: ds.title,
        variableCount: ds.variables.length,
        loopCount: ds.loops.length,
        lockedCount: ds.lockedCount,
        isLockedByOther: isLocked,
        lockedByName: lockedBy,
        revisionCommentsCount: revisionCount,
        hasPendingAi: hasPending,
        progress: {
          completed: completedCount,
          total: totalCount,
          status,
        },
      };
    });
  }, [docSections, isFieldLockedByOther, getFieldLockedByName, openRevisionLogs, ai.pendingAiByKey, progressBySection]);

  const activeDocIndex = docSections.findIndex((s) => s.id === activeDocSection?.id);
  const canGoPrevious = activeDocIndex > 0;
  const canGoNext = activeDocIndex >= 0 && activeDocIndex < docSections.length - 1;
  const handlePreviousDocSection = () => {
    if (activeDocIndex > 0) handleSelectDocSection(docSections[activeDocIndex - 1].id);
  };
  const handleNextDocSection = () => {
    if (activeDocIndex >= 0 && activeDocIndex < docSections.length - 1) {
      handleSelectDocSection(docSections[activeDocIndex + 1].id);
    }
  };

  return (
    <ActiveEditorProvider>
      <TemplateFontProvider templateId={syllabi.template.id}>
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

          <AlertDialog
            open={submitConfirm !== null}
            onOpenChange={(open) => {
              if (!open) setSubmitConfirm(null);
            }}
          >
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>{submitConfirm?.title ?? ""}</AlertDialogTitle>
                <AlertDialogDescription>
                  {submitConfirm?.description ?? ""}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel type="button">Keep Editing</AlertDialogCancel>
                <AlertDialogAction
                  type="button"
                  onClick={() => {
                    submitConfirm?.onConfirm();
                    setSubmitConfirm(null);
                  }}
                >
                  {submitConfirm?.confirmLabel ?? "Submit"}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>

          <WorkspaceHeader
            isSidebarOpen={isSidebarOpen}
            onToggleSidebar={() => setIsSidebarOpen((v) => !v)}
            entityType="SYLLABUS"
            entityCode={syllabi.course?.courseCode}
            breadcrumbHref={syllabiListHref}
            breadcrumbLabel="Syllabi List"
            title={syllabi.course?.title || "Draft Syllabus"}
            metadata={
              <span className="hidden lg:inline-flex text-xs text-muted-foreground font-medium">
                {syllabi.academicYear} · {syllabi.semester} ·{" "}
                {syllabi.yearLevel}
                {getOrdinalSuffix(syllabi.yearLevel)} Year
              </span>
            }
            isPreviewOpen={isSplitPreviewOpen}
            onTogglePreview={() => {
              setIsSplitPreviewOpen((v) => !v);
              setIsAiPanelOpen(false);
              if (!isSplitPreviewOpen && !previewUrl) {
                handlePreview();
              }
            }}
            isAiOpen={isAiPanelOpen}
            onToggleAi={() => {
              setIsAiPanelOpen((v) => !v);
              setIsSplitPreviewOpen(false);
            }}
            isAiGenerating={ai.isGenerating}
            hasPendingAi={ai.pendingSectionCount > 0}
            downloadMenu={
              <DownloadMenu
                onDownload={handleDownload}
                downloadingFormat={downloadingFormat}
                variant="icon"
              />
            }
            saveState={{
              isSaving: form.formState.isSubmitting,
              hasChanges: form.formState.isDirty,
              onSave: form.handleSubmit(handleSave),
            }}
            submitAction={{
              isSubmitting,
              onSubmit: handleSubmit,
              label: "Submit for Review",
              disabled: readOnly,
            }}
            readOnly={readOnly}
          />

          {unmappedItems.length > 0 && !unmappedDismissed ? (
            <div className="flex items-center justify-between border-b bg-amber-500/10 px-4 py-1.5 text-xs text-amber-950 dark:text-amber-200 shrink-0">
              <div className="flex items-center gap-2 truncate">
                <span className="font-semibold">Import Notes:</span>
                <span className="truncate">
                  The system did not map {unmappedItems.length} sections from {importMeta?.filename || "the imported file"} to this template.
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

          <div className="flex min-h-0 flex-1 overflow-hidden bg-background">
            {isSidebarOpen && isSidebarDocked && (
              <WorkspaceSidebar
                sections={sidebarSections}
                activeSectionId={activeDocSection?.id ?? ""}
                onSelectSection={handleSelectDocSection}
                title="Document Sections"
                statsText={`${Math.round(overallProgress)}% complete`}
              />
            )}

            {!isSidebarDocked && panelsMounted && (
              <Sheet open={isSidebarOpen} onOpenChange={setIsSidebarOpen}>
                <SheetContent side="left" className="gap-0 p-0 data-[side=left]:w-72">
                  <SheetTitle className="sr-only">Document Sections</SheetTitle>
                  <WorkspaceSidebar
                    className="h-full [&>div:first-child]:pr-12"
                    sections={sidebarSections}
                    activeSectionId={activeDocSection?.id ?? ""}
                    onSelectSection={(id) => {
                      handleSelectDocSection(id);
                      setIsSidebarOpen(false);
                    }}
                    title="Document Sections"
                    statsText={`${Math.round(overallProgress)}% complete`}
                  />
                </SheetContent>
              </Sheet>
            )}

            <div className={cn("flex min-h-0 flex-1 flex-col overflow-hidden", isSplitPreviewOpen && isPreviewDocked && "lg:w-1/2")}>
              <DraftSyllabusLayoutContent
                documentSection={activeDocSection}
                allSections={sections}
                form={form}
                pendingAiByKey={ai.pendingAiByKey}
                currentContents={currentContents}
                poCount={poCount}
                onAcceptPendingKey={ai.acceptPendingKey}
                onRejectPendingKey={ai.rejectPendingKey}
                assistantTrigger={mobileAssistantTrigger}
                canGoPrevious={canGoPrevious}
                canGoNext={canGoNext}
                onPrevious={handlePreviousDocSection}
                onNext={handleNextDocSection}
                onSave={form.handleSubmit(handleSave)}
                isSaving={form.formState.isSubmitting}
                hasChanges={form.formState.isDirty}
                readOnly={effectiveReadOnly}
                isFieldLockedByOther={isFieldLockedByOther}
                getFieldLockedByName={getFieldLockedByName}
                onSectionFocus={lockField}
                onSectionBlur={handleSectionBlur}
                initialComments={initialComments}
                onSubmit={handleSubmit}
                isSubmitting={isSubmitting}
                overallProgress={overallProgress}
                incompleteSections={incompleteSections}
                status={syllabi.status}
              />
            </div>

            {isSplitPreviewOpen && isPreviewDocked && (
              <DraftPreviewPane
                previewUrl={previewUrl}
                isPreviewing={isPreviewing}
                error={previewError}
                onRefresh={handlePreview}
                onClose={() => setIsSplitPreviewOpen(false)}
                className="lg:w-1/2"
              />
            )}

            {!isPreviewDocked && panelsMounted && (
              <Sheet open={isSplitPreviewOpen} onOpenChange={setIsSplitPreviewOpen}>
                <SheetContent
                  side="right"
                  showCloseButton={false}
                  className="w-full gap-0 p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-lg"
                >
                  <SheetTitle className="sr-only">Live Document Preview</SheetTitle>
                  <DraftPreviewPane
                    previewUrl={previewUrl}
                    isPreviewing={isPreviewing}
                    error={previewError}
                    onRefresh={handlePreview}
                    onClose={() => setIsSplitPreviewOpen(false)}
                  />
                </SheetContent>
              </Sheet>
            )}

            {isAiPanelOpen && isWideLayout && (
              <aside className="h-full w-96 shrink-0 border-l bg-card flex flex-col z-10">
                <div className="flex h-10 shrink-0 items-center justify-between border-b border-border bg-card px-3">
                  <div className="flex items-center gap-2">
                    <BotIcon className="size-3.5 text-primary" />
                    <span className="text-xs font-semibold text-foreground">SAM</span>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => setIsAiPanelOpen(false)}
                    className="size-7 cursor-pointer text-muted-foreground hover:text-foreground"
                  >
                    <span className="text-xs">✕</span>
                  </Button>
                </div>
                <div className="flex-1 min-h-0 overflow-hidden">
                  <AICopilotPanel {...copilotProps} hideHeader />
                </div>
              </aside>
            )}

            {!isWideLayout && panelsMounted && (
              <Sheet open={isAiPanelOpen} onOpenChange={setIsAiPanelOpen}>
                <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-md">
                  <SheetTitle className="sr-only">SAM</SheetTitle>
                  <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
                    <AICopilotPanel {...copilotProps} />
                  </div>
                </SheetContent>
              </Sheet>
            )}
          </div>
        </div>
      </TemplateFontProvider>
    </ActiveEditorProvider>
  );
}
