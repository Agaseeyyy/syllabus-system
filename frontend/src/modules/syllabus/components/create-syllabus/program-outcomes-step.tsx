"use client";

import { cn } from "@/shared/lib/utils";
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
import type { ProgramOutcome } from "@/modules/templates/types/template";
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
      icon={<Target className="size-5" />}
      title="Select Program Outcomes"
      description="Choose the program outcomes for this syllabus."
      className="flex h-full min-h-0 flex-col border-border shadow-sm"
      contentClassName="flex min-h-0 flex-1 flex-col gap-0 p-0"
    >
      <div className="sticky top-0 z-10 shrink-0 border-b border-border bg-card px-4 py-3 shadow-[0_1px_0_0_hsl(var(--border))]">
        <p className="text-sm font-semibold text-foreground">
          {selectedOutcomeIds.length} outcome
          {selectedOutcomeIds.length === 1 ? "" : "s"} selected
        </p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Select at least one to continue.
        </p>
      </div>
      <ScrollArea className="min-h-0 flex-1">
        <FieldSet className="p-4 pt-3">
          <FieldGroup data-slot="checkbox-group">
            {availableOutcomes.map((outcome, index) => {
              const checked = selectedOutcomeIds.includes(outcome.id);
              return (
                <FieldLabel
                  key={outcome.id}
                  htmlFor={`create-${outcome.id}`}
                  className={cn(
                    "rounded-lg border border-transparent p-2 transition-colors hover:bg-muted/40",
                    checked &&
                      "border-primary/40 bg-primary/8 shadow-sm hover:bg-primary/10",
                  )}
                >
                  <Field orientation="horizontal">
                    <Checkbox
                      id={`create-${outcome.id}`}
                      checked={checked}
                      onCheckedChange={() => toggleOutcome(outcome.id)}
                    />
                    <FieldContent>
                      <FieldTitle>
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
    </WizardStepCard>
  );
}
