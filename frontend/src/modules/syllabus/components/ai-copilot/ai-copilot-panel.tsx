"use client";

import { useEffect, useRef, useState } from "react";
import { BotIcon, ChevronLeft, ChevronRight, Plus, Send, Sparkles, TriangleAlert, X } from "lucide-react";

import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { ButtonGroup } from "@/shared/components/ui/button-group";
import MultiSelect from "@/shared/components/ui/multi-select";
import { Empty, EmptyDescription } from "@/shared/components/ui/empty";
import { ScrollArea } from "@/shared/components/ui/scroll-area";
import { Separator } from "@/shared/components/ui/separator";
import { Spinner } from "@/shared/components/ui/spinner";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/shared/components/ui/tabs";

import { GenerationStatus } from "./generation-status";
import { ClarificationCard } from "./clarification-card";
import { SelectedBookOverrideCard } from "./selected-book-override-card";
import { CopilotReadyBanner } from "./copilot-ready-banner";
import { SuggestedBooksPanel } from "./suggested-books-panel";
import {
  ProcessingStepProgress,
  type ProcessingStep,
} from "@/shared/components/feedback/processing-step-progress";
import { estimateGenerationEta } from "@/modules/syllabus/utils/generation-eta";
import type { AICopilotPanelProps, LinkedUpdateFinding } from "@/modules/syllabus/types/ai";

// Backend chunk names → what the generator is actually doing. Unknown names
// fall back to the prettified raw name.
const CHUNK_LABELS: Record<string, string> = {
  metadata: "Preparing course details",
  outcomes: "Aligning course and program outcomes",
  learning_plan: "Building the weekly learning plan",
  course_outline: "Building the course outline",
  assessment: "Balancing assessments and grading",
  references: "Verifying library references",
  section: "Updating the selected section",
  update: "Applying your request",
};

function prettifyChunk(name: string): string {
  return CHUNK_LABELS[name] ?? name.replace(/_/g, " ");
}

const QUICK_PROMPTS = [
  { label: "OBE alignment", prompt: "Align all content with OBE principles" },
  { label: "Academic tone", prompt: "Use formal academic tone" },
  { label: "Map outcomes", prompt: "Map all course outcomes to selected program outcomes" },
  { label: "Balance assessments", prompt: "Balance assessment types across requirements" },
];

