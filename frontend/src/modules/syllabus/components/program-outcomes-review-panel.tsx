"use client";

import { useState, useTransition } from "react";
import { AlertCircle, FileUp } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/shared/components/ui/button";
import { ProgramOutcomesStep } from "./create-syllabus/program-outcomes-step";
import { updateSyllabusProgramOutcomes } from "@/modules/syllabus/actions/update-syllabus.action";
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

  const handleContinue = () => {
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
        availableOutcomes={availableOutcomes}
        selectedOutcomeIds={selectedIds}
        onSelectedOutcomeIdsChange={setSelectedIds}
      />
      <p className="text-xs text-muted-foreground">{hint}</p>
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
          disabled={isSaving || selectedIds.length === 0}
        >
          <FileUp className="h-4 w-4" />
          Continue to Syllabus
        </Button>
      </div>
    </div>
  );
}
