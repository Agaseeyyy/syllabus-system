import { Sparkles } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldSet,
  FieldTitle,
} from "@/components/ui/field";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { PROGRAM_OUTCOMES } from "./data";
import type { ProgramOutcome } from "./types";

type ProgramOutcomesTabProps = {
  selectedOutcomeIds: string[];
  selectedOutcomes: ProgramOutcome[];
  hasPendingSelection: boolean;
  onToggleOutcome: (outcomeId: string) => void;
  onGenerateSuggestions: () => void;
};

export function ProgramOutcomesTab({
  selectedOutcomeIds,
  selectedOutcomes,
  hasPendingSelection,
  onToggleOutcome,
  onGenerateSuggestions,
}: ProgramOutcomesTabProps) {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <ScrollArea className="min-h-0 flex-1">
        <FieldSet className="p-3">
          <FieldGroup data-slot="checkbox-group">
            {PROGRAM_OUTCOMES.map((outcome) => (
              <FieldLabel key={outcome.id} htmlFor={`copilot-${outcome.id}`}>
                <Field orientation="horizontal">
                  <Checkbox
                    id={`copilot-${outcome.id}`}
                    checked={selectedOutcomeIds.includes(outcome.id)}
                    onCheckedChange={() => onToggleOutcome(outcome.id)}
                  />
                  <FieldContent>
                    <FieldTitle>
                      {outcome.id} · {outcome.label}
                    </FieldTitle>
                    <FieldDescription>{outcome.description}</FieldDescription>
                  </FieldContent>
                </Field>
              </FieldLabel>
            ))}
          </FieldGroup>
        </FieldSet>
      </ScrollArea>

      <Separator />
      <div className="flex flex-col gap-2 p-3">
        <div className="flex flex-wrap gap-1">
          {selectedOutcomes.map((outcome) => (
            <Badge key={outcome.id} variant="secondary">
              {outcome.id}
            </Badge>
          ))}
        </div>
        <Button
          type="button"
          onClick={onGenerateSuggestions}
          disabled={selectedOutcomeIds.length === 0 || !hasPendingSelection}
        >
          <Sparkles data-icon="inline-start" />
          Generate suggestions
        </Button>
      </div>
    </div>
  );
}
