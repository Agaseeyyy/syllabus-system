import { ChevronDown } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/shared/components/ui/alert";
import { Badge } from "@/shared/components/ui/badge";
import { Separator } from "@/shared/components/ui/separator";
import type {
  CourseOption,
  CourseOutcomeCatalog,
  ProgramStandards,
} from "../types/standards";
import { CourseOutcomeStandardsEditor } from "./course-outcome-standards-editor";
import { ProgramStandardsEditor } from "./program-standards-editor";
import { ProgramStandardsWorkspace } from "./program-standards-workspace";

type ProgramRow = { id: string; name: string; standards: ProgramStandards };

type ProgramSignatoriesBlockProps = {
  programs: ProgramRow[];
  coursesByProgram: Record<string, CourseOption[]>;
  courseOutcomeCatalogs: CourseOutcomeCatalog[];
  courseOutcomeError?: string;
  canManageProgramChair: boolean;
  canManageProgramOutcomes: boolean;
  /**
   * `stack` renders program and course outcomes one after the other. The page
   * section uses it: a tab strip inside a tab panel is a third navigation
   * level, and its flex panel clips the longer course-outcome list.
   */
  layout?: "tabs" | "stack";
};

export function ProgramSignatoriesBlock({
  programs,
  coursesByProgram,
  courseOutcomeCatalogs,
  courseOutcomeError,
  canManageProgramChair,
  canManageProgramOutcomes,
  layout = "tabs",
}: ProgramSignatoriesBlockProps) {
  if (!programs.length) {
    return (
      <p className="text-sm text-muted-foreground">
        No program is assigned to this account. Ask an administrator to set the program
        assignment.
      </p>
    );
  }

  const error =
    courseOutcomeError && canManageProgramOutcomes ? (
      <Alert variant="destructive">
        <AlertTitle>Course outcomes unavailable</AlertTitle>
        <AlertDescription>{courseOutcomeError}</AlertDescription>
      </Alert>
    ) : null;

  return (
    <div className="flex flex-col gap-4">
      {error}
      {programs.map((program) => {
        const programCourseCatalogs = courseOutcomeCatalogs.filter(
          (catalog) => catalog.programId === program.id,
        );
        const courseCount = (coursesByProgram[program.id] ?? []).length;
        const programStandards = (
          <ProgramStandardsEditor
            key={`${program.id}-${program.standards.revision}`}
            name={program.name}
            standards={program.standards}
            canEditChair={canManageProgramChair}
            canEditOutcomes={canManageProgramOutcomes}
            showHeading={false}
          />
        );
        const courseOutcomes = canManageProgramOutcomes ? (
          <CourseOutcomeStandardsEditor
            key={`${program.id}-${programCourseCatalogs
              .map((catalog) => `${catalog.courseId}:${catalog.revision}`)
              .join("|")}`}
            programId={program.id}
            courses={coursesByProgram[program.id] ?? []}
            catalogs={programCourseCatalogs}
            canEdit
          />
        ) : null;

        if (layout === "stack") {
          return (
            <div key={program.id} className="flex flex-col gap-6">
              <div className="flex flex-col gap-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-base font-medium">Program outcomes</h3>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline">
                      {canManageProgramOutcomes
                        ? `Revision ${program.standards.revision}`
                        : "Chair signatory editable"}
                    </Badge>
                    <span className="text-xs text-muted-foreground">
                      {program.standards.outcomes.length} outcomes
                    </span>
                  </div>
                </div>
                {programStandards}
              </div>
              {courseOutcomes ? (
                <>
                  <Separator />
                  {courseOutcomes}
                </>
              ) : null}
            </div>
          );
        }

        return (
          <details
            key={program.id}
            className="group rounded-lg border bg-card open:shadow-sm"
          >
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-lg px-4 py-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset [&::-webkit-details-marker]:hidden">
              <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                <span className="font-medium">{program.name}</span>
                <Badge variant="outline">
                  {canManageProgramOutcomes
                    ? `Revision ${program.standards.revision}`
                    : "Chair signatory editable"}
                </Badge>
                <span className="text-xs text-muted-foreground">
                  {program.standards.outcomes.length} outcomes
                </span>
              </span>
              <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
            </summary>
            <Separator />
            <div className="px-4 py-4">
              <ProgramStandardsWorkspace
                programOutcomeCount={program.standards.outcomes.length}
                courseCount={courseCount}
                programStandards={programStandards}
                courseOutcomes={courseOutcomes ?? undefined}
              />
            </div>
          </details>
        );
      })}
    </div>
  );
}

