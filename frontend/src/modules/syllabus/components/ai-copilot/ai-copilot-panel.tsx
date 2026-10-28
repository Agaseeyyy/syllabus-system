"use client";

import { useEffect, useRef, useState } from "react";
import { BotIcon, CalendarPlus, Send, TriangleAlert } from "lucide-react";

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
  const quickPrompts = QUICK_PROMPTS;
  const canUseAi = selectedProgramOutcomes.length > 0;
  const busy = isGeneratingFull;
  const scoped = selectedSectionIds.length > 0;
  const missingWeeks = scheduleCoverage?.missingWeeks ?? [];
  const showCoverage = Boolean(
    scheduleCoverage && (scheduleCoverage.overTerm || missingWeeks.length > 0),
  );
  const missingLabel = missingWeeks.length === 1
    ? `Week ${missingWeeks[0]}`
    : `Weeks ${missingWeeks[0]}-${missingWeeks[missingWeeks.length - 1]}`;
  const coverageInstruction = (() => {
    if (!scheduleCoverage || missingWeeks.length === 0) return "";
    const first = missingWeeks[0];
    const last = missingWeeks[missingWeeks.length - 1];
    const span = first === last ? `Week ${first}` : `Weeks ${first} to ${last}`;
    return `Add ${first === last ? "a row" : "rows"} for ${span} about ${first === last ? "a practical application" : "practical applications"} of the course topics.`;
  })();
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
    if (!coverageInstruction) return;
    onFullDraftInstructionChange(coverageInstruction);
    void onGenerateFullDraft(coverageInstruction);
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

                {showCoverage && scheduleCoverage ? (
                  <section
                    aria-label="Term coverage warning"
                    className="rounded-xl border border-chart-3/30 bg-chart-3/10 px-3 py-3"
                  >
                    <div className="flex items-start gap-2.5">
                      <TriangleAlert className="mt-0.5 size-4 shrink-0 text-chart-3" aria-hidden />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-foreground">
                          {scheduleCoverage.overTerm ? "Schedule exceeds the term" : "Schedule is short of the term"}
                        </p>
                        <p className="mt-0.5 text-xs leading-relaxed text-foreground/75">
                          {scheduleCoverage.overTerm
                            ? `The plan runs through Week ${scheduleCoverage.coveredThrough}, but the term is ${scheduleCoverage.termWeeks} weeks.`
                            : `${scheduleCoverage.coveredThrough} of ${scheduleCoverage.termWeeks} weeks are scheduled. ${missingLabel} is not covered.`}
                        </p>
                      </div>
                    </div>
                    {missingWeeks.length > 0 ? (
                      <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1.5">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={!canUseAi || busy}
                          onClick={handleAddMissingWeeks}
                        >
                          <CalendarPlus className="size-3.5" aria-hidden />
                          Add {missingLabel}
                        </Button>
                        <span className="text-xs text-foreground/60">SAM drafts it for review.</span>
                      </div>
                    ) : null}
                  </section>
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
                    <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed text-foreground/85">{latestRequest}</p>
                  </div>
                ) : (
                  <div className="flex flex-col gap-1.5">
                    <p className="text-xs font-medium text-foreground">What SAM can do</p>
                    <ul className="flex flex-col gap-1 text-xs leading-relaxed text-muted-foreground">
                      <li>Rewrite a section or the whole draft.</li>
                      <li>Fill empty cells without changing authored text.</li>
                      <li>Add, remove, or renumber weeks.</li>
                    </ul>
                  </div>
                )}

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

              <div className="flex flex-col gap-1.5">
                <p className="text-xs font-medium text-muted-foreground">Scope</p>
                <MultiSelect
                  options={scopeOptions}
                  value={selectedSectionIds}
                  onChange={onSelectedSectionIdsChange}
                  placeholder="All sections unless selected…"
                  disabled={!canUseAi || busy}
                />
              </div>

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

              <div className="flex flex-col gap-1.5">
                <label htmlFor="sam-instruction" className="text-xs font-medium text-muted-foreground">
                  Ask SAM
                </label>
                <div className="rounded-xl border bg-background transition-shadow focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/20">
                  <textarea
                    id="sam-instruction"
                    value={fullDraftInstruction}
                    rows={3}
                    disabled={!canUseAi || busy}
                    placeholder="Describe the change you want…"
                    className="w-full resize-none bg-transparent px-3 pb-1 pt-2.5 text-sm leading-relaxed text-foreground outline-none placeholder:text-muted-foreground/60 disabled:opacity-50"
                    onChange={(e) => onFullDraftInstructionChange(e.target.value)}
                  />
                  <div className="flex items-center justify-between gap-2 px-2 pb-2 pl-3">
                    <span className="truncate text-xs text-muted-foreground">
                      {scoped
                        ? `${selectedSectionIds.length} section${selectedSectionIds.length > 1 ? "s" : ""} selected`
                        : "Whole draft"}
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      disabled={!canUseAi || busy}
                      onClick={() => void onGenerateFullDraft()}
                      aria-label={scoped ? "Generate selected sections" : "Generate syllabus update"}
                    >
                      {busy ? <Spinner /> : <Send className="size-3.5" aria-hidden />}
                      {busy ? "Working" : "Send"}
                    </Button>
                  </div>
                </div>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  SAM proposes changes. Nothing is applied until you review it.
                </p>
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