export function AICopilotPanel({
  hideHeader = false,
  courseSdgSuggestions,
  activeSection,
  selectedProgramOutcomes,
  fullDraftInstruction,
  onFullDraftInstructionChange,
  isGeneratingFull,
  generationProgress = null,
  generationTiming = null,
  generationEvents = [],
  scopeOptions = [],
  selectedSectionIds,
  onSelectedSectionIdsChange,
  pendingSectionCount = 0,
  onGenerateFullDraft,
  onReviewSuggestions,
  onAcceptAllPending,
  clarificationPrompt,
  unfulfilledFacets,
  clarification,
  resolvedClarificationKeys,
  onAnswerClarification,
  selectedBookOverride,
  resolvedOverrideKeys,
  onAnswerSelectedBookOverride,
  onViewSelectedBookTarget,
  terminalClarification,
  onResolveTerminalClarification,
  failureMessage,
  reasonCode,
  latestRequest,
  draftWarnings = [],
  onAnnotateDraft,
  isAnnotating = false,
  annotateDisabled = false,
  linkedUpdates,
  onDismissLinkedUpdate,

  suggestedBooks = [],
  isSuggestingBooks = false,
  suggestBooksError = null,
  bookQuery = "",
  onBookQueryChange,
  onSearchBooks,
  sourceFilter,
  onSourceFilterChange,
  checkedBookIds = [],
  onToggleCheckedBook,
  onToggleCheckAll,
  onAddCheckedBooks,
  targetBooks = [],
  onRemoveTargetBook,
  onClearTargetBooks,
  exclusiveBooks,
  onExclusiveBooksChange,
  isBookChecked,
}: AICopilotPanelProps) {
  const [tab, setTab] = useState<"assist" | "books">("assist");
  const [dismissedWarnings, setDismissedWarnings] = useState<string[]>([]);
  const [warningIndex, setWarningIndex] = useState(0);
  const assistScrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const hasResult =
      Boolean(clarificationPrompt) ||
      generationEvents.some((event) =>
        ["done", "no_changes", "failed", "guard_rejected"].includes(event.type),
      );
    if (tab !== "assist" || isGeneratingFull || !hasResult) return;
    const viewport = assistScrollRef.current?.querySelector<HTMLElement>(
      '[data-slot="scroll-area-viewport"]',
    );
    if (viewport) viewport.scrollTop = viewport.scrollHeight;
  }, [tab, isGeneratingFull, generationEvents, clarificationPrompt]);
  const quickPrompts = QUICK_PROMPTS;
  const canUseAi = selectedProgramOutcomes.length > 0;
  const busy = isGeneratingFull;
  const scoped = selectedSectionIds.length > 0;
  // The highlight explainer is guidance, not a failure: it must not sit behind
  // the amber warning carousel's pager, so it renders as its own neutral card.
  const highlightWarnings = draftWarnings.filter(
    (warning) => warning.id === "annotations" && !dismissedWarnings.includes(warning.id),
  );
  const visibleWarnings = draftWarnings.filter(
    (warning) => warning.id !== "annotations" && !dismissedWarnings.includes(warning.id),
  );
  const activeWarningIndex = visibleWarnings.length > 0 ? warningIndex % visibleWarnings.length : 0;
  const activeWarning = visibleWarnings[activeWarningIndex];
  // Real backend progress when available (controlled mode). Before the first
  // status arrives the panel says "Thinking" instead of narrating invented
  // steps, so the progress surface never claims work the backend did not report.
  const activeStepName = generationProgress?.current ?? null;
  const activeStepIndex = activeStepName
    ? generationProgress?.steps.indexOf(activeStepName) ?? -1
    : -1;
  // A later chunk can finish early (references is prepared while the plan and
  // assessment still run). The run card is sequential, so a step stays queued
  // until every step before it has finished and its own turn is reached.
  const completedThrough = activeStepIndex >= 0
    ? activeStepIndex
    : generationProgress?.steps.length ?? 0;
  const liveSteps: ProcessingStep[] =
    generationProgress?.steps.map((name, index) => {
      const notes = [...new Set(
        (generationProgress.detailHistory ?? [])
          .filter(entry => entry.step === name)
          .map(entry => entry.detail),
      )];
      // Older poll payloads may not carry history yet: the active detail is
      // still available for the current step.
      if (!notes.length && name === activeStepName && generationProgress.detail) {
        notes.push(generationProgress.detail);
      }
      return {
        label: prettifyChunk(name),
        status: name === activeStepName
          ? "active"
          : index < completedThrough && generationProgress.done.includes(name)
            ? "done" : "pending",
        ...(notes.length ? { notes } : {}),
        ...(generationProgress.detail && name === activeStepName
          ? { description: generationProgress.detail }
          : {}),
      };
    }) ?? [];
  const hasLiveStatus = liveSteps.length > 0;
  const currentStepIndex = activeStepName
    ? generationProgress?.steps.indexOf(activeStepName) ?? -1
    : -1;
  const liveActiveStep =
    generationProgress && hasLiveStatus
      ? currentStepIndex >= 0
        ? currentStepIndex
        : Math.min(generationProgress.done.length, liveSteps.length - 1)
      : undefined;
  const generationEta = estimateGenerationEta({
    progress: generationProgress,
    timing: generationTiming,
  });

  function handleQuickPrompt(prompt: string) {
    const next = fullDraftInstruction ? `${fullDraftInstruction.trim()}\n${prompt}` : prompt;
    onFullDraftInstructionChange(next);
  }

  function handleWarningAction(action: NonNullable<(typeof draftWarnings)[number]["action"]>) {
    onFullDraftInstructionChange(action.instruction);
    // The empty-cells warning already knows exactly which sections it counted.
    // Run them as an explicit bounded segment so Auto inference never turns the
    // multi-section instruction into a `section_choice` clarification (§85 × §107).
    if (action.sections) {
      void onGenerateFullDraft(action.instruction, { includeKeys: action.sections });
      return;
    }
    void onGenerateFullDraft(
      action.instruction,
      action.request ? { structuredRequest: action.request, ignoreSelection: true } : undefined,
    );
  }

  // The server recomputes which rows still disagree, so the request only names
  // the section and the rows the instructor just approved for another pass.
  function handleLinkedUpdate(finding: LinkedUpdateFinding) {
    void onGenerateFullDraft(undefined, {
      structuredRequest: finding.action === "rename_mention"
        ? {
          kind: "linked_update",
          targetSection: finding.targetSection,
          labels: finding.rows.map(row => row.label),
          sourceSection: finding.sourceSection,
          renames: finding.rows.map(row => ({ from: row.label, to: row.topic })),
        }
        : {
          kind: "linked_update",
          targetSection: finding.targetSection,
          labels: finding.rows.map(row => row.label),
          sourceSection: finding.sourceSection,
          sourceWeeks: finding.sourceWeeks,
        },
      ignoreSelection: true,
    });
  }

  function moveWarning(direction: -1 | 1) {
    if (visibleWarnings.length < 2) return;
    setWarningIndex(
      (current) => (current + direction + visibleWarnings.length) % visibleWarnings.length,
    );
  }

  // Shared by the amber carousel and the neutral highlight card.
  function dismissWarning(id: string) {
    setDismissedWarnings((current) => (current.includes(id) ? current : [...current, id]));
  }

  function dismissActiveWarning() {
    if (!activeWarning) return;
    const remaining = visibleWarnings.length - 1;
    setDismissedWarnings((current) =>
      current.includes(activeWarning.id) ? current : [...current, activeWarning.id],
    );
    setWarningIndex((current) => (remaining > 0 ? Math.min(current, remaining - 1) : 0));
  }

  return (
    <div className="flex h-full min-h-0 w-full flex-col bg-sidebar text-sidebar-foreground">
      {!hideHeader && (
        <header className="flex shrink-0 flex-col gap-1.5 px-4 pb-3 pt-4">
          <div className="flex items-center justify-between gap-3 pr-12">
            <h2 className="flex min-w-0 items-center gap-2 truncate font-semibold">
              <BotIcon className="shrink-0 text-muted-foreground size-5" aria-hidden />
              <span className="truncate text-sm">SAM</span>
            </h2>
            <Badge variant="outline" className="shrink-0 whitespace-normal text-right">
              {activeSection?.label ?? "N/A"}
            </Badge>
          </div>
        </header>
      )}

      {!hideHeader && <Separator />}

      <div className="flex min-h-0 flex-1 flex-col px-4 py-3">
        <Tabs
          value={tab}
          onValueChange={(value) => setTab(value as "assist" | "books")}
          className="flex min-h-0 flex-1 flex-col"
        >
          <TabsList className="w-full">
            <TabsTrigger value="assist" className="flex-1">
              Assist
            </TabsTrigger>
            <TabsTrigger value="books" className="flex-1">
              Books
            </TabsTrigger>
          </TabsList>

          <TabsContent value="assist" className="flex min-h-0 flex-1 flex-col">
            <ScrollArea ref={assistScrollRef} className="min-h-0 flex-1">
              <div className="flex flex-col gap-4 pb-4 pr-3">
                {courseSdgSuggestions}

                {highlightWarnings.map((warning) => (
                  <section
                    key={warning.id}
                    aria-label={warning.title}
                    className="rounded-xl border border-border bg-muted/40 px-3 py-3"
                  >
                    <div className="flex items-start gap-2.5">
                      <Sparkles className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-foreground">{warning.title}</p>
                        <p className="mt-0.5 text-xs leading-relaxed text-foreground/75">{warning.detail}</p>
                      </div>
                      <Button
                        type="button"
                        variant="quiet"
                        size="icon-xs"
                        className="-mr-1 -mt-0.5 shrink-0"
                        aria-label={`Dismiss ${warning.title} hint`}
                        onClick={() => dismissWarning(warning.id)}
                      >
                        <X className="size-3" aria-hidden />
                      </Button>
                    </div>
                  </section>
                ))}

                {activeWarning ? (
                  <section
                    aria-label={activeWarning.title}
                    className="rounded-xl border border-chart-3/30 bg-chart-3/10 px-3 py-3"
                  >
                    <div className="flex items-start gap-2.5">
                      <TriangleAlert className="mt-0.5 size-4 shrink-0 text-chart-3" aria-hidden />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-foreground">{activeWarning.title}</p>
                        <p className="mt-0.5 text-xs leading-relaxed text-foreground/75">
                          {activeWarning.detail}
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="quiet"
                        size="icon-xs"
                        className="-mr-1 -mt-0.5 shrink-0"
                        aria-label={`Dismiss ${activeWarning.title} warning`}
                        onClick={dismissActiveWarning}
                      >
                        <X className="size-3" aria-hidden />
                      </Button>
                    </div>
                    {activeWarning.action ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="mt-2.5"
                        disabled={!canUseAi || busy}
                        onClick={() =>
                          activeWarning.action && handleWarningAction(activeWarning.action)
                        }
                      >
                        {activeWarning.action.label}
                      </Button>
                    ) : null}
                    {visibleWarnings.length > 1 ? (
                      <div className="mt-2.5 flex items-center justify-between gap-2">
                        <span className="text-xs text-muted-foreground" aria-live="polite">
                          {activeWarningIndex + 1} of {visibleWarnings.length}
                        </span>
                        <ButtonGroup>
                          <Button
                            type="button"
                            variant="outline"
                            size="icon-xs"
                            aria-label="Previous warning"
                            onClick={() => moveWarning(-1)}
                          >
                            <ChevronLeft className="size-3.5" aria-hidden />
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="icon-xs"
                            aria-label="Next warning"
                            onClick={() => moveWarning(1)}
                          >
                            <ChevronRight className="size-3.5" aria-hidden />
                          </Button>
                        </ButtonGroup>
                      </div>
                    ) : null}
                  </section>
                ) : null}

                {onAnnotateDraft ? (
                  <div className="flex flex-col gap-1.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="w-fit"
                      disabled={!canUseAi || busy || isAnnotating || annotateDisabled}
                      title={annotateDisabled ? "Automatic annotation is off." : undefined}
                      onClick={onAnnotateDraft}
                    >
                      {isAnnotating ? <Spinner data-icon="inline-start" /> : null}
                      Auto-highlight draft
                    </Button>
                    <p className="text-xs text-muted-foreground">
                      {annotateDisabled
                        ? "Automatic annotation is off."
                        : "Marks the current draft with SDG, GAD and AI highlights. Nothing is saved until you save."}
                    </p>
                  </div>
                ) : null}

                <section className="flex flex-col gap-2">
                  <p className="text-xs font-medium text-foreground">Quick requests</p>
                  <div className="flex flex-wrap gap-1.5">
                    {quickPrompts.map((item) => (
                      <Button
                        key={item.label}
                        type="button"
                        variant="muted"
                        size="chip"
                        title={item.prompt}
                        aria-label={item.prompt}
                        disabled={!canUseAi || busy}
                        onClick={() => handleQuickPrompt(item.prompt)}
                      >
                        {item.label}
                      </Button>
                    ))}
                  </div>
                </section>

                {!canUseAi ? (
                  <p className="text-xs text-muted-foreground">
                    Select at least one program outcome to use AI generation.
                  </p>
                ) : null}

                {latestRequest ? (
                  <div className="rounded-lg border bg-background/70 px-3 py-2.5">
                    <p className="text-xs font-medium text-muted-foreground">Your request</p>
                    <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed text-foreground/85">
                      {latestRequest}
                    </p>
                  </div>
                ) : null}

                <GenerationStatus
                  events={generationEvents}
                  isBusy={busy}
                  finalSectionCount={pendingSectionCount || undefined}
                  hasPendingSuggestions={pendingSectionCount > 0}
                  clarificationPrompt={clarificationPrompt}
                  terminalClarification={terminalClarification}
                  onResolveTerminalClarification={onResolveTerminalClarification}
                  failureMessage={failureMessage}
                  reasonCode={reasonCode}
                  linkedUpdates={linkedUpdates}
                  onApplyLinkedUpdate={handleLinkedUpdate}
                  onDismissLinkedUpdate={onDismissLinkedUpdate}
                />
              </div>
            </ScrollArea>

            <div className="flex shrink-0 flex-col gap-2 border-t pt-2.5">
              {selectedBookOverride && onAnswerSelectedBookOverride ? (
                <SelectedBookOverrideCard
                  question={selectedBookOverride}
                  resolvedKeys={resolvedOverrideKeys}
                  onAnswer={onAnswerSelectedBookOverride}
                  onViewTarget={onViewSelectedBookTarget}
                />
              ) : clarification && onAnswerClarification ? (
                <ClarificationCard
                  question={clarification}
                  resolvedKeys={resolvedClarificationKeys}
                  onAnswer={onAnswerClarification}
                />
              ) : null}
              {pendingSectionCount > 0 ? (
                <CopilotReadyBanner
                  pendingSectionCount={pendingSectionCount}
                  generating={busy}
                  shortfalls={unfulfilledFacets?.map((facet) => facet.reason)}
                  onReviewSuggestions={onReviewSuggestions}
                  onAcceptAllPending={onAcceptAllPending}
                />
              ) : null}

              <div className="flex flex-col gap-1.5">
                <p className="text-xs font-medium text-muted-foreground">Scope</p>
                <MultiSelect
                  options={scopeOptions}
                  value={selectedSectionIds}
                  onChange={onSelectedSectionIdsChange}
                  placeholder="Auto"
                  disabled={!canUseAi || busy}
                />
              </div>

              {busy ? (
                <ProcessingStepProgress
                  variant="actions"
                  title={
                    hasLiveStatus
                      ? scoped
                        ? `Generating ${selectedSectionIds.length} section${selectedSectionIds.length > 1 ? "s" : ""}`
                        : "Generating syllabus update"
                      : "Thinking"
                  }
                  subtitle={
                    hasLiveStatus
                      ? "SAM creates OBE-aligned content from course details and program outcomes."
                      : undefined
                  }
                  steps={liveSteps}
                  activeStep={liveActiveStep}
                  showElapsed={false}
                  etaLabel={generationProgress ? generationEta.label : null}
                />
              ) : null}

              <div className="flex flex-col gap-1.5">
                <div className="rounded-xl border bg-background transition-shadow focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/20">
                  <textarea
                    id="sam-instruction"
                    value={fullDraftInstruction}
                    rows={3}
                    disabled={!canUseAi || busy}
                    aria-label="Instruction for SAM"
                    placeholder="Describe a change, or leave blank to generate."
                    className="w-full resize-none bg-transparent px-3 pb-1 pt-2.5 text-sm leading-relaxed text-foreground outline-none placeholder:text-muted-foreground/60 disabled:opacity-50"
                    onChange={(e) => onFullDraftInstructionChange(e.target.value)}
                  />
                  <div className="flex items-center justify-end gap-2 px-2 pb-2 pl-3">
                    {scoped ? (
                      <span className="mr-auto truncate text-xs text-muted-foreground">
                        {selectedSectionIds.length} section
                        {selectedSectionIds.length > 1 ? "s" : ""} selected
                      </span>
                    ) : (
                      <Button
                        type="button"
                        variant="quiet"
                        size="xs"
                        className="mr-auto cursor-pointer"
                        disabled={!canUseAi || busy}
                        onClick={() => setTab("books")}
                      >
                        <Plus data-icon="inline-start" />
                        Add source
                        {targetBooks.length > 0 ? ` (${targetBooks.length})` : ""}
                      </Button>
                    )}
                    <Button
                      type="button"
                      size="icon-sm"
                      disabled={!canUseAi || busy}
                      onClick={() => void onGenerateFullDraft()}
                      aria-label={
                        busy
                          ? "Generating"
                          : scoped
                            ? "Generate selected sections"
                            : "Generate syllabus update"
                      }
                      title={
                        busy
                          ? "Generating"
                          : scoped
                            ? "Generate selected sections"
                            : "Generate syllabus update"
                      }
                    >
                      {busy ? <Spinner /> : <Send className="size-3.5" aria-hidden />}
                    </Button>
                  </div>
                </div>
                <p className="text-xs text-center leading-relaxed text-muted-foreground">
                  SAM can make mistakes, always review its output.
                </p>
              </div>
            </div>
          </TabsContent>

          <TabsContent value="books" className="flex min-h-0 flex-1 flex-col">
            <ScrollArea className="min-h-0 flex-1">
              <div className="flex flex-col gap-4 pb-2 pr-3">
                {canUseAi ? (
                  <SuggestedBooksPanel
                    books={suggestedBooks}
                    isLoading={isSuggestingBooks}
                    error={suggestBooksError}
                    query={bookQuery}
                    onQueryChange={onBookQueryChange ?? (() => {})}
                    onSearch={onSearchBooks ?? (() => {})}
                    sourceFilter={sourceFilter}
                    onSourceFilterChange={onSourceFilterChange}
                    onAddSelected={onAddCheckedBooks}
                    checkedBookIds={checkedBookIds}
                    onToggleChecked={onToggleCheckedBook}
                    onToggleCheckAll={onToggleCheckAll}
                    targetBooks={targetBooks}
                    onRemoveTarget={onRemoveTargetBook}
                    onClearTargets={onClearTargetBooks}
                    exclusiveBooks={exclusiveBooks}
                    onExclusiveBooksChange={onExclusiveBooksChange}
                    onReviewGeneration={() => setTab("assist")}
                    isChecked={isBookChecked}
                  />
                ) : (
                  <Empty className="min-h-0 flex-none">
                    <EmptyDescription>
                      Select at least one program outcome to search for books.
                    </EmptyDescription>
                  </Empty>
                )}
              </div>
            </ScrollArea>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}
