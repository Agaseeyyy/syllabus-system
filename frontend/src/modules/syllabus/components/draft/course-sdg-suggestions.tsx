"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useWatch, type UseFormReturn } from "react-hook-form";
import { BotIcon } from "lucide-react";
import { COURSE_SDG_IDS, readSdgIds, getTopicContentField } from "@syllabus-system/shared";
import { Button } from "@/shared/components/ui/button";
import { Alert, AlertDescription } from "@/shared/components/ui/alert";
import { Spinner } from "@/shared/components/ui/spinner";
import { requestSdgSuggestions } from "../../actions/sdg-suggestions.action";
import type { SyllabusDraft } from "../../types/syllabus";
import type { SyllabusDraftFormValues } from "../../types/wizard";

export function CourseSdgSuggestions({ syllabi, form, disabled, onReview }: {
  syllabi: SyllabusDraft;
  form: UseFormReturn<SyllabusDraftFormValues>;
  onReview: (ids: string[]) => void;
  disabled: boolean;
}) {
  const contents = useWatch({ control: form.control, name: "contents" });
  const catalog = syllabi.standardsContext?.choiceCatalogs.find(entry => entry.key === "sdg");
  const selected = readSdgIds(contents?.[COURSE_SDG_IDS]);
  const [suggestions, setSuggestions] = useState<{ id: string; reason: string }[]>([]);
  const [error, setError] = useState<string>();
  const [pending, startSuggestion] = useTransition();
  const [attempted, setAttempted] = useState(false);
  const resultRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (pending || (!suggestions.length && !error && !attempted)) return;
    const viewport = resultRef.current?.closest<HTMLElement>('[data-slot="scroll-area-viewport"]');
    if (viewport) viewport.scrollTop = viewport.scrollHeight;
  }, [pending, suggestions, error, attempted]);
  const automaticAttempt = useRef(false);
  const structure = syllabi.template.structure;
  const description = structure.variables?.find(field => field.binding === "course_description");
  const hasEvidence = Boolean(description && String(contents?.[description.name] ?? "").trim()) ||
    Boolean(structure.loops?.some(loop => {
      const field = getTopicContentField(loop);
      const rows = contents?.[loop.name];
      return field && Array.isArray(rows) && rows.some(row => String(row[field.name] ?? "").trim());
    }));
  function suggest() {
    setAttempted(true);
    startSuggestion(async () => {
      setError(undefined);
      setSuggestions([]);
      const result = await requestSdgSuggestions(syllabi.id, form.getValues("contents"));
      if (result.ok) setSuggestions(result.suggestions);
      else setError(result.error);
    });
  }
  useEffect(() => {
    if (!catalog || selected.length || disabled || !hasEvidence || automaticAttempt.current) return;
    automaticAttempt.current = true;
    suggest();
    // One automatic request while this panel is mounted; retry reads the current editor content.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Boolean(catalog), selected.length, disabled, hasEvidence]);
  if (!catalog || selected.length || disabled) return null;
  return (
    <section ref={resultRef} className="flex flex-col gap-3" aria-label="Suggested course SDGs" aria-busy={pending}>
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-medium">Suggested course SDGs</h3>
        <Button type="button" variant="outline" size="sm" disabled={pending || !hasEvidence} onClick={suggest}
          aria-label={pending ? "Suggesting course SDGs" : "Suggest course SDGs"}
          title={pending ? "Suggesting course SDGs" : "Suggest course SDGs"}>
          {pending ? <Spinner data-icon="inline-start" /> : <BotIcon data-icon="inline-start" aria-hidden />}
          {pending ? "Suggesting…" : "Suggest"}
        </Button>
      </div>
      {!hasEvidence && <p className="text-xs leading-relaxed text-muted-foreground">
        Add a course description or topic content so SAM can suggest relevant SDGs.
      </p>}
      {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
      {suggestions.map(suggestion => (
        <div key={suggestion.id} className="flex flex-col gap-1">
          <p className="text-sm font-medium">{catalog.options.find(option => option.id === suggestion.id)?.label}</p>
          <p className="text-xs leading-relaxed text-muted-foreground">{suggestion.reason}</p>
        </div>
      ))}
      {suggestions.length > 0 && <Button type="button" variant="outline" size="sm"
        onClick={() => onReview(suggestions.map(suggestion => suggestion.id))}>Review suggested SDGs</Button>}
      {!pending && !error && attempted && suggestions.length === 0 &&
        <p className="text-xs text-muted-foreground">SAM found no supported suggestions. Add more course content or select SDGs manually.</p>}
    </section>
  );
}
