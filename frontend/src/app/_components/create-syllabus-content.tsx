import { CalendarX2 } from "lucide-react";

import { CreateSyllabusWizard } from "@/modules/syllabus/components/create-syllabus/create-syllabus-wizard";
import type { Course } from "@/modules/syllabus/types/wizard";
import { getAssignedCoursesForCreation } from "@/modules/courses/data/get-assigned-courses-for-creation";
import { isGenericElectiveCourse } from "@/modules/courses/utils/elective";
import { getProgramPlans } from "@/modules/courses/data/get-program-plans";
import { getTemplates } from "@/modules/templates/data/get-templates";
import { getSettings } from "@/modules/settings/data/get-settings";
import { isSyllabusWindowOpen } from "@/modules/settings/utils/is-syllabus-window-open";
import { requireUser } from "@/shared/lib/auth/require-user";
import { ROLES } from "@/shared/constants/roles";
import { notFound } from "next/navigation";
import { getSyllabus } from "@/modules/syllabus/data/get-syllabus";
import { getSyllabusList } from "@/modules/syllabus/data/get-syllabus-list";
import { normalizeSemesterValue } from "@/modules/courses/lib/schemas";
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shared/components/ui/card";

/**
 * Body of both the instructor and program-chair create-syllabus routes. The two
 * pages are identical apart from their metadata, so the fetch orchestration and
 * wizard render live here once; each route keeps only its own `export const
 * metadata` and forwards the search-param preselections.
 */
export async function CreateSyllabusContent({
  courseId,
  programId,
  templateId,
  importedDraftId,
}: {
  courseId?: string;
  programId?: string;
  templateId?: string;
  importedDraftId?: string;
}) {
  // Templates and programPlans don't depend on the academic-year
  // setting, so their fetches start now and overlap with `getSettings` instead
  // of queueing behind it. Only the courses leg genuinely needs the semester.
  const templatesPromise = getTemplates();
  const programPlansPromise = getProgramPlans();

  const [settingsResult, session] = await Promise.all([
    getSettings(),
    requireUser(),
  ]);
  const importedDraft = importedDraftId ? await getSyllabus({ id: importedDraftId }) : undefined;
  if (importedDraft && (importedDraft.status !== "DRAFT" || !importedDraft.updatedAt ||
    !importedDraft.courseId || !importedDraft.programId || !Object.hasOwn(importedDraft.contents, "_importMeta"))) {
    notFound();
  }

  // Admins are exempt from the deadline, mirroring the backend bypass.
  if (
    settingsResult.ok &&
    !importedDraft &&
    session.user.role !== ROLES.ADMIN &&
    !isSyllabusWindowOpen(settingsResult.data)
  ) {
    const closedAt = new Intl.DateTimeFormat("en-US", {
      dateStyle: "long",
      timeStyle: "short",
    }).format(new Date(settingsResult.data.syllabusDeadlineAt as string));
    return (
      <Card className="mx-auto w-full max-w-xl">
        <CardHeader>
          <div className="flex items-center gap-2">
            <CalendarX2 className="size-5 shrink-0 text-muted-foreground" />
            <CardTitle>The syllabus window is closed</CardTitle>
          </div>
          <CardDescription>
            Syllabus creation for {settingsResult.data.academicYear}{" "}
            {settingsResult.data.semester} closed on {closedAt}. You can still
            open and edit your existing drafts, but neither new creation nor
            submission for review is possible until the deadline is moved.
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  // An unset academic year means the term was never configured, so nothing is filtered.
  const activeSemester =
    settingsResult.ok && settingsResult.data.academicYear
      ? settingsResult.data.semester
      : null;

  const [coursesResult, syllabusListResult, templatesResult, programPlansResult] =
    await Promise.all([
      getAssignedCoursesForCreation(activeSemester),
      getSyllabusList(true),
      templatesPromise,
      programPlansPromise,
    ]);

  const templates = templatesResult.ok ? templatesResult.data.templates : [];

  if (!templatesResult.ok) {
    console.error(
      "Failed to load templates for create-syllabus page:",
      templatesResult.error,
    );
  }

  const existingSyllabi = syllabusListResult.ok ? syllabusListResult.data : [];

  if (!syllabusListResult.ok) {
    console.error(
      "Failed to load existing syllabi for create-syllabus availability:",
      syllabusListResult.error,
    );
  }

  const academicYear = settingsResult.ok ? settingsResult.data.academicYear : "";
  const existingSyllabusKeys = new Set(
    existingSyllabi.flatMap((syllabus) =>
      syllabus.program
        ? [
            JSON.stringify([
              syllabus.courses.id,
              syllabus.program.id,
              syllabus.academicYear,
              normalizeSemesterValue(syllabus.semester),
            ]),
          ]
        : [],
    ),
  );
  const courses: Course[] = coursesResult.ok
    ? coursesResult.data.map((course) => {
        const programIds =
          course.programIds ?? (course.programId ? [course.programId] : []);
        const alreadyExistsForPlacement = (programId: string) => {
          const semester =
            course.programSemesterById?.[programId] ?? activeSemester ?? "1st Semester";

          return existingSyllabusKeys.has(
            JSON.stringify([
              course.id,
              programId,
              academicYear,
              normalizeSemesterValue(semester),
            ]),
          );
        };
        const availableProgramPlanIds = programIds.filter(
          (programId) => !alreadyExistsForPlacement(programId),
        );
        const blockedSemesters = [
          ...new Set(
            programIds
              .filter(alreadyExistsForPlacement)
              .map((programId) =>
                normalizeSemesterValue(
                  course.programSemesterById?.[programId] ?? activeSemester ?? "1st Semester",
                ),
              ),
          ),
        ];
        // A generic elective slot has no course content to author against.
        // Mapping it first swaps in the real course and removes the slot.
        const electiveSlotReason = isGenericElectiveCourse(course)
          ? "Map this elective slot to a course before creating its syllabus."
          : undefined;

        return {
          ...course,
          programId: availableProgramPlanIds[0] ?? course.programId,
          programIds: availableProgramPlanIds.length ? availableProgramPlanIds : programIds,
          creationDisabledReason:
            electiveSlotReason ??
            (syllabusListResult.ok && programIds.length > 0 && availableProgramPlanIds.length === 0
              ? `A syllabus already exists for this course in ${blockedSemesters.join(", ")} (${academicYear}).`
              : undefined),
        };
      })
    : [];

  if (!coursesResult.ok) {
    console.error(
      "Failed to load courses for create-syllabus page:",
      coursesResult.error,
    );
  }

  const programPlans = programPlansResult.ok ? programPlansResult.data : [];

  if (!programPlansResult.ok) {
    console.error(
      "Failed to load programPlans for create-syllabus page:",
      programPlansResult.error,
    );
  }

  return (
    <CreateSyllabusWizard
      key={importedDraft?.id ?? "create"}
      courses={courses}
      templates={templates}
      programPlans={programPlans}
      courseId={courseId}
      programId={programId}
      templateId={templateId}
      sharedDefaultTemplateId={settingsResult.ok ? settingsResult.data.defaultTemplateId : undefined}
      importedDraft={importedDraft}
    />
  );
}
