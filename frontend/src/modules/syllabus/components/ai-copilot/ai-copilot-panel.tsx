"use client";

import { useMemo, useState } from "react";
import { BotIcon, X } from "lucide-react";

import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Empty, EmptyDescription } from "@/shared/components/ui/empty";
import { ScrollArea } from "@/shared/components/ui/scroll-area";
import { Separator } from "@/shared/components/ui/separator";
import { SidebarGroupLabel } from "@/shared/components/ui/sidebar";
import { Spinner } from "@/shared/components/ui/spinner";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/shared/components/ui/tabs";

import { inferCopilotContext } from "@/modules/syllabus/utils/ai-copilot";
import { ProgramOutcomesReference } from "./program-outcomes-tab";
import { SuggestedBooksPanel } from "./suggested-books-panel";
import type { AICopilotPanelProps } from "@/modules/syllabus/types/ai";

const QUICK_PROMPTS: Record<string, string[]> = {
  framework: [
    "Emphasize outcomes aligned to PO3",
    "Simplify outcome language for clarity",
    "Add measurable action verbs to each CO",
  ],
  tlm: [
    "Balance onsite and offsite activities",
    "Add variety to teaching methods",
    "Ensure every week maps to a CO",
  ],
  requirements: [
    "Generate assessments aligned to COs",
    "Add rubric criteria for each requirement",
    "Balance formative and summative items",
  ],
  resources: [
    "Suggest recent textbooks for this course",
    "Add more locally available references",
    "Update to latest edition publications",
  ],
  unsupported: [
    "Generate a complete OBE syllabus draft",
    "Align all sections to the selected POs",
    "Improve tone and academic phrasing",
  ],
};

export function AICopilotPanel({
  activeSection,
  selectedProgramOutcomes,
  fullDraftInstruction,
  onFullDraftInstructionChange,
  isGeneratingFull,
  isInlineSectionGenerating,
  pendingSectionCount,
  onGenerateFullDraft,
  onAcceptAllPending,
  fullDraftReviewBannerCount,
  onDismissFullDraftBanner,
  onReviewSuggestions,

  suggestedBooks = [],
  isSuggestingBooks = false,
  suggestBooksError = null,
  bookQuery = "",
  onBookQueryChange,
  onSearchBooks,
  onAddBookToReferences,
}: AICopilotPanelProps) {
  const [tab, setTab] = useState<"assist" | "reference">("assist");
  const context = useMemo(
    () => inferCopilotContext(activeSection),
    [activeSection],
  );
  const quickPrompts = QUICK_PROMPTS[context] ?? QUICK_PROMPTS.unsupported;
  const canUseAi = selectedProgramOutcomes.length > 0;
  const fullDraftBusy = isGeneratingFull || isInlineSectionGenerating;
  const showReviewStrip =
    fullDraftReviewBannerCount !== null && fullDraftReviewBannerCount > 0;
  const showDismissedPending = !showReviewStrip && pendingSectionCount > 0;

  function handleQuickPrompt(prompt: string) {
    const next = fullDraftInstruction
      ? `${fullDraftInstruction.trim()}\n${prompt}`
      : prompt;
    onFullDraftInstructionChange(next);
  }

  return (
    <div className="flex h-full min-h-0 w-full flex-col bg-sidebar text-sidebar-foreground">
      <header className="flex shrink-0 flex-col gap-1.5 px-4 pb-3 pt-4">
        <div className="flex items-center justify-between gap-3">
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

      <Separator />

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
            {showReviewStrip ? (
              <div className="mb-2 flex flex-col gap-2 rounded-lg border border-primary/35 bg-primary/10 px-3 py-2.5">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-medium text-foreground">
                    {fullDraftReviewBannerCount} section suggestion
                    {fullDraftReviewBannerCount === 1 ? "" : "s"} ready
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="ml-auto size-6 text-muted-foreground"
                    onClick={onDismissFullDraftBanner}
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
                    Review in sections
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

            <ScrollArea className="min-h-0 flex-1">
              <div className="flex flex-col gap-4 pb-4 pr-3">
                <p className="text-muted-foreground text-xs leading-relaxed">
                  Generate suggestions for the entire syllabus at once. Nothing
                  applies until you accept each section inline.
                </p>

                <div className="flex flex-wrap gap-1.5">
                  {quickPrompts.map((prompt) => (
                    <Button
                      key={prompt}
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-auto px-2 py-1 text-xs font-normal"
                      disabled={!canUseAi || fullDraftBusy}
                      onClick={() => handleQuickPrompt(prompt)}
                    >
                      {prompt}
                    </Button>
                  ))}
                </div>

                {!canUseAi ? (
                  <p className="text-muted-foreground text-xs">
                    Select at least one program outcome to enable AI
                    generation.
                  </p>
                ) : isInlineSectionGenerating ? (
                  <p className="text-muted-foreground text-xs">
                    Finish the in-progress section regeneration first.
                  </p>
                ) : null}

                {showDismissedPending ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 text-xs"
                    onClick={() => onAcceptAllPending()}
                  >
                    Accept all pending ({pendingSectionCount})
                  </Button>
                ) : null}
              </div>
            </ScrollArea>

            <div className="shrink-0 border-t pt-2.5">
              <textarea
                value={fullDraftInstruction}
                rows={4}
                disabled={!canUseAi || isGeneratingFull}
                placeholder="Instructions for the entire syllabus…"
                className="w-full resize-none rounded-lg bg-transparent px-0 py-1.5 text-sm text-foreground placeholder:text-muted-foreground/60 !outline-none disabled:opacity-50"
                style={{ outline: "none" }}
                onChange={(e) =>
                  onFullDraftInstructionChange(e.target.value)
                }
              />
              <div className="flex justify-end pt-1">
                <Button
                  type="button"
                  size="sm"
                  className="h-7 px-3 text-xs"
                  disabled={!canUseAi || fullDraftBusy}
                  onClick={() => void onGenerateFullDraft()}
                >
                  {isGeneratingFull ? (
                    <>
                      <Spinner data-icon="inline-start" />
                      Generating…
                    </>
                  ) : (
                    "Generate full draft"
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
                        No program outcomes on this draft. They are set when the
                        syllabus is created.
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
