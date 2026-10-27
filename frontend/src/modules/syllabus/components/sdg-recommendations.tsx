"use client";

import { BotIcon } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { Alert, AlertDescription } from "@/shared/components/ui/alert";
import { Spinner } from "@/shared/components/ui/spinner";
import { useSdgRecommendations, type SdgSuggestionResult } from "../hooks/use-sdg-recommendations";

export function SdgRecommendations({ options, selectedIds, evidenceKey, hasEvidence, disabled, request, onSelect, review = false }: {
  options: { id: string; label: string; archived?: boolean }[];
  selectedIds: string[];
  evidenceKey: string;
  hasEvidence: boolean;
  disabled: boolean;
  request: () => Promise<SdgSuggestionResult>;
  onSelect: (ids: string[]) => void;
  review?: boolean;
}) {
  const state = useSdgRecommendations({ evidenceKey, hasEvidence, selectedCount: selectedIds.length, disabled, request });
  const suggestions = state.suggestions.filter(suggestion => options.some(option => option.id === suggestion.id && !option.archived));
  return (
    <section className="flex flex-col gap-3" aria-label="Suggested course SDGs" aria-busy={state.pending}>
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-medium">Suggested course SDGs</h3>
        <Button type="button" variant="outline" size="sm" disabled={disabled || state.pending || !hasEvidence} onClick={() => void state.suggest()}>
          {state.pending ? <Spinner data-icon="inline-start" /> : <BotIcon data-icon="inline-start" aria-hidden />}
          {state.pending ? "Suggesting…" : "Suggest course SDGs"}
        </Button>
      </div>
      <div aria-live="polite" className="flex flex-col gap-3">
        {!hasEvidence && <p className="text-xs text-muted-foreground">Add a course description or topic content for SAM recommendations, or select SDGs manually.</p>}
        {state.outdated && <p className="text-xs text-muted-foreground">Course content changed. Request new suggestions before using them.</p>}
        {state.error && <Alert variant="destructive"><AlertDescription>{state.error} You can also select SDGs manually.</AlertDescription></Alert>}
        {suggestions.map(suggestion => <div key={suggestion.id} className="flex flex-col gap-1">
          <p className="text-sm font-medium">{options.find(option => option.id === suggestion.id)?.label}</p>
          <p className="text-xs text-muted-foreground">{suggestion.reason}</p>
          {!review && <Button type="button" variant="outline" size="sm" disabled={disabled || selectedIds.includes(suggestion.id)} onClick={() => onSelect([...selectedIds, suggestion.id])}>
            {selectedIds.includes(suggestion.id) ? "Selected" : "Add this SDG"}
          </Button>}
        </div>)}
        {review && suggestions.length > 0 && <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={() => onSelect(suggestions.map(suggestion => suggestion.id))}>Review suggested SDGs</Button>}
        {!state.pending && !state.error && state.attempted && !suggestions.length && <p className="text-xs text-muted-foreground">SAM found no supported suggestions. Add more content or select SDGs manually.</p>}
      </div>
    </section>
  );
}
