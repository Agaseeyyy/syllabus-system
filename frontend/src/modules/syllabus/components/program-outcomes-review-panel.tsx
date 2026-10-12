"use client";

import { useState, useTransition, useEffect } from "react";
import { AlertCircle, FileUp } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/shared/components/ui/button";
import { ProgramOutcomesStep } from "./create-syllabus/program-outcomes-step";
import { updateSyllabusProgramOutcomes, updateSyllabusSelections } from "@/modules/syllabus/actions/update-syllabus.action";
import { getSyllabusSelectionReview } from "../actions/get-syllabus-selection-review.action";
import { StandardChoiceFields } from "./create-syllabus/standard-choice-fields";
import type { ProgramOutcome } from "@/shared/types/template";

// Post-creation PO review shared by the import and revise-from-repository
// flows: the draft is created with matched POs pre-selected; the instructor
// adjusts before entering the workspace. Saving only fires when the selection
// actually differs from the pre-selected set.
export function ProgramOutcomesReviewPanel({
  syllabusId,
  contents,
  availableOutcomes,
  preselectedIds,
  hint,
  keepLabel = "Keep matched",
  onFinish,
}: {
  syllabusId: string;
  contents: Record<string, unknown>;
  availableOutcomes: ProgramOutcome[];
  preselectedIds: string[];
  hint: string;
  keepLabel?: string;
  onFinish: (syllabusId: string) => void;
}) {
  const [selectedIds, setSelectedIds] = useState<string[]>(preselectedIds);
  const [isSaving, startSaving] = useTransition();
  const [error, setError] = useState("");
  const [review, setReview] = useState<Awaited<ReturnType<typeof getSyllabusSelectionReview>> | null>(null);
  const [choices, setChoices] = useState<Record<string, string[]>>({});
  useEffect(() => {
    let active = true;
    void getSyllabusSelectionReview(syllabusId).then((result) => {
      if (!active) return;
      setReview(result);
      if (!result.ok) { setError(result.error); return; }
      if (result.context?.templateId) { setSelectedIds(result.selectedProgramOutcomeIds); setChoices(result.choiceSelections); }
    });
    return () => { active = false; };
  }, [syllabusId]);
  const managed = review?.ok && !!review.context?.templateId;
  const effectiveOutcomes = managed && review.ok ? review.context!.outcomes : availableOutcomes;

  const handleContinue = () => {
    if (managed && review?.ok) {
      startSaving(async () => {
        const result = await updateSyllabusSelections(syllabusId, review.contents, selectedIds, choices, review.context?.revision);
        if (!result.ok) { setError(result.error); toast.error(result.error); return; }
        onFinish(syllabusId);
      });
      return;
    }
    const unchanged =
      selectedIds.length === preselectedIds.length &&
      selectedIds.every((id) => preselectedIds.includes(id));
    if (unchanged) {
      onFinish(syllabusId);
      return;
    }
    startSaving(async () => {
      const selected = availableOutcomes
        .filter((o) => selectedIds.includes(o.id))
        .map((o) => ({
          id: o.id,
          text: o.text.replace(/^PO\s*\d+\s*:\s*/i, "").trim(),
        }));
      const result = await updateSyllabusProgramOutcomes(syllabusId, contents, selected);
      if (!result.ok) {
        const msg = result.error || "Could not save program outcomes.";
        setError(msg);
        toast.error(msg);
        return;
      }
      toast.success("Program outcomes saved.");
      onFinish(syllabusId);
    });
  };

  return (
    <div className="space-y-3 py-2">
      <ProgramOutcomesStep
        availableOutcomes={effectiveOutcomes}
        selectedOutcomeIds={selectedIds}
        onSelectedOutcomeIdsChange={setSelectedIds}
      />
      {managed && review.ok && <StandardChoiceFields catalogs={review.context!.choiceCatalogs} selections={choices} onChange={(fieldName, ids) => setChoices((current) => ({ ...current, [fieldName]: ids }))} disabled={isSaving} />}
      <p className="text-xs text-muted-foreground">{hint} Removing an outcome removes its authored row cells.</p>
      {error ? (
        <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-2.5 text-xs text-destructive flex items-center gap-2">
          <AlertCircle className="size-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}
      <div className="flex items-center justify-end gap-2 pt-1">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onFinish(syllabusId)}
          disabled={isSaving}
        >
          {keepLabel}
        </Button>
        <Button
          type="button"
          size="sm"
          onClick={handleContinue}
          disabled={isSaving || !review || selectedIds.length === 0}
        >
          <FileUp className="h-4 w-4" />
          Continue to Syllabus
        </Button>
      </div>
    </div>
  );
}
