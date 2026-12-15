"use client";

import { useCallback, useState, useEffect, useMemo, useRef } from "react";

import { buildSidebarSections } from "./draft-sidebar-sections";
import { useAutoSave } from "@/modules/syllabus/hooks/use-auto-save";
import { useSyllabusLock } from "@/modules/syllabus/hooks/use-syllabus-lock";
import { useDraftSyllabusAi } from "@/modules/syllabus/hooks/use-draft-syllabus-ai";
import { useSemanticSdgMapping } from "@/modules/syllabus/hooks/use-semantic-sdg-mapping";
import { useDraftSyllabusRemoteSync } from "@/modules/syllabus/hooks/use-draft-syllabus-remote-sync";
import { useDraftSyllabusDraftActions } from "@/modules/syllabus/hooks/use-draft-syllabus-draft-actions";
import { useDraftSyllabusForm } from "@/modules/syllabus/hooks/use-draft-syllabus-form";
import { useDraftDocSectionNavigation } from "@/modules/syllabus/hooks/use-draft-doc-section-navigation";
import { useDraftSyllabusNavigation } from "@/modules/syllabus/hooks/use-draft-syllabus-navigation";
import { useDraftPanelLayout } from "@/modules/syllabus/hooks/use-draft-panel-layout";
import { useSubmitSyllabus } from "@/modules/syllabus/hooks/use-submit-syllabus";
import type { SubmitConfirm } from "@/modules/syllabus/hooks/use-submit-syllabus";
import { useSyllabusDetailBase } from "@/shared/hooks/use-syllabus-detail-href";
import { DraftSyllabusLayoutContent } from "./draft-syllabus-layout-content";
import { TemplateFontProvider } from "@/modules/templates";
import { DraftSyllabusMobileAssistantTrigger } from "./draft-syllabus-layout-sidebar";
import {
  buildDraftCopilotProps,
  DraftSyllabusAssistantPanels,
} from "./draft-syllabus-layout-assistant";
import { DraftSyllabusSectionsPanels } from "./draft-syllabus-sections-panels";
import { DraftSyllabusConfirmDialogs } from "./draft-syllabus-layout-dialogs";
import { WorkspaceHeader, type WorkspaceSectionItem } from "@/shared/components/workspace";
import { DraftSyllabusPreviewPanels } from "./draft-syllabus-layout-preview";
import { DownloadMenu } from "@/shared/components/download/download-menu";
import { ActiveEditorProvider } from "@/shared/components/forms/active-editor-context";
import { cn, getOrdinalSuffix } from "@/shared/utils/utils";
import { toast } from "sonner";
import { annotateDraft } from "@/modules/syllabus/actions/annotate-draft.action";
import { mergeAddedAnnotations } from "@/modules/syllabus/utils/merge-annotations";
import { annotationAppliedSummary } from "@/modules/syllabus/utils/annotation-applied-summary";
import { useAnnotationDimensions } from "@/shared/components/forms/annotation-dimensions-context";
import type { SelectedBookOverrideTarget } from "@/modules/syllabus/types/ai";
import type { LoopRowFocusRequest } from "@/modules/syllabus/types/editor";
import type { SyllabusContents, SyllabusDraft } from "@/modules/syllabus/types/syllabus";
import type { ActivityLog } from "@/shared/types/approval";
import { DraftStandardsSelections } from "./draft-standards-selections";
import { CourseSdgSuggestions } from "./course-sdg-suggestions";
import { refreshSyllabusStandards } from "../../actions/update-syllabus.action";
import { useRouter } from "next/navigation";

