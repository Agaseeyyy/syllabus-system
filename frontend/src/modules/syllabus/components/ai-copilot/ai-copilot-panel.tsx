"use client";

import { useState } from "react";
import { BotIcon, X } from "lucide-react";

import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Empty, EmptyDescription } from "@/shared/components/ui/empty";
import { ScrollArea } from "@/shared/components/ui/scroll-area";
import { Separator } from "@/shared/components/ui/separator";
import { SidebarGroupLabel } from "@/shared/components/ui/sidebar";
import { Spinner } from "@/shared/components/ui/spinner";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/shared/components/ui/tabs";
import { Textarea } from "@/shared/components/ui/textarea";

import { ProgramOutcomesReference } from "./program-outcomes-tab";
import { SuggestedBooksPanel } from "./suggested-books-panel";
import type { AICopilotPanelProps } from "@/modules/syllabus/types/ai";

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
  const canUseAi = selectedProgramOutcomes.length > 0;
  const fullDraftBusy = isGeneratingFull || isInlineSectionGenerating;
  const showReviewStrip =
    fullDraftReviewBannerCount !== null && fullDraftReviewBannerCount > 0;
  const showDismissedPending = !showReviewStrip && pendingSectionCount > 0;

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
              <div className="mb-3 flex flex-col gap-2 rounded-lg border border-primary/35 bg-primary/10 px-3 py-2.5">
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
              <div className="flex flex-col gap-5 pb-2 pr-3">
                <div className="flex flex-col gap-2">
                  <SidebarGroupLabel className="h-auto px-0 uppercase tracking-wide">
                    Full Syllabus Draft
                  </SidebarGroupLabel>
                  <div className="flex flex-col gap-2 rounded-xl border bg-card/40 p-2 transition-colors focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50">
                    <Textarea
                      value={fullDraftInstruction}
                      rows={3}
                      disabled={!canUseAi || isGeneratingFull}
                      placeholder="Instructions for the entire syllabus (tone, emphasis, constraints...)"
                      className="min-h-14 max-h-32 max-w-prose resize-none scroll-auto border-0 bg-transparent p-2 shadow-none focus-visible:border-0 focus-visible:ring-0 dark:bg-transparent dark:disabled:bg-transparent"
                      onChange={(e) =>
                        onFullDraftInstructionChange(e.target.value)
                      }
                    />
                    <div className="flex items-center justify-end border-t px-1 pt-2">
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
                  {!canUseAi ? (
                    <p className="text-center text-muted-foreground text-xs">
                      Select at least one program outcome to enable AI
                      generation.
                    </p>
                  ) : isInlineSectionGenerating ? (
                    <p className="text-center text-muted-foreground text-xs">
                      Finish the in-progress section regeneration first.
                    </p>
                  ) : null}
                </div>
              </div>
            </ScrollArea>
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
