"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { Sparkles } from "lucide-react";
import { toast } from "sonner";

import { generateSyllabusAiSuggestion, updateSyllabus } from "@/actions/syllabus.action";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";
import { Progress } from "@/components/ui/progress";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Sheet,
  SheetContent,
  SheetTrigger,
} from "@/components/ui/sheet";
import {
  getEditableSections,
  getSectionProgress,
  normalizeDraftContents,
} from "@/utils/syllabus.utils";
import { DraftHeader } from "../draft-header";
import {
  SyllabusStructureSidebar,
  SyllabusStructureSidebarContent,
} from "../syllabus-structure-sidebar";
import { AICopilotPanel } from "../ai-copilot-panel";
import { PdfPreviewDialog } from "../pdf-preview-dialog";
import { SyllabusSectionEditor } from "../syllabus-section-editor";
import type { SectionAiBindings } from "../syllabus-section-editor/types";
import {
  filterSuggestionToInlineAiCopilotSections,
  hasExistingAiTargets,
  mergeAiSuggestion,
  pickEditableSuggestionKeys,
} from "./ai-suggestion-mapper";
import { DraftNavigationFooter } from "./draft-navigation-footer";
import { isInlineAiCopilotSection, getDraftLandingSectionIndex } from "../ai-copilot-panel/helpers";
import type {
  SyllabusContents,
  SyllabusDraft,
  SyllabusDraftFormValues,
} from "../../types";
import { downloadSyllabus } from "./download-syllabus";
import type { DownloadFormat } from "../draft-header/download-menu";

type ReplaceContentConfirm = {
  title: string;
  description: string;
  onConfirm: () => void;
};

