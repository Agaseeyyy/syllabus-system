import { SquarePen } from "lucide-react";

import { Button } from "@/shared/components/ui/button";
import type { ProgramOutcome } from "@/shared/lib/program-outcomes";
import type { SemesterValue } from "@/modules/syllabus/types/wizard";

type CreateSyllabusSubmitFormProps = {
  action: (payload: FormData) => void;
  year: string;
  semester: SemesterValue;
  courseId: string;
  templateId: string;
  yearLevel: number;
  curriculumId?: string;
  selectedProgramOutcomes: ProgramOutcome[];
  disabled: boolean;
};

export function CreateSyllabusSubmitForm({
  action,
  year,
  semester,
  courseId,
  templateId,
  yearLevel,
  curriculumId,
  selectedProgramOutcomes,
  disabled,
}: CreateSyllabusSubmitFormProps) {
  return (
    <form action={action}>
      <input type="hidden" name="academicYear" value={year} />
      <input type="hidden" name="semester" value={semester} />
      <input type="hidden" name="courseId" value={courseId} />
      <input type="hidden" name="templateId" value={templateId} />
      <input type="hidden" name="yearLevel" value={yearLevel} />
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
