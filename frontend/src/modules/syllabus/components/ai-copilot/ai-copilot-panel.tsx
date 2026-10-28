"use client";

import { useEffect, useRef, useState } from "react";
import { BotIcon, CalendarRange, Send } from "lucide-react";

import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import MultiSelect from "@/shared/components/ui/multi-select";
import { Empty, EmptyDescription } from "@/shared/components/ui/empty";
import { ScrollArea } from "@/shared/components/ui/scroll-area";
import { Separator } from "@/shared/components/ui/separator";
import { SidebarGroupLabel } from "@/shared/components/ui/sidebar";
import { Spinner } from "@/shared/components/ui/spinner";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/shared/components/ui/tabs";

import { GenerationStatus } from "./generation-status";
import { CopilotReadyBanner } from "./copilot-ready-banner";
import { ProgramOutcomesReference } from "./program-outcomes-tab";
import { SuggestedBooksPanel } from "./suggested-books-panel";
import { ProcessingStepProgress } from "@/shared/components/feedback/processing-step-progress";
import type { AICopilotPanelProps } from "@/modules/syllabus/types/ai";

// Reference-tab book search is not wired to the reference section on this branch yet.
// Flip to true once the book-sync worktree merges.
const SHOW_SUGGESTED_BOOKS: boolean = false;

// Backend chunk names → human labels. Unknown names fall back to prettified raw.
const CHUNK_LABELS: Record<string, string> = {
  metadata: "Course metadata",
  outcomes: "Course outcomes",
  learning_plan: "Learning plan",
  assessment: "Assessment and grading",
  references: "Library references",
  section: "Updating relevant sections",
};

function prettifyChunk(name: string): string {
  return CHUNK_LABELS[name] ?? name.replace(/_/g, " ");
}

const FALLBACK_STEPS = [
  {
    label: "Analyzing course scope and outcomes",
    description: "Aligning learning objectives with selected program outcomes",
  },
  {
    label: "Scanning library references",
    description: "Matching course topics with library catalog textbooks",
  },
  {
    label: "Generating draft sections",
    description: "Creating learning plan, outcomes, and assessment rubrics",
  },
  {
    label: "Preparing review cards",
    description: "Arranging suggestions for your side-by-side review",
  },
];