export function DraftSyllabusLayout({
  syllabi,
  readOnly = false,
  initialComments = [],
  initialSectionId,
  breadcrumbHref,
  breadcrumbLabel,
  aiEnabled = true,
  submitClosed = false,
  termWeeks,
}: {
  syllabi: SyllabusDraft;
  readOnly?: boolean;
  initialComments?: ActivityLog[];
  initialSectionId?: string;
  breadcrumbHref?: string;
  breadcrumbLabel?: string;
  aiEnabled?: boolean;
  submitClosed?: boolean;
  termWeeks?: number;
}) {
  const syllabiListHref = useSyllabusDetailBase();
  const router = useRouter();
  const annotationDimensions = useAnnotationDimensions();
  useEffect(() => {
    if (readOnly || !syllabi.standardsContext) return;
    const refresh = () => { void refreshSyllabusStandards().then(() => router.refresh()); };
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [readOnly, syllabi.standardsContext, router]);
  const { form, watchedContents, normalizeContentsForTemplate } = useDraftSyllabusForm(syllabi);
  const [selectionsOpen, setSelectionsOpen] = useState(false);
  const [suggestedSdgIds, setSuggestedSdgIds] = useState<string[]>();

  const {
    isSidebarOpen,
    setIsSidebarOpen,
    isSplitPreviewOpen,
    setIsSplitPreviewOpen,
    isAiPanelOpen,
    setIsAiPanelOpen,
    isWideLayout,
    isSidebarDocked,
    isPreviewDocked,
    panelsMounted,
  } = useDraftPanelLayout();

  const openRevisionLogs = (initialComments || []).filter(
    (log) => log.action === "REQUESTED_CHANGES" || log.action === "REVISED",
  );

  const {
    sections,
    setActiveIndex,
    activeSection,
    progressBySection,
    overallProgress,
    incompleteSections,
    navigateToSection,
  } = useDraftSyllabusNavigation(syllabi, watchedContents);
  const [currentUpdatedAt, setCurrentUpdatedAt] = useState<string>(
    syllabi.updatedAt ?? "",
  );
  const [loopFocusRequest, setLoopFocusRequest] = useState<LoopRowFocusRequest | null>(null);
  const loopFocusNonceRef = useRef(0);
  // One-shot navigation: consume the request after the editor scrolled to it so
  // leaving and re-entering the Learning Plan does not jump back to that week.
  const handleLoopFocusRequestHandled = useCallback((nonce: number) => {
    setLoopFocusRequest((current) => (current?.nonce === nonce ? null : current));
  }, []);
  // No trusted concurrency baseline (e.g. the transient fallback draft after a
  // backend outage): block content writes until canonical data can be fetched.
  const canPersist = Boolean(currentUpdatedAt);
  const savePausedRef = useRef(false);

  const { onRemoteUpdate, onRemoteFieldUpdate } = useDraftSyllabusRemoteSync({
    form,
    onVersionChange: setCurrentUpdatedAt,
  });

  const { isFieldLockedByOther, getFieldLockedByName, lockField, unlockField } = useSyllabusLock({
    syllabusId: syllabi.id,
    readOnly,
    onRemoteUpdate,
    onRemoteFieldUpdate,
  });

  const isCurrentSectionLocked = activeSection?.id ? isFieldLockedByOther(activeSection.id) : false;

  const { flushSave, drainInflightSaves } = useAutoSave(
    form,
    syllabi.id,
    normalizeContentsForTemplate,
    readOnly || isCurrentSectionLocked || !canPersist,
    activeSection?.id,
    {
      expectedUpdatedAt: currentUpdatedAt,
      standardsRevision: syllabi.standardsRevision ?? undefined,
      // Applied synchronously by the AI accept flow — no effect-render lag window.
      pausedRef: savePausedRef,
      onSaveSuccess: ({ updatedAt }) => {
        if (updatedAt) setCurrentUpdatedAt(updatedAt);
      },
    },
  );

  const {
    docSections,
    activeDocSection,
    handleSelectDocSection,
    canGoPrevious,
    canGoNext,
    handlePreviousDocSection,
    handleNextDocSection,
  } = useDraftDocSectionNavigation({
    structure: syllabi.template.structure,
    lockedFields: syllabi.template.lockedFields,
    initialSectionId,
  });

  /**
   * Navigation-only shortcut from the SAM unsupported-books card: reveal the
   * exact week row in the editable learning plan. It never answers the
   * clarification and never writes to the draft.
   */
  const handleViewSelectedBookTarget = (target: SelectedBookOverrideTarget) => {
    const learningPlanLoop = (syllabi.template.structure.loops ?? []).find(
      (loop) => loop.semantic?.confirmed && loop.semantic.role === "learning_plan",
    );
    const learningPlanSection =
      sections.find((section) => section.kind === "loop" && section.id === "learning_plan") ??
      (learningPlanLoop
        ? sections.find((section) => section.kind === "loop" && section.id === learningPlanLoop.name)
        : undefined);
    const learningPlanId = learningPlanSection?.id ?? learningPlanLoop?.name;
    const learningPlanDocSection =
      docSections.find((section) => section.loops.some((loop) => loop.name === learningPlanId)) ??
      docSections.find((section) =>
        section.loops.some((loop) => loop.semantic?.confirmed && loop.semantic.role === "learning_plan"),
      );

    if (learningPlanSection) navigateToSection(learningPlanSection.id);
    if (learningPlanDocSection) handleSelectDocSection(learningPlanDocSection.id);
    if (!isWideLayout && (learningPlanSection || learningPlanDocSection)) setIsAiPanelOpen(false);

    if (!learningPlanSection) return;
    loopFocusNonceRef.current += 1;
    setLoopFocusRequest({
      sectionId: learningPlanSection.id,
      week: target.week,
      rowIndex: target.rowIndex,
      nonce: loopFocusNonceRef.current,
    });
  };

  const ai = useDraftSyllabusAi({
    syllabi,
    form,
    sections,
    normalizeContentsForTemplate,
    setActiveIndex,
    onReviewSection: (sectionId) => {
      const documentSection = docSections.find((section) =>
        section.variables.some((variable) => variable.name === sectionId) ||
        section.loops.some((loop) => loop.name === sectionId),
      );
      if (documentSection) handleSelectDocSection(documentSection.id);
    },
    drainInflightSaves,
    flushSave,
    pauseSaveRef: savePausedRef,
    currentUpdatedAt,
    onUpdatedAtChange: setCurrentUpdatedAt,
  });
  useSemanticSdgMapping(syllabi.id, syllabi.template?.structure, form,
    readOnly || !canPersist || isCurrentSectionLocked || ai.isGenerating || ai.isApplyingSuggestion || Object.keys(ai.pendingAiByKey).length > 0);

  // A revise-from-repository draft carries a pending AI revision. Seed the
  // copilot instruction, open the AI panel, strip the flag server-side (so a
  // refresh never re-runs the job), and start the generation once. Read from
  // the raw row contents — normalizeDraftContents strips underscore keys from
  // the form values before this component sees them.
  const revisionMeta = (syllabi.contents as Record<string, unknown>)?._revisionMeta as
    | { instruction?: string; sourceRepositoryId?: string; requestedAt?: string }
    | undefined;
  const revisionStartedRef = useRef(false);
  useEffect(() => {
    if (readOnly || !revisionMeta?.instruction || revisionStartedRef.current) return;
    revisionStartedRef.current = true;
    ai.setFullDraftInstruction(revisionMeta.instruction);
    setIsAiPanelOpen(true);
    // runGenerate removes revision metadata after draining previous saves,
    // then flushes it and uses the returned version before generation.
    void ai.runGenerate(revisionMeta.instruction, {
      isRevision: true,
      revisionSourceId: revisionMeta.sourceRepositoryId,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revisionMeta?.instruction, readOnly]);

  useEffect(() => {
    if (activeSection?.id && !readOnly) {
      lockField(activeSection.id);
    }
  }, [activeSection?.id, readOnly, lockField]);

  const effectiveReadOnly = readOnly || isCurrentSectionLocked || ai.isApplyingSuggestion;

  const {
    previewUrl,
    previewError,
    isPreviewing,
    downloadingFormat,
    includeAnnotations,
    setIncludeAnnotations,
    handleSave,
    handlePreview,
    handleDownload,
  } = useDraftSyllabusDraftActions({
    syllabi,
    form,
    watchedContents,
    normalizeContentsForTemplate,
    readOnly: effectiveReadOnly,
    currentUpdatedAt,
    onUpdatedAtChange: setCurrentUpdatedAt,
    flushSave,
    drainInflightSaves,
  });

  // F — explicit, opt-in annotation of the existing draft. Never automatic:
  // only this button runs the pass, and a failure leaves the form untouched.
  const [isAnnotating, setIsAnnotating] = useState(false);
  const [annotateDisabled, setAnnotateDisabled] = useState(false);
  const handleAnnotateDraft = useCallback(async () => {
    setIsAnnotating(true);
    try {
      const contents = normalizeContentsForTemplate(form.getValues("contents"));
      const result = await annotateDraft(syllabi.id, contents);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      if (result.disabled) {
        // ANNOTATION_AI_ENABLED is off: say so once, mark the button, and never
        // report "SDG 0 / GAD 0 / AI 0" as a successful annotation.
        setAnnotateDisabled(true);
        toast.info("Automatic annotation is off.");
        return;
      }
      // Drain any autosave that was in flight when the pass returned. Its
      // response carries the pre-annotation contents and would reset the form
      // back over them (the mark would then be lost on the next save).
      await drainInflightSaves();
      // Merge only the added spans onto the LIVE form values: a full reset would
      // throw away anything typed while the model was running.
      const live = form.getValues("contents") as Record<string, unknown>;
      const wasDirty = form.formState.isDirty;
      const merged = mergeAddedAnnotations(live, contents as Record<string, unknown>, result.contents as Record<string, unknown>);
      form.reset({ ...form.getValues(), contents: merged as unknown as SyllabusContents });
      // A draft that had unsaved edits stays dirty, so the next save persists them.
      if (wasDirty) form.setValue("contents", merged as unknown as SyllabusContents, { shouldDirty: true });
      const summary = annotationAppliedSummary(result.applied, annotationDimensions);
      if (!result.persisted) {
        // The guarded write lost the row to a concurrent autosave: nothing was
        // stored, so never adopt a version and never claim success.
        toast.error(`Annotations were not saved: ${summary}. Save the draft and run it again.`);
        return;
      }
      // The pass persists server-side under a version guard, so locked cells
      // (never form fields) keep their marks.
      if (result.updatedAt) setCurrentUpdatedAt(result.updatedAt);
      if (result.issues.length) {
        toast.warning(`Annotated the draft: ${summary}. ${result.issues.length} item(s) skipped.`);
      } else {
        toast.success(`Annotated the draft: ${summary}.`);
      }
    } finally {
      setIsAnnotating(false);
    }
  }, [annotationDimensions, drainInflightSaves, form, normalizeContentsForTemplate, syllabi.id]);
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
    ...buildDraftCopilotProps({
      ai,
      sections,
      activeSection,
      syllabi,
      contents: watchedContents,
      termWeeks,
      onViewSelectedBookTarget: handleViewSelectedBookTarget,
      onAnnotateDraft: handleAnnotateDraft,
      isAnnotating,
      annotateDisabled,
    }),
    courseSdgSuggestions: (
      <CourseSdgSuggestions syllabi={syllabi} form={form} disabled={effectiveReadOnly}
        onReview={(ids) => { setSuggestedSdgIds(ids); setSelectionsOpen(true); }} />
    ),
  };

  const poCount = syllabi.selectedProgramOutcomes.length;
  const currentContents = form.getValues("contents");

  const mobileAssistantTrigger = <DraftSyllabusMobileAssistantTrigger {...copilotProps} />;

  const sidebarSections = useMemo<WorkspaceSectionItem[]>(
    () =>
      buildSidebarSections({
        docSections,
        isFieldLockedByOther,
        getFieldLockedByName,
        openRevisionLogs,
        pendingAiByKey: ai.pendingAiByKey,
        progressBySection,
      }),
    [
      docSections,
      isFieldLockedByOther,
      getFieldLockedByName,
      openRevisionLogs,
      ai.pendingAiByKey,
      progressBySection,
    ],
  );

  return (
    <ActiveEditorProvider>
      <TemplateFontProvider templateId={syllabi.template.id}>
        <div className="flex h-svh flex-col overflow-hidden bg-background">
          <DraftSyllabusConfirmDialogs
            replaceConfirm={ai.replaceConfirm}
            setReplaceConfirm={ai.setReplaceConfirm}
            submitConfirm={submitConfirm}
            setSubmitConfirm={setSubmitConfirm}
          />

          <WorkspaceHeader
            isSidebarOpen={isSidebarOpen}
            onToggleSidebar={() => setIsSidebarOpen((v) => !v)}
            entityType="SYLLABUS"
            extraActions={syllabi.standardsContext?.templateId ? (
              <DraftStandardsSelections syllabi={syllabi} form={form} disabled={effectiveReadOnly}
                open={selectionsOpen} suggestedSdgIds={suggestedSdgIds}
                currentUpdatedAt={currentUpdatedAt} onUpdatedAtChange={setCurrentUpdatedAt}
                drainInflightSaves={drainInflightSaves}
                onOpenChange={(open) => { setSelectionsOpen(open); if (!open) setSuggestedSdgIds(undefined); }} />
            ) : undefined}
            entityCode={syllabi.course?.courseCode}
            breadcrumbHref={breadcrumbHref ?? syllabiListHref}
            breadcrumbLabel={breadcrumbLabel ?? "Syllabi List"}
            title={syllabi.course?.title || "Draft Syllabus"}
            metadata={
              <span className="hidden lg:inline-flex text-xs text-muted-foreground font-medium">
                {syllabi.academicYear} · {syllabi.semester} · {syllabi.yearLevel}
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
            onToggleAi={
              aiEnabled
                ? () => {
                    setIsAiPanelOpen((v) => !v);
                    setIsSplitPreviewOpen(false);
                  }
                : undefined
            }
            isAiGenerating={ai.isGenerating}
            pendingAiCount={ai.pendingSectionCount}
            downloadMenu={
              <DownloadMenu
                onDownload={handleDownload}
                downloadingFormat={downloadingFormat}
                annotations={{ checked: includeAnnotations, onCheckedChange: setIncludeAnnotations }}
                variant="icon"
              />
            }
            saveState={{
              isSaving: form.formState.isSubmitting,
              hasChanges: form.formState.isDirty,
              onSave: form.handleSubmit(handleSave),
            }}
            submitAction={
              // STAFF finalize APPROVED records in place; they have no review
              // to resubmit into, so the header hides the submit action. The
              // closed deadline window hides it the same way.
              syllabi.status === "APPROVED" || submitClosed
                ? undefined
                : {
                    isSubmitting,
                    onSubmit: handleSubmit,
                    label: "Submit for Review",
                    disabled: readOnly,
                  }
            }
            readOnly={readOnly}
          />

          <div className="flex min-h-0 flex-1 overflow-hidden bg-background">
            <DraftSyllabusSectionsPanels
              sections={sidebarSections}
              activeSectionId={activeDocSection?.id ?? ""}
              onSelectSection={handleSelectDocSection}
              statsText={`${Math.round(overallProgress)}% complete`}
              courseTitle={syllabi.course?.title}
              isSidebarOpen={isSidebarOpen}
              setIsSidebarOpen={setIsSidebarOpen}
              isSidebarDocked={isSidebarDocked}
              panelsMounted={panelsMounted}
            />

            <div
              className={cn(
                "flex min-h-0 flex-1 flex-col overflow-hidden",
                isSplitPreviewOpen && isPreviewDocked && "lg:w-1/2",
              )}
            >
              <DraftSyllabusLayoutContent
                documentSection={activeDocSection}
                allSections={sections}
                form={form}
                pendingAiByKey={ai.pendingAiByKey}
                currentContents={currentContents}
                poCount={poCount}
                onAcceptPendingKey={ai.acceptPendingKey}
                onRejectPendingKey={ai.rejectPendingKey}
                isApplyingSuggestion={ai.isApplyingSuggestion}
                isGenerating={ai.isGenerating}
                proposal={ai.currentProposal}
                loopFocusRequest={loopFocusRequest}
                onLoopFocusRequestHandled={handleLoopFocusRequestHandled}
                assistantTrigger={aiEnabled ? mobileAssistantTrigger : undefined}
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
                onSubmit={submitClosed ? undefined : handleSubmit}
                isSubmitting={isSubmitting}
                incompleteSections={incompleteSections}
                status={syllabi.status}
                choiceCatalogs={syllabi.standardsContext?.choiceCatalogs ?? []}
              />
            </div>

            <DraftSyllabusPreviewPanels
              isSplitPreviewOpen={isSplitPreviewOpen}
              setIsSplitPreviewOpen={setIsSplitPreviewOpen}
              isPreviewDocked={isPreviewDocked}
              panelsMounted={panelsMounted}
              previewUrl={previewUrl}
              previewError={previewError}
              isPreviewing={isPreviewing}
              onRefresh={handlePreview}
            />

            {aiEnabled ? (
              <DraftSyllabusAssistantPanels
                copilotProps={copilotProps}
                isAiPanelOpen={isAiPanelOpen}
                setIsAiPanelOpen={setIsAiPanelOpen}
                isWideLayout={isWideLayout}
                panelsMounted={panelsMounted}
              />
            ) : null}
          </div>
        </div>
      </TemplateFontProvider>
    </ActiveEditorProvider>
  );
}
