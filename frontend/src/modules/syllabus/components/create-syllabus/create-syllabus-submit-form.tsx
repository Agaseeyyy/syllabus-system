import { SquarePen } from "lucide-react";

import { Button } from "@/shared/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/shared/components/ui/tooltip";
import type { ProgramOutcome } from "@/shared/types/template";

type CreateSyllabusSubmitFormProps = {
  action: (payload: FormData) => void;
  courseId: string;
  templateId: string;
  curriculumId?: string;
  selectedProgramOutcomes: ProgramOutcome[];
  disabled: boolean;
  selectedProgramOutcomeIds?: string[];
  choiceSelections?: Record<string, string[]>;
  courseDescription?: string;
};

export function CreateSyllabusSubmitForm({
  action,
  courseId,
  templateId,
  curriculumId,
  selectedProgramOutcomes,
  disabled,
  selectedProgramOutcomeIds,
  choiceSelections,
  courseDescription,
}: CreateSyllabusSubmitFormProps) {
  return (
    <form action={action}>
      {courseDescription !== undefined && <input type="hidden" name="courseDescription" value={courseDescription} />}
      <input type="hidden" name="courseId" value={courseId} />
      <input type="hidden" name="templateId" value={templateId} />
      <input type="hidden" name="curriculumId" value={curriculumId ?? ""} />
      {selectedProgramOutcomeIds && <input type="hidden" name="selectedProgramOutcomeIds" value={JSON.stringify(selectedProgramOutcomeIds)} />}
      {choiceSelections && <input type="hidden" name="choiceSelections" value={JSON.stringify(choiceSelections)} />}
      <input
        type="hidden"
        name="selectedProgramOutcomes"
        value={JSON.stringify(selectedProgramOutcomes)}
      />
      {disabled ? (
        <Tooltip>
          <TooltipTrigger asChild>
            <span className="inline-flex">
              <Button type="submit" disabled>
                <SquarePen data-icon="inline-start" className="size-3.5 sm:size-4" />
                Create Draft
              </Button>
            </span>
          </TooltipTrigger>
          <TooltipContent side="top" sideOffset={6}>
            Select the required program outcomes and at least one course SDG to create the draft.
          </TooltipContent>
        </Tooltip>
      ) : (
        <Button type="submit">
          <SquarePen data-icon="inline-start" className="size-3.5 sm:size-4" />
          Create Draft
        </Button>
      )}
    </form>
  );
}
