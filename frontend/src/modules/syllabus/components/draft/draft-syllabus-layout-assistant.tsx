"use client";

import type { Dispatch, SetStateAction, ReactNode } from "react";
import { BotIcon } from "lucide-react";
import type { ClarificationOption } from "@syllabus-system/shared";

import { Button } from "@/shared/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/shared/components/ui/sheet";
import { AICopilotPanel } from "@/modules/syllabus/components/ai-copilot/ai-copilot-panel";
import { isAiCopilotEligibleSection } from "@/modules/syllabus/utils/ai-copilot";
import { computeCopilotWarnings } from "@/modules/syllabus/utils/copilot-warnings";
import type { useDraftSyllabusAi } from "@/modules/syllabus/hooks/use-draft-syllabus-ai";
import type { useDraftSyllabusNavigation } from "@/modules/syllabus/hooks/use-draft-syllabus-navigation";
import type { SelectedBookOverrideTarget } from "@/modules/syllabus/types/ai";
import type { SyllabusDraft } from "@/modules/syllabus/types/syllabus";

type DraftAiApi = ReturnType<typeof useDraftSyllabusAi>;
type DraftNavigation = ReturnType<typeof useDraftSyllabusNavigation>;

/**
 * The prop bundle the SAM copilot panel and the mobile assistant trigger
 * share, built once by the draft layout and passed through both.
 */
export function buildDraftCopilotProps({
  ai,
  sections,
  activeSection,
  syllabi,
  contents,
  termWeeks,
  onViewSelectedBookTarget,
  onAnnotateDraft,
  isAnnotating,
  annotateDisabled,
}: {
  ai: DraftAiApi;
  sections: DraftNavigation["sections"];
  activeSection: DraftNavigation["activeSection"];
  syllabi: SyllabusDraft;
  contents: SyllabusDraft["contents"];
  termWeeks?: number;
  onViewSelectedBookTarget?: (target: SelectedBookOverrideTarget) => void;
  onAnnotateDraft?: () => void;
  isAnnotating?: boolean;
  annotateDisabled?: boolean;
}) {
  const eligibleSections = sections.filter(isAiCopilotEligibleSection);
  // Label the scope options with the same document-section title the sidebar
  // renders (source.sectionTitle), so users match dropdown entries to sections
  // by eye. When one section title covers several eligible subsections
  // (e.g. a document section holding two tables), append the subsection's own
  // label to keep the options distinguishable.
  const titleCounts = new Map<string, number>();
  for (const section of eligibleSections) {
    const title = section.sectionTitle ?? section.label;
    titleCounts.set(title, (titleCounts.get(title) ?? 0) + 1);
  }
  const scopeOptions = eligibleSections.map((section) => {
    const title = section.sectionTitle ?? section.label;
    const sharedTitle =
      (titleCounts.get(title) ?? 0) > 1 && section.label !== title;
    return {
      id: section.id,
      label: sharedTitle ? `${title} — ${section.label}` : title,
      value: section.id,
    };
  });

  return {
    activeSection,
    selectedProgramOutcomes: syllabi.selectedProgramOutcomes,
    fullDraftInstruction: ai.fullDraftInstruction,
    onFullDraftInstructionChange: ai.setFullDraftInstruction,
    isGeneratingFull: ai.isGenerating,
    generationProgress: ai.generationProgress,
    generationTiming: ai.generationTiming,
    generationEvents: ai.generationEvents,
    scopeOptions,
    selectedSectionIds: ai.selectedSectionIds,
    onSelectedSectionIdsChange: ai.setSelectedSectionIds,
    pendingSectionCount: ai.pendingSectionCount,
    onGenerateFullDraft: ai.runGenerate,
    onReviewSuggestions: ai.reviewPendingSuggestions,
    onAcceptAllPending: ai.acceptAllPending,
    clarificationPrompt: ai.clarificationPrompt,
    unfulfilledFacets: ai.currentProposal?.unfulfilledFacets,
    clarification: ai.currentProposal?.clarification,
    resolvedClarificationKeys: ai.resolvedClarificationKeys,
    onAnswerClarification: (option: ClarificationOption, bookIds: string[]) => {
      const question = ai.currentProposal?.clarification;
      if (question) ai.answerClarification(option, bookIds, question);
    },
    // §151 — the consolidated per-week question replaces the single card;
    // each answer is scoped to its own row and book set.
    selectedBookOverride: ai.currentProposal?.clarification?.targets?.length
      ? ai.currentProposal.clarification
      : undefined,
    resolvedOverrideKeys: ai.resolvedOverrideKeys,
    onAnswerSelectedBookOverride: (option: ClarificationOption, target: SelectedBookOverrideTarget) => {
      ai.answerSelectedBookOverride(option, target, ai.currentProposal?.clarification);
    },
    onViewSelectedBookTarget,
    failureMessage: ai.failureMessage,
    reasonCode: ai.generationReasonCode,
    latestRequest: ai.latestRequest,
    // PROMPT-ONLY terminal clarification choice buttons (handoff §50).
    terminalClarification: ai.terminalClarification,
    onResolveTerminalClarification: ai.resolveTerminalClarification,
    onDismissClarification: () => ai.setClarificationPrompt(null),
    draftWarnings: computeCopilotWarnings({ contents, structure: syllabi.template?.structure, termWeeks }),
    onAnnotateDraft,
    isAnnotating,
    annotateDisabled,
    linkedUpdates: ai.linkedUpdates,
    onDismissLinkedUpdate: ai.dismissLinkedUpdate,

    suggestedBooks: ai.suggestedBooks,
    isSuggestingBooks: ai.isSuggestingBooks,
    suggestBooksError: ai.suggestBooksError,
    bookQuery: ai.bookQuery,
    onBookQueryChange: ai.setBookQuery,
    onSearchBooks: () => ai.suggestBooks(ai.bookQuery),
    sourceFilter: ai.sourceFilter,
    onSourceFilterChange: ai.setSourceFilter,
    checkedBookIds: ai.checkedBookIds,
    onToggleCheckedBook: ai.toggleCheckedBook,
    onToggleCheckAll: ai.toggleCheckAll,
    // Sources are generation inputs, not draft edits: the pipeline adds them
    // to the learning plan and references during generation.
    onAddCheckedBooks: () => ai.addSources(ai.checkedBooks),
    targetBooks: ai.targetBooks,
    onRemoveTargetBook: ai.removeTargetBook,
    onClearTargetBooks: ai.clearTargetBooks,
    exclusiveBooks: ai.exclusiveBooks,
    onExclusiveBooksChange: ai.setExclusiveBooks,
    isBookChecked: ai.isChecked,
  };
}

