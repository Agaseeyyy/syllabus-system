"use client";

import { useMemo } from "react";
import { BotIcon } from "lucide-react";

import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shared/components/ui/card";
import { Empty, EmptyDescription } from "@/shared/components/ui/empty";
import { ScrollArea } from "@/shared/components/ui/scroll-area";
import { Separator } from "@/shared/components/ui/separator";
import { SidebarGroupLabel } from "@/shared/components/ui/sidebar";
import { Spinner } from "@/shared/components/ui/spinner";
import { Textarea } from "@/shared/components/ui/textarea";

import { CONTEXT_COPY } from "@/modules/syllabus/lib/constants";
import { inferCopilotContext } from "@/modules/syllabus/utils/ai-copilot";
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

  // --- Chunk 4: Suggested books ---
  suggestedBooks = [],
  isSuggestingBooks = false,
  suggestBooksError = null,
  bookQuery = "",
  onBookQueryChange,
  onSearchBooks,
  onAddBookToReferences,
}: AICopilotPanelProps) {
  const context = useMemo(
    () => inferCopilotContext(activeSection),
    [activeSection],
  );
  const copy = CONTEXT_COPY[context];
  const canUseAi = selectedProgramOutcomes.length > 0;
  const fullDraftBusy = isGeneratingFull || isInlineSectionGenerating;

  async function handleGenerateFullDraft() {
    await onGenerateFullDraft();
  }

  return (
    <div className="flex h-full min-h-0 flex-col bg-sidebar text-sidebar-foreground">
      <header className="flex shrink-0 flex-col gap-2 px-4 pb-3 pt-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="flex min-w-0 items-center gap-2 truncate font-semibold">
            <BotIcon
              className="shrink-0 text-muted-foreground size-6"
              aria-hidden
            />
            <span className="truncate text-sm">SAM</span>
          </h2>
          <Badge variant="outline" className="shrink-0 text-xs whitespace-normal text-right">
            {activeSection?.label ?? "N/A"}
          </Badge>
        </div>
        <p className="text-muted-foreground text-sm">{copy.description}</p>
      </header>

      <Separator />

      <div className="flex min-h-0 flex-1 flex-col gap-2 px-4 pb-2 pt-4">
        <SidebarGroupLabel className="h-auto px-0 uppercase tracking-wide">
          Selected Program Outcomes (Reference)
        </SidebarGroupLabel>
        <ScrollArea className="min-h-0 flex-1">
          <div className="flex flex-col gap-3 pr-3 pb-2">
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
        </ScrollArea>
      </div>

      {fullDraftReviewBannerCount !== null && fullDraftReviewBannerCount > 0 ? (
        <>
          <div className="flex shrink-0 flex-col gap-3 px-4 py-3">
            <Card className="border-primary/35 bg-primary/10" size="sm">
              <CardHeader>
                <CardTitle>
                  {fullDraftReviewBannerCount} section suggestion
                  {fullDraftReviewBannerCount === 1 ? "" : "s"} ready
                </CardTitle>
                <CardDescription>
                  Review them in the section list or open each section to accept
                  individually.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-2 pt-0">
                <Button type="button" onClick={onReviewSuggestions}>
                  Review suggestions
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={pendingSectionCount === 0}
                  onClick={() => onAcceptAllPending()}
                >
                  Accept all
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  className="text-muted-foreground"
                  onClick={onDismissFullDraftBanner}
                >
                  Dismiss notice
                </Button>
              </CardContent>
            </Card>
          </div>
        </>
      ) : null}

      <section className="flex shrink-0 flex-col gap-4 px-4 pb-5 pt-4">
        <div className="flex flex-col gap-2">
          <SidebarGroupLabel className="h-auto px-0 uppercase tracking-wide">
            Full Syllabus Draft
          </SidebarGroupLabel>
          <p className="text-muted-foreground text-xs">
            Generates suggestions for many sections at once. Nothing applies
            until you accept each section inline (or use Accept all below).
          </p>
        </div>

        <Textarea
          value={fullDraftInstruction}
          rows={4}
          disabled={!canUseAi || isGeneratingFull}
          placeholder="Instructions for the entire syllabus (tone, emphasis, constraints...)"
          className="max-h-32 max-w-prose resize-none scroll-auto"
          onChange={(e) => onFullDraftInstructionChange(e.target.value)}
        />

        <Button
          type="button"
          className="w-full"
          disabled={!canUseAi || fullDraftBusy}
          onClick={() => void handleGenerateFullDraft()}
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

        {fullDraftReviewBannerCount === null ||
        fullDraftReviewBannerCount === 0 ? (
          <div className="flex justify-center">
            <Button
              type="button"
              variant="ghost"
              className="h-auto"
              disabled={pendingSectionCount === 0}
              onClick={() => onAcceptAllPending()}
            >
              Accept all pending ({pendingSectionCount})
            </Button>
          </div>
        ) : null}

        {!canUseAi ? (
          <p className="text-center text-muted-foreground">
            Select at least one program outcome on this syllabus to enable AI
            generation.
          </p>
        ) : isInlineSectionGenerating ? (
          <p className="text-center text-muted-foreground">
            Finish the in-progress section regeneration before running a full
            draft.
          </p>
        ) : null}

        {/* --- Chunk 4: Suggested books panel --- */}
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
      </section>
    </div>
  );
}