export function DraftSyllabusLayout({ syllabi }: { syllabi: SyllabusDraft }) {
  const structure = syllabi.template.structure;
  const sections = useMemo(() => getEditableSections(structure), [structure]);
  const editableSectionIds = useMemo(
    () => new Set(sections.map((section) => section.id)),
    [sections],
  );
  const landingIndex = useMemo(
    () => getDraftLandingSectionIndex(sections),
    [sections],
  );
  const [activeIndex, setActiveIndex] = useState(landingIndex);
  const [pendingByKey, setPendingByKey] = useState<Partial<SyllabusContents>>({});
  const [fullDraftBannerCount, setFullDraftBannerCount] = useState<number | null>(
    null,
  );
  const [generatingSectionId, setGeneratingSectionId] = useState<string | null>(
    null,
  );
  const [isGeneratingFull, setIsGeneratingFull] = useState(false);
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [downloadingFormat, setDownloadingFormat] =
    useState<DownloadFormat | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [fullDraftInstruction, setFullDraftInstruction] = useState("");
  const [replaceConfirm, setReplaceConfirm] = useState<ReplaceContentConfirm | null>(
    null,
  );

  const defaultValues = useMemo<SyllabusDraftFormValues>(
    () => ({
      contents: normalizeDraftContents({
        contents: syllabi.contents,
        structure,
        course: syllabi.course,
        academicYear: syllabi.academicYear,
        semester: syllabi.semester,
        yearLevel: syllabi.yearLevel,
      }),
    }),
    [structure, syllabi.contents],
  );

  const form = useForm<SyllabusDraftFormValues>({
    defaultValues,
    mode: "onChange",
  });

  const watchedContents =
    (useWatch({
      control: form.control,
      name: "contents",
    }) as SyllabusContents | undefined) ?? defaultValues.contents;

  const progressBySection = useMemo(
    () =>
      Object.fromEntries(
        sections.map((section) => [
          section.id,
          getSectionProgress(section, watchedContents),
        ]),
      ),
    [sections, watchedContents],
  );

  const normalizeContentsForTemplate = useCallback(
    (contents: SyllabusContents) =>
      normalizeDraftContents({
        contents,
        structure,
        course: syllabi.course,
        academicYear: syllabi.academicYear,
        semester: syllabi.semester,
        yearLevel: syllabi.yearLevel,
      }),
    [
      structure,
      syllabi.course,
      syllabi.academicYear,
      syllabi.semester,
      syllabi.yearLevel,
    ],
  );

  const overallProgress = useMemo(() => {
    const totals = Object.values(progressBySection).reduce(
      (acc, progress) => ({
        completed: acc.completed + progress.completed,
        total: acc.total + progress.total,
      }),
      { completed: 0, total: 0 },
    );

    return totals.total === 0
      ? 0
      : Math.round((totals.completed / totals.total) * 100);
  }, [progressBySection]);

  const activeSection = sections[activeIndex] ?? sections[0];
  const activeProgress = activeSection
    ? progressBySection[activeSection.id]
    : undefined;

  useEffect(() => {
    setActiveIndex(landingIndex);
  }, [landingIndex]);

  useEffect(() => {
    setActiveIndex((current) =>
      sections.length === 0 ? 0 : Math.min(current, sections.length - 1),
    );
  }, [sections.length]);

  useEffect(() => {
    setPendingByKey((prev) => {
      const cleaned = filterSuggestionToInlineAiCopilotSections(prev, sections);
      const prevKeys = Object.keys(prev).sort().join("|");
      const nextKeys = Object.keys(cleaned).sort().join("|");
      if (prevKeys !== nextKeys) return cleaned;
      return prev;
    });
  }, [sections, pendingByKey]);

  const pendingAiByKey = useMemo(
    () => filterSuggestionToInlineAiCopilotSections(pendingByKey, sections),
    [pendingByKey, sections],
  );

  useEffect(() => {
    if (Object.keys(pendingAiByKey).length === 0) {
      setFullDraftBannerCount(null);
    }
  }, [pendingAiByKey]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const pendingSuggestionSectionIds = useMemo(
    () => new Set(Object.keys(pendingAiByKey)),
    [pendingAiByKey],
  );

  const dismissFullDraftBanner = useCallback(() => {
    setFullDraftBannerCount(null);
  }, []);

  const reviewPendingSuggestions = useCallback(() => {
    for (let i = 0; i < sections.length; i++) {
      const id = sections[i].id;
      if (pendingAiByKey[id] !== undefined) {
        setActiveIndex(i);
        return;
      }
    }
  }, [pendingAiByKey, sections]);

  function navigateToSection(sectionId: string) {
    const nextIndex = sections.findIndex((section) => section.id === sectionId);
    if (nextIndex === -1) return;
    setActiveIndex(nextIndex);
  }

  function goToPreviousSection() {
    setActiveIndex((current) => Math.max(0, current - 1));
  }

  function goToNextSection() {
    setActiveIndex((current) => Math.min(sections.length - 1, current + 1));
  }

  async function handleSave(data: SyllabusDraftFormValues) {
    const contents = normalizeContentsForTemplate(data.contents);
    const result = await updateSyllabus(syllabi.id, contents);

    if (!result.ok) {
      toast.error(result.error ?? "Unable to save syllabus");
      return;
    }

    form.reset({ contents });
    toast.success("Syllabus saved successfully");
  }

  async function handlePreview() {
    setPreviewOpen(true);
    setIsPreviewing(true);
    setPreviewError(null);

    try {
      const response = await fetch(`/api/v1/syllabus/${syllabi.id}/preview-pdf`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          contents: normalizeContentsForTemplate(watchedContents),
        }),
      });

      if (!response.ok) {
        throw new Error("Unable to generate PDF preview");
      }

      setPreviewUrl(URL.createObjectURL(await response.blob()));
    } catch (error) {
      setPreviewUrl(null);
      setPreviewError(
        error instanceof Error ? error.message : "Unable to generate PDF preview",
      );
    } finally {
      setIsPreviewing(false);
    }
  }

  async function handleDownload(format: DownloadFormat) {
    setDownloadingFormat(format);

    try {
      await downloadSyllabus({
        syllabusId: syllabi.id,
        templateId: syllabi.template.id,
        contents: normalizeContentsForTemplate(watchedContents),
        format,
      });
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Unable to download syllabus",
      );
    } finally {
      setDownloadingFormat(null);
    }
  }

  const pendingSectionCount = Object.keys(pendingAiByKey).length;

  const regenerateSection = useCallback(
    async (sectionId: string, instruction: string) => {
      const section = sections.find((s) => s.id === sectionId);
      if (!section || !isInlineAiCopilotSection(section)) {
        toast.error("AI section generation isn't available for this part of the syllabus.");
        return;
      }

      if (syllabi.selectedProgramOutcomes.length === 0) {
        toast.error("Select at least one program outcome first");
        return;
      }

      setGeneratingSectionId(sectionId);
      const result = await generateSyllabusAiSuggestion({
        syllabusId: syllabi.id,
        mode: "section",
        targetSection: sectionId,
        currentContents: normalizeContentsForTemplate(form.getValues("contents")),
        instruction: instruction.trim() || undefined,
      });
      setGeneratingSectionId(null);

      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      const picked = pickEditableSuggestionKeys(
        result.data.suggestion,
        editableSectionIds,
      );
      const scoped = filterSuggestionToInlineAiCopilotSections(picked, sections);
      if (Object.keys(scoped).length === 0) {
        toast.message("No editable suggestion returned for this section.");
        return;
      }

      setPendingByKey((prev) => ({ ...prev, ...scoped }));
      toast.success("Suggestion ready — review below.");
    },
    [
      editableSectionIds,
      form,
      sections,
      syllabi.id,
      syllabi.selectedProgramOutcomes.length,
    ],
  );

  const runFullDraftGenerate = useCallback(async (): Promise<boolean> => {
    if (syllabi.selectedProgramOutcomes.length === 0) {
      toast.error("Select at least one program outcome first");
      return false;
    }

    setIsGeneratingFull(true);
    const result = await generateSyllabusAiSuggestion({
      syllabusId: syllabi.id,
      mode: "full",
      currentContents: normalizeContentsForTemplate(form.getValues("contents")),
      instruction: fullDraftInstruction.trim() || undefined,
    });
    setIsGeneratingFull(false);

    if (!result.ok) {
      toast.error(result.error);
      return false;
    }

    const picked = pickEditableSuggestionKeys(
      result.data.suggestion,
      editableSectionIds,
    );
    const aiScoped = filterSuggestionToInlineAiCopilotSections(picked, sections);
    const count = Object.keys(aiScoped).length;
    if (count === 0) {
      toast.message(
        "No AI-assisted sections in the response (metadata fields were skipped).",
      );
      return false;
    }

    setPendingByKey((prev) => ({ ...prev, ...aiScoped }));
    setFullDraftBannerCount(count);
    return true;
  }, [
    editableSectionIds,
    form,
    fullDraftInstruction,
    syllabi.id,
    syllabi.selectedProgramOutcomes.length,
    sections,
  ]);

  const acceptPendingKey = useCallback(
    (sectionId: string) => {
      const sec = sections.find((s) => s.id === sectionId);
      if (!sec || !isInlineAiCopilotSection(sec)) return;

      const slice = pendingByKey[sectionId];
      if (slice === undefined) return;

      const payload = { [sectionId]: slice };

      const apply = () => {
        const current = form.getValues("contents");
        const next = mergeAiSuggestion(current, payload, structure);
        form.setValue("contents", next, {
          shouldDirty: true,
          shouldTouch: true,
          shouldValidate: true,
        });
        setPendingByKey((prev) => {
          const nextPending = { ...prev };
          delete nextPending[sectionId];
          return nextPending;
        });
        toast.success("Applied — save the draft to persist.");
      };

      const current = form.getValues("contents");
      if (hasExistingAiTargets(current, payload)) {
        setReplaceConfirm({
          title: "Replace existing content?",
          description: `This will replace content in “${sectionId}” with the AI suggestion.`,
          onConfirm: apply,
        });
        return;
      }

      apply();
    },
    [form, pendingByKey, sections, structure],
  );

  const rejectPendingKey = useCallback((sectionId: string) => {
    setPendingByKey((prev) => {
      const nextPending = { ...prev };
      delete nextPending[sectionId];
      return nextPending;
    });
  }, []);

  const acceptAllPending = useCallback(() => {
    if (pendingSectionCount === 0) return;

    const apply = () => {
      const current = form.getValues("contents");
      const next = mergeAiSuggestion(current, pendingAiByKey, structure);
      form.setValue("contents", next, {
        shouldDirty: true,
        shouldTouch: true,
        shouldValidate: true,
      });
      setPendingByKey((prev) => {
        const nextPending = { ...prev };
        for (const k of Object.keys(pendingAiByKey)) {
          delete nextPending[k];
        }
        return nextPending;
      });
      toast.success("Applied all suggestions — save the draft to persist.");
    };

    const current = form.getValues("contents");
    if (hasExistingAiTargets(current, pendingAiByKey)) {
      setReplaceConfirm({
        title: "Replace existing content?",
        description:
          "Some sections already have content. Replace those fields with all pending AI suggestions?",
        onConfirm: apply,
      });
      return;
    }

    apply();
  }, [form, pendingAiByKey, pendingSectionCount, structure]);

  const copilotProps = {
    activeSection,
    selectedProgramOutcomes: syllabi.selectedProgramOutcomes,
    fullDraftInstruction,
    onFullDraftInstructionChange: setFullDraftInstruction,
    isGeneratingFull,
    isInlineSectionGenerating: generatingSectionId !== null,
    pendingSectionCount,
    onGenerateFullDraft: runFullDraftGenerate,
    onAcceptAllPending: acceptAllPending,
    fullDraftReviewBannerCount: fullDraftBannerCount,
    onDismissFullDraftBanner: dismissFullDraftBanner,
    onReviewSuggestions: reviewPendingSuggestions,
  };

  const poCount = syllabi.selectedProgramOutcomes.length;

  const activeSectionAi: SectionAiBindings | undefined =
    activeSection && isInlineAiCopilotSection(activeSection)
      ? {
          pendingForSection: pendingAiByKey[activeSection.id],
          isGeneratingThisSection: generatingSectionId === activeSection.id,
          sectionAiDisabled:
            (activeSection.kind === "variable" && activeSection.readOnly) ||
            poCount === 0 ||
            isGeneratingFull,
          sectionAiDisabledHint:
            isGeneratingFull
              ? "Wait for the full syllabus draft to finish before regenerating this section."
              : activeSection.kind === "variable" && activeSection.readOnly
                ? "This field is fixed by the template."
                : poCount === 0
                  ? "This syllabus needs at least one program outcome before AI can run."
                  : undefined,
          onAcceptSectionPending: () => acceptPendingKey(activeSection.id),
          onRejectSectionPending: () => rejectPendingKey(activeSection.id),
          onRegenerateSection: (instruction: string) => {
            void regenerateSection(activeSection.id, instruction);
          },
        }
      : undefined;

  const structureSidebarNav = {
    sections,
    activeId: activeSection?.id ?? "",
    progressBySection,
    pendingSuggestionSectionIds,
    onNavigate: navigateToSection,
  };

  return (
    <div className="flex h-svh flex-col overflow-hidden bg-background">
      <AlertDialog
        open={replaceConfirm !== null}
        onOpenChange={(open) => {
          if (!open) setReplaceConfirm(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{replaceConfirm?.title ?? ""}</AlertDialogTitle>
            <AlertDialogDescription>
              {replaceConfirm?.description ?? ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel type="button">Cancel</AlertDialogCancel>
            <AlertDialogAction
              type="button"
              onClick={() => {
                replaceConfirm?.onConfirm();
                setReplaceConfirm(null);
              }}
            >
              Replace
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <DraftHeader
        sidebarContent={
          <SyllabusStructureSidebarContent {...structureSidebarNav} />
        }
        course={syllabi.course}
        academicYear={syllabi.academicYear}
        semester={syllabi.semester}
        yearLevel={syllabi.yearLevel}
        onPreview={handlePreview}
        isPreviewing={isPreviewing}
        onDownload={handleDownload}
        downloadingFormat={downloadingFormat}
        onSave={form.handleSubmit(handleSave)}
        isSaving={form.formState.isSubmitting}
        hasChanges={form.formState.isDirty}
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

        <main className="flex min-w-0 flex-1 flex-col">
          <div className="border-b bg-background px-4 py-3">
            <div className="mx-auto flex max-w-5xl flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex min-w-0 flex-col gap-1">
                  <p className="text-xs font-medium uppercase tracking-widest text-muted-foreground">
                    Section {activeIndex + 1} of {Math.max(1, sections.length)}
                  </p>
                  <h1 className="truncate text-xl font-semibold">
                    {activeSection?.label ?? "No editable sections"}
                  </h1>
                </div>
                {activeProgress ? (
                  <p className="text-sm text-muted-foreground">
                    {activeProgress.completed}/{activeProgress.total} fields
                    completed
                  </p>
                ) : null}
              </div>
              <Progress value={overallProgress} />
            </div>
          </div>

          <ScrollArea className="min-h-0 flex-1">
            <form
              onSubmit={form.handleSubmit(handleSave)}
              className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-6 lg:px-8"
            >
              {activeSection ? (
                <SyllabusSectionEditor
                  key={activeSection.id}
                  section={activeSection}
                  control={form.control}
                  setValue={form.setValue}
                  sectionAi={activeSectionAi}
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
            canGoPrevious={activeIndex > 0 && sections.length > 0}
            canGoNext={sections.length > 0 && activeIndex < sections.length - 1}
            isSaving={form.formState.isSubmitting}
            onPrevious={goToPreviousSection}
            onNext={goToNextSection}
            onSave={form.handleSubmit(handleSave)}
            assistantTrigger={
              <Sheet>
                <SheetTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="shrink-0 xl:hidden"
                  >
                    <Sparkles data-icon="inline-start" />
                    Assistant
                  </Button>
                </SheetTrigger>
                <SheetContent
                  side="right"
                  className="flex w-full flex-col gap-0 p-0 sm:max-w-md"
                >
                  <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
                    <AICopilotPanel {...copilotProps} />
                  </div>
                </SheetContent>
              </Sheet>
            }
          />
        </main>

        <aside className="hidden h-full w-96 shrink-0 border-l bg-sidebar xl:flex">
          <AICopilotPanel {...copilotProps} />
        </aside>
      </div>
    </div>
  );
}
