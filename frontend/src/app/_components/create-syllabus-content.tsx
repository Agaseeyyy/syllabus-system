import { CalendarX2 } from "lucide-react";

import { CreateSyllabusWizard } from "@/modules/syllabus/components/create-syllabus/create-syllabus-wizard";
import type { Course } from "@/modules/syllabus/types/wizard";
import { getAssignedCoursesForCreation } from "@/modules/courses/data/get-assigned-courses-for-creation";
import { getCurricula } from "@/modules/courses/data/get-curricula";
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
  curriculumId,
  templateId,
  importedDraftId,
}: {
  courseId?: string;
  curriculumId?: string;
  templateId?: string;
  importedDraftId?: string;
}) {
  // Templates and curricula don't depend on the academic-year
  // setting, so their fetches start now and overlap with `getSettings` instead
  // of queueing behind it. Only the courses leg genuinely needs the semester.
  const templatesPromise = getTemplates();
  const curriculaPromise = getCurricula();

  const [settingsResult, session] = await Promise.all([
    getSettings(),
    requireUser(),
  ]);
  const importedDraft = importedDraftId ? await getSyllabus({ id: importedDraftId }) : undefined;
  if (importedDraft && (importedDraft.status !== "DRAFT" || !importedDraft.updatedAt ||
    !importedDraft.courseId || !importedDraft.curriculumId || !Object.hasOwn(importedDraft.contents, "_importMeta"))) {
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

  const [coursesResult, syllabusListResult, templatesResult, curriculaResult] =
    await Promise.all([
      getAssignedCoursesForCreation(activeSemester),
      getSyllabusList(true),
      templatesPromise,
      curriculaPromise,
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
      syllabus.curriculum
        ? [
            JSON.stringify([
              syllabus.courses.id,
              syllabus.curriculum.id,
              syllabus.academicYear,
              normalizeSemesterValue(syllabus.semester),
            ]),
          ]
        : [],
    ),
  );
  const courses: Course[] = coursesResult.ok
    ? coursesResult.data.map((course) => {
        const curriculumIds =
          course.curriculumIds ?? (course.curriculumId ? [course.curriculumId] : []);
        const alreadyExistsForPlacement = (curriculumId: string) => {
          const semester =
            course.curriculumSemesterById?.[curriculumId] ?? activeSemester ?? "1st Semester";

          return existingSyllabusKeys.has(
            JSON.stringify([
              course.id,
              curriculumId,
              academicYear,
              normalizeSemesterValue(semester),
            ]),
          );
        };
        const availableCurriculumIds = curriculumIds.filter(
          (curriculumId) => !alreadyExistsForPlacement(curriculumId),
        );
        const blockedSemesters = [
          ...new Set(
            curriculumIds
              .filter(alreadyExistsForPlacement)
              .map((curriculumId) =>
                normalizeSemesterValue(
                  course.curriculumSemesterById?.[curriculumId] ?? activeSemester ?? "1st Semester",
                ),
              ),
          ),
        ];

        return {
          ...course,
          curriculumId: availableCurriculumIds[0] ?? course.curriculumId,
          curriculumIds: availableCurriculumIds.length ? availableCurriculumIds : curriculumIds,
          creationDisabledReason:
            syllabusListResult.ok && curriculumIds.length > 0 && availableCurriculumIds.length === 0
              ? `A syllabus already exists for this course in ${blockedSemesters.join(", ")} (${academicYear}).`
              : undefined,
        };
      })
    : [];

  if (!coursesResult.ok) {
    console.error(
      "Failed to load courses for create-syllabus page:",
      coursesResult.error,
    );
  }

  const curricula = curriculaResult.ok ? curriculaResult.data : [];

  if (!curriculaResult.ok) {
    console.error(
      "Failed to load curricula for create-syllabus page:",
      curriculaResult.error,
    );
  }

  return (
    <CreateSyllabusWizard
      key={importedDraft?.id ?? "create"}
      courses={courses}
      templates={templates}
      curricula={curricula}
      courseId={courseId}
      curriculumId={curriculumId}
      templateId={templateId}
      sharedDefaultTemplateId={settingsResult.ok ? settingsResult.data.defaultTemplateId : undefined}
      importedDraft={importedDraft}
    />
  );
}
