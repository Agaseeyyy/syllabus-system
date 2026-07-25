import { SquarePen } from "lucide-react";

import { Button } from "@/shared/components/ui/button";
import type { ProgramOutcome } from "@/modules/templates/types/template";

type CreateSyllabusSubmitFormProps = {
  action: (payload: FormData) => void;
  courseId: string;
  templateId: string;
  curriculumId?: string;
  selectedProgramOutcomes: ProgramOutcome[];
  disabled: boolean;
};

export function CreateSyllabusSubmitForm({
  action,
  courseId,
  templateId,
  curriculumId,
  selectedProgramOutcomes,
  disabled,
}: CreateSyllabusSubmitFormProps) {
  return (
    <form action={action}>
      <input type="hidden" name="courseId" value={courseId} />
      <input type="hidden" name="templateId" value={templateId} />
      <input type="hidden" name="curriculumId" value={curriculumId ?? ""} />
      <input
        type="hidden"
        name="selectedProgramOutcomes"
        value={JSON.stringify(selectedProgramOutcomes)}
      />
      <Button type="submit" disabled={disabled}>
        <SquarePen data-icon="inline-start" className="size-4" />
        Create Draft Workspace
      </Button>
    </form>
  );
}