const FULL_DRAFT_PROMPTS = [
  "Align all content with OBE principles",
  "Use formal academic tone",
  "Map all course outcomes to selected program outcomes",
  "Balance assessment types across requirements",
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
  failureMessage,
  latestRequest,
  scheduleCoverage,

  suggestedBooks = [],
  isSuggestingBooks = false,
  suggestBooksError = null,
  bookQuery = "",
  onBookQueryChange,
  onSearchBooks,
  onAddBookToReferences,
}: AICopilotPanelProps) {
  const [tab, setTab] = useState<"assist" | "reference">("assist");
  const assistScrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const hasResult = Boolean(clarificationPrompt) || generationEvents.some(event =>
      ["done", "no_changes", "failed", "guard_rejected"].includes(event.type));
    if (tab !== "assist" || isGeneratingFull || !hasResult) return;
    const viewport = assistScrollRef.current?.querySelector<HTMLElement>('[data-slot="scroll-area-viewport"]');
    if (viewport) viewport.scrollTop = viewport.scrollHeight;
  }, [tab, isGeneratingFull, generationEvents, clarificationPrompt]);
  const quickPrompts = FULL_DRAFT_PROMPTS;
  const canUseAi = selectedProgramOutcomes.length > 0;
  const busy = isGeneratingFull;
  const scoped = selectedSectionIds.length > 0;
  const missingWeeks = scheduleCoverage?.missingWeeks ?? [];
  const showCoverage = Boolean(
    scheduleCoverage && (scheduleCoverage.overTerm || missingWeeks.length > 0),
  );
  const coverageLabel = scheduleCoverage
    ? scheduleCoverage.overTerm
      ? `Schedules through Week ${scheduleCoverage.coveredThrough}, beyond the ${scheduleCoverage.termWeeks}-week term.`
      : `Schedules through Week ${scheduleCoverage.coveredThrough} of ${scheduleCoverage.termWeeks}.`
    : "";
  const missingLabel = missingWeeks.length === 1
    ? `Week ${missingWeeks[0]}`
    : `Weeks ${missingWeeks[0]}-${missingWeeks[missingWeeks.length - 1]}`;
  // Real backend progress when available (controlled mode); otherwise fall
  // back to the generic timed steps. State-based only — never fake percent.
  const liveSteps =
    generationProgress && generationProgress.steps.length > 0
      ? generationProgress.steps.map((name) => ({ label: prettifyChunk(name) }))
      : null;
  const liveActiveStep = generationProgress
    ? Math.min(generationProgress.done.length, (liveSteps?.length ?? 1) - 1)
    : undefined;

  function handleQuickPrompt(prompt: string) {
    const next = fullDraftInstruction ? `${fullDraftInstruction.trim()}\n${prompt}` : prompt;
    onFullDraftInstructionChange(next);
  }

  function handleAddMissingWeeks() {
    if (missingWeeks.length === 0) return;
    const label = missingWeeks.length === 1
      ? `week ${missingWeeks[0]}`
      : `weeks ${missingWeeks[0]}-${missingWeeks[missingWeeks.length - 1]}`;
    const instruction = `add ${missingWeeks.length === 1 ? "a row" : "rows"} for ${label} about `;
    const next = fullDraftInstruction ? `${fullDraftInstruction.trim()}\n${instruction}` : instruction;
    onFullDraftInstructionChange(next);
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
          onValueChange={(value) => setTab(value as "assist" | "reference")}
          className="flex min-h-0 flex-1 flex-col"
        >
          <TabsList className="w-full">
            <TabsTrigger value="assist" className="flex-1">
              Assist
            </TabsTrigger>
            <TabsTrigger value="reference" className="flex-1">
              Reference
            </TabsTrigger>
          </TabsList>

          <TabsContent value="assist" className="flex min-h-0 flex-1 flex-col">
            <ScrollArea ref={assistScrollRef} className="min-h-0 flex-1">
              <div className="flex flex-col gap-4 pb-4 pr-3">
                {courseSdgSuggestions}
                <p className="text-muted-foreground text-xs leading-relaxed">
                  Generate a full draft for the complete syllabus, or select specific sections
                  below. Suggestions appear in each section for your review.
                </p>

                <div className="flex flex-wrap gap-1.5">
                  {quickPrompts.map((prompt) => (
                    <Button
                      key={prompt}
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-auto"
                      disabled={!canUseAi || busy}
                      onClick={() => handleQuickPrompt(prompt)}
                    >
                      {prompt}
                    </Button>
                  ))}
                </div>

                {showCoverage && scheduleCoverage ? (
                  <div className="rounded-md border bg-muted/40 px-3 py-2.5">
                    <p className="flex items-start gap-2 text-xs leading-relaxed text-muted-foreground">
                      <CalendarRange className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                      <span>{coverageLabel}</span>
                    </p>
                    {missingWeeks.length > 0 ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="mt-2 h-auto"
                        disabled={!canUseAi || busy}
                        onClick={handleAddMissingWeeks}
                      >
                        Add {missingLabel}
                      </Button>
                    ) : null}
                  </div>
                ) : null}

                {!canUseAi ? (
                  <p className="text-muted-foreground text-xs">
                    Select at least one program outcome to use AI generation.
                  </p>
                ) : null}
                {latestRequest ? (
                  <div className="flex flex-col gap-1.5">
                    <p className="text-xs font-medium">Your request</p>
                    <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-muted-foreground">{latestRequest}</p>
                  </div>
                ) : null}
                <GenerationStatus
                  events={generationEvents}
                  isBusy={busy}
                  finalSectionCount={pendingSectionCount || undefined}
                  clarificationPrompt={clarificationPrompt}
                  failureMessage={failureMessage}
                />
              </div>
            </ScrollArea>

            <div className="flex shrink-0 flex-col gap-2 border-t pt-2.5">
              {pendingSectionCount > 0 ? (
                <CopilotReadyBanner
                  pendingSectionCount={pendingSectionCount}
                  shortfalls={unfulfilledFacets?.map(facet => facet.reason)}
                  onReviewSuggestions={onReviewSuggestions}
                  onAcceptAllPending={onAcceptAllPending}
                />
              ) : null}

              <MultiSelect
                options={scopeOptions}
                value={selectedSectionIds}
                onChange={onSelectedSectionIdsChange}
                placeholder="Select sections (optional)…"
                disabled={!canUseAi || busy}
              />

              {busy ? (
                <ProcessingStepProgress
                  variant="banner"
                  title={
                    scoped
                      ? `Generating ${selectedSectionIds.length} section${selectedSectionIds.length > 1 ? "s" : ""}`
                      : "Generating syllabus update"
                  }
                  subtitle="SAM creates OBE-aligned content from course details and program outcomes."
                  steps={liveSteps ?? FALLBACK_STEPS}
                  activeStep={liveActiveStep}
                  stepIntervals={[3000, 6000, 9000, 12000]}
                />
              ) : null}

              <div className="flex items-end gap-2">
                <textarea
                  value={fullDraftInstruction}
                  rows={4}
                  disabled={!canUseAi || busy}
                  placeholder="Type instructions for the syllabus draft…"
                  className="w-full resize-none rounded-lg bg-transparent px-0 py-1.5 text-sm text-foreground placeholder:text-muted-foreground/60 !outline-none disabled:opacity-50"
                  onChange={(e) => onFullDraftInstructionChange(e.target.value)}
                />
                <Button
                  type="button"
                  size="icon"
                  pill
                  className="mb-1 shrink-0"
                  disabled={!canUseAi || busy}
                  onClick={() => void onGenerateFullDraft()}
                  aria-label={scoped ? "Generate selected sections" : "Generate syllabus update"}
                >
                  {busy ? <Spinner /> : <Send className="size-4" aria-hidden />}
                </Button>
              </div>
            </div>
          </TabsContent>

          <TabsContent value="reference" className="flex min-h-0 flex-1 flex-col">
            <ScrollArea className="min-h-0 flex-1">
              <div className="flex flex-col gap-5 pb-2 pr-3">
                <div className="flex flex-col gap-3">
                  <SidebarGroupLabel className="h-auto">
                    Selected Program Outcomes
                  </SidebarGroupLabel>
                  {selectedProgramOutcomes.length > 0 ? (
                    <ProgramOutcomesReference selectedOutcomes={selectedProgramOutcomes} />
                  ) : (
                    <Empty className="min-h-0 flex-none">
                      <EmptyDescription>
                        This draft has no program outcomes. Set program outcomes when you create the
                        syllabus.
                      </EmptyDescription>
                    </Empty>
                  )}
                </div>

                {SHOW_SUGGESTED_BOOKS && canUseAi ? (
                  <SuggestedBooksPanel
                    books={suggestedBooks}
                    isLoading={isSuggestingBooks}
                    error={suggestBooksError}
                    query={bookQuery}
                    onQueryChange={onBookQueryChange ?? (() => {})}
                    onSearch={onSearchBooks ?? (() => {})}
                    onAdd={onAddBookToReferences ?? (() => {})}
                  />
                ) : null}
              </div>
            </ScrollArea>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}
