"use client";

import { Sparkles } from "lucide-react";
import { COURSE_SDG_SELECTION } from "@syllabus-system/shared";
import { Button } from "@/shared/components/ui/button";
import { Alert, AlertDescription } from "@/shared/components/ui/alert";
import type { SyllabusChoiceCatalog } from "../../types/syllabus";

export function CourseSdgSuggestions({ catalog, selected, onAccept, disabled, suggestions, error, pending, attempted, onSuggest }: {
  catalog: SyllabusChoiceCatalog;
  selected: string[];
  onAccept: (fieldName: string, ids: string[]) => void;
  disabled: boolean;
  suggestions: { id: string; reason: string }[];
  error?: string;
  pending: boolean;
  attempted: boolean;
  onSuggest: () => void;
}) {
  if (selected.length) return null;
  return (
    <section className="flex flex-col gap-3" aria-label="Suggested course SDGs">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-medium">Suggested course SDGs</h3>
        <Button type="button" variant="ghost" size="sm" disabled={pending || disabled} onClick={onSuggest}>
          <Sparkles data-icon="inline-start" />{pending ? "Suggesting…" : "Suggest"}
        </Button>
      </div>
      {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
      {suggestions.map(suggestion => (
        <div key={suggestion.id} className="flex flex-col gap-1">
          <p className="text-sm font-medium">{catalog.options.find(option => option.id === suggestion.id)?.label}</p>
          <p className="text-xs leading-relaxed text-muted-foreground">{suggestion.reason}</p>
        </div>
      ))}
      {suggestions.length > 0 && <Button type="button" variant="outline" size="sm" disabled={disabled}
        onClick={() => onAccept(COURSE_SDG_SELECTION, suggestions.map(suggestion => suggestion.id))}>Use suggested SDGs</Button>}
      {!pending && !error && attempted && suggestions.length === 0 &&
        <p className="text-xs text-muted-foreground">SAM found no supported suggestions. Add more course content or select SDGs manually.</p>}
      <p className="text-xs text-muted-foreground">Suggestions become course assignments when you accept and save Selections.</p>
    </section>
  );
}
