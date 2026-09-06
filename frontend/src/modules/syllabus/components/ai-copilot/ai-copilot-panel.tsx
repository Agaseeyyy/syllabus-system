"use client";

import { useState } from "react";
import { BotIcon, Send, X } from "lucide-react";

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
import { ProgramOutcomesReference } from "./program-outcomes-tab";
import { SuggestedBooksPanel } from "./suggested-books-panel";
import { ProcessingStepProgress } from "@/shared/components/feedback/processing-step-progress";
import type { AICopilotPanelProps } from "@/modules/syllabus/types/ai";

// Backend chunk names → human labels. Unknown names fall back to prettified raw.
const CHUNK_LABELS: Record<string, string> = {
  metadata: "Course metadata",
  outcomes: "Course outcomes",
  learning_plan: "Learning plan",
  assessment: "Assessment and grading",
  references: "Library references",
  section: "Selected sections",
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

  suggestedBooks = [],
  isSuggestingBooks = false,
  suggestBooksError = null,
  bookQuery = "",
  onBookQueryChange,
  onSearchBooks,
  onAddBookToReferences,
}: AICopilotPanelProps) {
  const [tab, setTab] = useState<"assist" | "reference">("assist");
  const [dismissedBanner, setDismissedBanner] = useState(false);
  const quickPrompts = FULL_DRAFT_PROMPTS;
  const canUseAi = selectedProgramOutcomes.length > 0;
  const busy = isGeneratingFull;
  const scoped = selectedSectionIds.length > 0;
  const showReadyBanner = pendingSectionCount > 0 && !dismissedBanner;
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
    const next = fullDraftInstruction
      ? `${fullDraftInstruction.trim()}\n${prompt}`
      : prompt;
    onFullDraftInstructionChange(next);
  }

  return (
    <div className="flex h-full min-h-0 w-full flex-col bg-sidebar text-sidebar-foreground">
      {!hideHeader && (
        <header className="flex shrink-0 flex-col gap-1.5 px-4 pb-3 pt-4">
          <div className="flex items-center justify-between gap-3 pr-12">
            <h2 className="flex min-w-0 items-center gap-2 truncate font-semibold">
              <BotIcon
                className="shrink-0 text-muted-foreground size-5"
                aria-hidden
              />
              <span className="truncate text-sm">SAM</span>
            </h2>
            <Badge
              variant="outline"
              className="shrink-0 text-xs whitespace-normal text-right"
            >
              {activeSection?.label ?? "N/A"}
            </Badge>
          </div>
        </header>
      )}

      {!hideHeader && <Separator />}

      <div className="flex min-h-0 flex-1 flex-col px-4">
        <Tabs
          value={tab}
          onValueChange={(value) => setTab(value as "assist" | "reference")}
          className="flex min-h-0 flex-1 flex-col gap-3 py-3"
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
            <ScrollArea className="min-h-0 flex-1">
              <div className="flex flex-col gap-4 pb-4 pr-3">
                <p className="text-muted-foreground text-xs leading-relaxed">
                  Generate a full draft for the complete syllabus, or select
                  specific sections below. Suggestions appear in each section
                  for your review.
                </p>

                <div className="flex flex-wrap gap-1.5">
                  {quickPrompts.map((prompt) => (
                    <Button
                      key={prompt}
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-auto px-2 py-1 text-xs font-normal"
                      disabled={!canUseAi || busy}
                      onClick={() => handleQuickPrompt(prompt)}
                    >
                      {prompt}
                    </Button>
                  ))}
                </div>

                {!canUseAi ? (
                  <p className="text-muted-foreground text-xs">
                    Select at least one program outcome to use AI generation.
                  </p>
                ) : null}
              </div>
            </ScrollArea>

            <div className="shrink-0 space-y-2 border-t pt-2.5">
              {showReadyBanner ? (
                <div className="flex flex-col gap-2 rounded-lg border border-primary/35 bg-primary/10 px-3 py-2.5">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-foreground">
                      {pendingSectionCount} section suggestion
                      {pendingSectionCount === 1 ? "" : "s"} ready
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="ml-auto size-6 text-muted-foreground"
                      onClick={() => setDismissedBanner(true)}
                      aria-label="Dismiss notice"
                    >
                      <X className="size-3.5" />
                    </Button>
                  </div>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      size="sm"
                      className="h-7 flex-1 text-xs"
                      onClick={onReviewSuggestions}
                    >
                      Review sections
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 flex-1 text-xs"
                      disabled={pendingSectionCount === 0}
                      onClick={() => onAcceptAllPending()}
                    >
                      Accept all ({pendingSectionCount})
                    </Button>
                  </div>
                </div>
              ) : null}

              <MultiSelect
                options={scopeOptions}
                value={selectedSectionIds}
                onChange={onSelectedSectionIdsChange}
                placeholder="Select sections (default: complete syllabus)…"
                disabled={!canUseAi || busy}
              />

              {busy ? (
                <ProcessingStepProgress
                  variant="banner"
                  title={
                    scoped
                      ? `Generating ${selectedSectionIds.length} section${selectedSectionIds.length > 1 ? "s" : ""}`
                      : "Generating complete syllabus draft"
                  }
                  subtitle="SAM creates OBE-aligned content from course details and program outcomes."
                  steps={liveSteps ?? FALLBACK_STEPS}
                  activeStep={liveActiveStep}
                  stepIntervals={[3000, 6000, 9000, 12000]}
                />
              ) : null}

              {/* Status surface: narration while working, one card at the
                  end (guard rejections as the actionable sentence). Raw
                  events are transport, not UI. */}
              <GenerationStatus
                events={generationEvents}
                isBusy={busy}
                finalSectionCount={pendingSectionCount || undefined}
              />

              <div className="flex items-end gap-2">
                <textarea
                  value={fullDraftInstruction}
                  rows={4}
                  disabled={!canUseAi || busy}
                  placeholder="Type instructions for the syllabus draft…"
                  className="w-full resize-none rounded-lg bg-transparent px-0 py-1.5 text-sm text-foreground placeholder:text-muted-foreground/60 !outline-none disabled:opacity-50"
                  style={{ outline: "none" }}
                  onChange={(e) =>
                    onFullDraftInstructionChange(e.target.value)
                  }
                />
                <Button
                  type="button"
                  size="icon"
                  className="mb-1 size-8 shrink-0 rounded-full"
                  disabled={!canUseAi || busy}
                  onClick={() => void onGenerateFullDraft()}
                  aria-label={scoped ? "Generate selected sections" : "Generate complete draft"}
                >
                  {busy ? (
                    <Spinner />
                  ) : (
                    <Send className="size-4" aria-hidden />
                  )}
                </Button>
              </div>
            </div>
          </TabsContent>

          <TabsContent value="reference" className="flex min-h-0 flex-1 flex-col">
            <ScrollArea className="min-h-0 flex-1">
              <div className="flex flex-col gap-5 pb-2 pr-3">
                <div className="flex flex-col gap-3">
                  <SidebarGroupLabel className="h-auto px-0 uppercase tracking-wide">
                    Selected Program Outcomes
                  </SidebarGroupLabel>
                  {selectedProgramOutcomes.length > 0 ? (
                    <ProgramOutcomesReference
                      selectedOutcomes={selectedProgramOutcomes}
                    />
                  ) : (
                    <Empty className="min-h-0 flex-none border border-dashed border-sidebar-border bg-transparent py-6">
                      <EmptyDescription>
                        This draft has no program outcomes. Set program
                        outcomes when you create the syllabus.
                      </EmptyDescription>
                    </Empty>
                  )}
                </div>

                {canUseAi ? (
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