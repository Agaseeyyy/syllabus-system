import { Badge } from "@/components/ui/badge";
import { Empty, EmptyDescription } from "@/components/ui/empty";
import { ScrollArea } from "@/components/ui/scroll-area";
import { SuggestionCard } from "./suggestion-card";
import type { Suggestion } from "./types";

type SuggestionsTabProps = {
  title: string;
  contextIsFramework: boolean;
  submittedOutcomeCount: number;
  suggestions: Suggestion[];
  acceptedIds: string[];
  onAccept: (suggestionId: string) => void;
  onCopy: (text: string) => void;
};

export function SuggestionsTab({
  title,
  contextIsFramework,
  submittedOutcomeCount,
  suggestions,
  acceptedIds,
  onAccept,
  onCopy,
}: SuggestionsTabProps) {
  return (
    <ScrollArea className="h-full">
      <div className="flex flex-col gap-2 p-3">
        <div className="flex items-center justify-between gap-2 px-1">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            {title}
          </p>
          {contextIsFramework ? (
            <Badge variant="secondary">
              {submittedOutcomeCount} PO selected
            </Badge>
          ) : null}
        </div>

        {suggestions.length > 0 ? (
          suggestions.map((suggestion) => (
            <SuggestionCard
              key={suggestion.id}
              suggestion={suggestion}
              accepted={acceptedIds.includes(suggestion.id)}
              onAccept={() => onAccept(suggestion.id)}
              onCopy={() => onCopy(suggestion.body)}
            />
          ))
        ) : (
          <Empty className="min-h-32">
            <EmptyDescription>
              Open Curriculum Framework, TLM, or Course Requirements to preview
              matching suggestions.
            </EmptyDescription>
          </Empty>
        )}
      </div>
    </ScrollArea>
  );
}
