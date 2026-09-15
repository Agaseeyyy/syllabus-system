"use client";

import { cn } from "@/shared/utils/utils";
import { Target } from "lucide-react";

import { Checkbox } from "@/shared/components/ui/checkbox";
import { ScrollArea } from "@/shared/components/ui/scroll-area";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldSet,
  FieldTitle,
} from "@/shared/components/ui/field";
import type { ProgramOutcome } from "@/shared/types/template";
import { WizardStepCard } from "./wizard-step-card";

type ProgramOutcomesStepProps = {
  availableOutcomes: ProgramOutcome[];
  selectedOutcomeIds: string[];
  onSelectedOutcomeIdsChange: (ids: string[]) => void;
};

export function ProgramOutcomesStep({
  availableOutcomes,
  selectedOutcomeIds,
  onSelectedOutcomeIdsChange,
}: ProgramOutcomesStepProps) {
  function toggleOutcome(outcomeId: string) {
    onSelectedOutcomeIdsChange(
      selectedOutcomeIds.includes(outcomeId)
        ? selectedOutcomeIds.filter((id) => id !== outcomeId)
        : [...selectedOutcomeIds, outcomeId],
    );
  }

  return (
    <WizardStepCard
      icon={<Target className="size-4 sm:size-5" />}
      title="Select Program Outcomes"
      description="Select the program outcomes for this syllabus."
      className="flex h-full min-h-0 flex-col border-border"
      contentClassName="flex min-h-0 flex-1 flex-col gap-0 p-0"
    >
      {availableOutcomes.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 px-4 sm:px-6 py-8 sm:py-10 text-center">
          <div className="rounded-2xl bg-muted/40 p-3 sm:p-4 border">
            <Target className="size-5 sm:size-6 text-muted-foreground/70" />
          </div>
          <div className="max-w-sm">
            <p className="text-xs sm:text-sm font-semibold text-foreground">
              No program outcomes found
            </p>
            <p className="text-[11px] sm:text-xs text-muted-foreground mt-1">
              This template has no program outcomes. Select a different
              template, or contact your program chair.
            </p>
          </div>
        </div>
      ) : (
        <>
          <div className="sticky top-0 z-10 shrink-0 border-b border-border bg-card px-3.5 sm:px-4 py-2 sm:py-2.5 shadow-[0_1px_0_0_hsl(var(--border))]">
            <p className="text-xs sm:text-sm font-semibold text-foreground">
              {selectedOutcomeIds.length} outcome
              {selectedOutcomeIds.length === 1 ? "" : "s"} selected
            </p>
            <p className="mt-0.5 text-[11px] sm:text-xs text-muted-foreground">
              Select at least one outcome to continue.
            </p>
          </div>
          <ScrollArea className="min-h-[160px] sm:min-h-0 flex-1">
            <FieldSet className="p-3 sm:p-4 pt-2 sm:pt-3">
              <FieldGroup data-slot="checkbox-group">
                {availableOutcomes.map((outcome, index) => {
                  const checked = selectedOutcomeIds.includes(outcome.id);
                  return (
                    <FieldLabel
                      key={outcome.id}
                      htmlFor={`create-${outcome.id}`}
                      className={cn(
                        "rounded-lg border border-transparent p-2 sm:p-2.5 transition-colors hover:bg-muted/40 cursor-pointer",
                        checked &&
                          "border-primary/40 bg-primary/8 shadow-sm hover:bg-primary/10",
                      )}
                    >
                      <Field orientation="horizontal" className="gap-2.5 sm:gap-3">
                        <Checkbox
                          id={`create-${outcome.id}`}
                          checked={checked}
                          onCheckedChange={() => toggleOutcome(outcome.id)}
                          className="shrink-0"
                        />
                        <FieldContent>
                          <FieldTitle className="text-xs sm:text-sm leading-relaxed">
                            PO{index + 1} · {outcome.text}
                          </FieldTitle>
                        </FieldContent>
                      </Field>
                    </FieldLabel>
                  );
                })}
              </FieldGroup>
            </FieldSet>
          </ScrollArea>
        </>
      )}
    </WizardStepCard>
  );
}
