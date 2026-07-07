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
import { PROGRAM_OUTCOMES } from "@/shared/lib/program-outcomes";
import { WizardStepCard } from "./wizard-step-card";

type ProgramOutcomesStepProps = {
  selectedOutcomeIds: string[];
  onSelectedOutcomeIdsChange: (ids: string[]) => void;
};

export function ProgramOutcomesStep({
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
      description="Choose the fixed program outcomes AI should align with for this syllabus."
      className="flex h-full min-h-0 flex-col border-border shadow-sm"
      contentClassName="flex min-h-0 flex-1 flex-col gap-0 p-0"
    >
      <div className="sticky top-0 z-10 shrink-0 border-b border-border bg-card px-4 py-3 shadow-[0_1px_0_0_hsl(var(--border))]">
        <p className="text-sm font-semibold text-foreground">
          {selectedOutcomeIds.length} outcome
          {selectedOutcomeIds.length === 1 ? "" : "s"} selected
        </p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Select at least one to enable AI-assisted drafting.
        </p>
      </div>
      <ScrollArea className="min-h-0 flex-1">
        <FieldSet className="p-4 pt-3">
          <FieldGroup data-slot="checkbox-group">
            {PROGRAM_OUTCOMES.map((outcome) => {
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
                        {outcome.id} · {outcome.label}
                      </FieldTitle>
                      <FieldDescription>{outcome.description}</FieldDescription>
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
