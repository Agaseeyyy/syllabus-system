"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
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
import { useDraftSyllabusAi } from "@/modules/syllabus/hooks/use-draft-syllabus-ai";
import { useDraftSyllabusDraftActions } from "@/modules/syllabus/hooks/use-draft-syllabus-draft-actions";
import { useDraftSyllabusForm } from "@/modules/syllabus/hooks/use-draft-syllabus-form";
import { useDraftSyllabusNavigation } from "@/modules/syllabus/hooks/use-draft-syllabus-navigation";
import { DraftSyllabusLayoutContent } from "./draft-syllabus-layout-content";
import {
  DraftSyllabusLayoutSidebar,
  DraftSyllabusMobileAssistantTrigger,
} from "./draft-syllabus-layout-sidebar";
import { DraftSyllabusLayoutToolbar } from "./draft-syllabus-layout-toolbar";
import { isInlineAiCopilotSection } from "@/modules/syllabus/utils/ai-copilot";
import { submitSyllabus } from "@/modules/syllabus/actions/approval.action";
import { updateSyllabus } from "@/modules/syllabus/actions/update-syllabus.action";
import type { SectionAiBindings } from "@/modules/syllabus/types/syllabus-section";
import type { SyllabusDraft } from "@/modules/syllabus/types/syllabus";

export function DraftSyllabusLayout({
  syllabi,
  readOnly = false,
}: {
  syllabi: SyllabusDraft;
  readOnly?: boolean;
}) {
  const router = useRouter();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { form, watchedContents, normalizeContentsForTemplate } =
    useDraftSyllabusForm(syllabi);
  const {
    sections,
    activeIndex,
    setActiveIndex,
    activeSection,
    activeProgress,
    progressBySection,
    overallProgress,
    navigateToSection,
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

  async function handleAutoSave() {
    if (!form.formState.isDirty) return;
    const contents = normalizeContentsForTemplate(form.getValues().contents);
    const result = await updateSyllabus(syllabi.id, contents);
    if (result.ok) {
      form.reset({ contents });
    }
  }

  useEffect(() => {
    if (!form.formState.isDirty) return;
    const timer = setTimeout(() => {
      void handleAutoSave();
    }, 3000);
    return () => clearTimeout(timer);
  }, [form.formState.isDirty, watchedContents]);

  async function handleSubmit() {
    if (form.formState.isDirty) {
      const contents = normalizeContentsForTemplate(form.getValues().contents);
      const saveResult = await updateSyllabus(syllabi.id, contents);
      if (!saveResult.ok) {
        toast.error(saveResult.error ?? "Failed to save before submitting");
        return;
      }
      form.reset({ contents });
    }
    setIsSubmitting(true);
    const result = await submitSyllabus(syllabi.id);
    setIsSubmitting(false);
    if (result.ok) {
      toast.success("Syllabus submitted for review");
      router.refresh();
    } else {
      toast.error(result.error ?? "Failed to submit syllabus");
    }
  }

  const structureSidebarNav = {
    sections,
    activeId: activeSection?.id ?? "",
    progressBySection,
    pendingSuggestionSectionIds: ai.pendingSuggestionSectionIds,
    syllabusId: syllabi.id,
    onNavigate: navigateToSection,
  };

  const copilotProps = {
    activeSection,
    selectedProgramOutcomes: syllabi.selectedProgramOutcomes,
    fullDraftInstruction: ai.fullDraftInstruction,
    onFullDraftInstructionChange: ai.setFullDraftInstruction,
    isGeneratingFull: ai.isGeneratingFull,
    isInlineSectionGenerating: ai.generatingSectionId !== null,
    pendingSectionCount: ai.pendingSectionCount,
    onGenerateFullDraft: ai.runFullDraftGenerate,
    onAcceptAllPending: ai.acceptAllPending,
    fullDraftReviewBannerCount: ai.fullDraftBannerCount,
    onDismissFullDraftBanner: ai.dismissFullDraftBanner,
    onReviewSuggestions: ai.reviewPendingSuggestions,
  };

  const poCount = syllabi.selectedProgramOutcomes.length;
  const sectionAi: SectionAiBindings | undefined =
    activeSection && isInlineAiCopilotSection(activeSection)
      ? {
          pendingForSection: ai.pendingAiByKey[activeSection.id],
          isGeneratingThisSection: ai.generatingSectionId === activeSection.id,
          sectionAiDisabled:
            (activeSection.kind === "variable" && activeSection.readOnly) ||
            poCount === 0 ||
            ai.isGeneratingFull,
          sectionAiDisabledHint: ai.isGeneratingFull
            ? "Wait for the full syllabus draft to finish before regenerating this section."
            : activeSection.kind === "variable" && activeSection.readOnly
              ? "This field is fixed by the template."
              : poCount === 0
                ? "This syllabus needs at least one program outcome before AI can run."
                : undefined,
          onAcceptSectionPending: () => ai.acceptPendingKey(activeSection.id),
          onRejectSectionPending: () => ai.rejectPendingKey(activeSection.id),
          onRegenerateSection: (instruction: string) => {
            void ai.regenerateSection(activeSection.id, instruction);
          },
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

      <div className="flex min-h-0 flex-1 overflow-hidden bg-muted/40">
        <SyllabusStructureSidebar {...structureSidebarNav} />

        <DraftSyllabusLayoutContent
          activeSection={activeSection}
          form={form}
          sectionAi={sectionAi}
          assistantTrigger={mobileAssistantTrigger}
          canGoPrevious={activeIndex > 0 && sections.length > 0}
          canGoNext={sections.length > 0 && activeIndex < sections.length - 1}
          onPrevious={goToPreviousSection}
          onNext={goToNextSection}
          onSave={form.handleSubmit(handleSave)}
          isSaving={form.formState.isSubmitting}
        />

        {copilotSidebar}
      </div>
    </div>
  );
}