export type DraftCopilotProps = ReturnType<typeof buildDraftCopilotProps> & { courseSdgSuggestions?: ReactNode };

/**
 * The AI assistant panel in its two placements: a docked aside on wide
 * layouts, and a right-hand sheet (mounted lazily) on narrow ones.
 */
export function DraftSyllabusAssistantPanels({
  copilotProps,
  isAiPanelOpen,
  setIsAiPanelOpen,
  isWideLayout,
  panelsMounted,
}: {
  copilotProps: DraftCopilotProps;
  isAiPanelOpen: boolean;
  setIsAiPanelOpen: Dispatch<SetStateAction<boolean>>;
  isWideLayout: boolean;
  panelsMounted: boolean;
}) {
  return (
    <>
      {isAiPanelOpen && isWideLayout && (
        <aside className="h-full w-96 shrink-0 border-l bg-card flex flex-col z-10">
          <div className="flex h-10 shrink-0 items-center justify-between border-b border-border bg-card px-3">
            <div className="flex items-center gap-2">
              <BotIcon className="size-3.5 text-primary" />
              <span className="text-xs font-semibold text-foreground">SAM</span>
            </div>
            <Button
              type="button"
              variant="quiet"
              size="icon"
              onClick={() => setIsAiPanelOpen(false)}
              className="size-7 cursor-pointer"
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
          <SheetContent
            side="right"
            className="flex w-full flex-col data-[side=right]:w-full data-[side=right]:sm:max-w-md"
          >
            <SheetTitle className="sr-only">SAM</SheetTitle>
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
              <AICopilotPanel {...copilotProps} />
            </div>
          </SheetContent>
        </Sheet>
      )}
    </>
  );
}
