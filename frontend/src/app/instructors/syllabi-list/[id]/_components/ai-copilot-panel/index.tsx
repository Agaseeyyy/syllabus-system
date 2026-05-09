"use client";

import { useMemo, useState } from "react";
import { Sparkles } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs";
import { CONTEXT_COPY, PROGRAM_OUTCOMES } from "./data";
import { getSuggestions, inferCopilotContext } from "./helpers";
import { ProgramOutcomesTab } from "./program-outcomes-tab";
import { PromptComposer } from "./prompt-composer";
import { SuggestionsTab } from "./suggestions-tab";
import type { AICopilotPanelProps } from "./types";

export function AICopilotPanel({ activeSection }: AICopilotPanelProps) {
  const context = useMemo(
    () => inferCopilotContext(activeSection),
    [activeSection],
  );
  const [selectedOutcomeIds, setSelectedOutcomeIds] = useState(["PO3", "PO4"]);
  const [submittedOutcomeIds, setSubmittedOutcomeIds] = useState([
    "PO3",
    "PO4",
  ]);
  const [acceptedIds, setAcceptedIds] = useState<string[]>([]);
  const [prompt, setPrompt] = useState("");
  const copy = CONTEXT_COPY[context];
  const selectedOutcomes = PROGRAM_OUTCOMES.filter((outcome) =>
    selectedOutcomeIds.includes(outcome.id),
  );
  const suggestions = useMemo(
    () => getSuggestions(context, submittedOutcomeIds),
    [context, submittedOutcomeIds],
  );
  const hasPendingOutcomeSelection =
    selectedOutcomeIds.slice().sort().join(",") !==
    submittedOutcomeIds.slice().sort().join(",");

  function toggleOutcome(outcomeId: string) {
    setSelectedOutcomeIds((current) =>
      current.includes(outcomeId)
        ? current.filter((id) => id !== outcomeId)
        : [...current, outcomeId],
    );
  }

  function acceptSuggestion(suggestionId: string) {
    setAcceptedIds((current) =>
      current.includes(suggestionId) ? current : [...current, suggestionId],
    );
    toast.success("Suggestion marked for review");
  }

  async function copySuggestion(text: string) {
    await navigator.clipboard.writeText(text);
    toast.success("Suggestion copied");
  }

  function sendPrompt() {
    if (!prompt.trim()) return;
    toast.info("Mock prompt captured");
    setPrompt("");
  }

  function generateSuggestions() {
    if (selectedOutcomeIds.length === 0) {
      toast.error("Select at least one program outcome");
      return;
    }

    setSubmittedOutcomeIds(selectedOutcomeIds);
    setAcceptedIds([]);
    toast.success("Suggestions generated from selected outcomes");
  }

  return (
    <aside className="hidden h-full w-96 shrink-0 flex-col border-l bg-sidebar text-sidebar-foreground xl:flex">
      <header className="flex flex-col gap-2 p-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="flex min-w-0 items-center gap-2 text-sm font-semibold">
            <Sparkles data-icon="inline-start" />
            <span className="truncate">Syllabus Assistant</span>
          </h2>
          <Badge variant="outline" className="max-w-32 truncate">
            {activeSection?.label ?? "Idle"}
          </Badge>
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">
          {copy.description}
        </p>
      </header>
      <Separator />

      <Tabs defaultValue="suggestions" className="min-h-0 flex-1 gap-0">
        <div className="p-3">
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="suggestions">Suggestions</TabsTrigger>
            <TabsTrigger value="outcomes" disabled={context !== "framework"}>
              Program Outcomes
            </TabsTrigger>
          </TabsList>
        </div>
        <Separator />

        <TabsContent
          value="suggestions"
          className="min-h-0 data-[state=inactive]:hidden"
        >
          <SuggestionsTab
            title={copy.title}
            contextIsFramework={context === "framework"}
            submittedOutcomeCount={submittedOutcomeIds.length}
            suggestions={suggestions}
            acceptedIds={acceptedIds}
            onAccept={acceptSuggestion}
            onCopy={copySuggestion}
          />
        </TabsContent>

        <TabsContent
          value="outcomes"
          className="min-h-0 data-[state=inactive]:hidden"
        >
          <ProgramOutcomesTab
            selectedOutcomeIds={selectedOutcomeIds}
            selectedOutcomes={selectedOutcomes}
            hasPendingSelection={hasPendingOutcomeSelection}
            onToggleOutcome={toggleOutcome}
            onGenerateSuggestions={generateSuggestions}
          />
        </TabsContent>
      </Tabs>

      <PromptComposer
        prompt={prompt}
        showReset={acceptedIds.length > 0}
        onPromptChange={setPrompt}
        onResetReviews={() => setAcceptedIds([])}
        onSendPrompt={sendPrompt}
      />
    </aside>
  );
}
