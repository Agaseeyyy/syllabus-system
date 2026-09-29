"use client";

import { useState } from "react";
import { GraduationCap, PlusIcon } from "lucide-react";

import type { InstructorCourse } from "@/modules/courses/types";
import type { CurriculumOption, InstructorOption } from "@/modules/courses/types/curriculum";
import { CourseFormDrawer } from "@/modules/courses/components/course-form-drawer";
import { AssignInstructorsDialog } from "@/modules/courses/components/assign-instructors-dialog";
import { InstructorCoursePlacementCard } from "@/modules/courses/components/instructor-course-placement-card";
import type { InstructorSyllabus } from "@/shared/types/instructor-syllabus";
import { Button } from "@/shared/components/ui/button";
import { Card, CardContent } from "@/shared/components/ui/card";
import { CourseCodeBadge } from "@/shared/components/data-display/status-badge";

type Props = {
  courses: InstructorCourse[];
  syllabi: InstructorSyllabus[];
  curricula?: CurriculumOption[];
  instructors?: InstructorOption[];
  currentAcademicYear: string;
  currentSemester?: string | null;
  filtersActive?: boolean;
};

export function InstructorCoursesView({
  courses,
  syllabi,
  curricula = [],
  instructors = [],
  currentAcademicYear,
  currentSemester = null,
  filtersActive = false,
}: Props) {
  const [createOpen, setCreateOpen] = useState(false);
  const [assignTarget, setAssignTarget] = useState<{
    course: InstructorCourse;
    defaultCurriculumId?: string;
  } | null>(null);

  const courseOptions = courses.map(({ id, courseCode, title }) => ({ id, courseCode, title }));

  if (courses.length === 0) {
    return (
      <>
        <div className="flex flex-col items-center justify-center gap-4 rounded-xl border border-dashed p-16 text-center bg-card/10 text-muted-foreground">
          <div className="rounded-2xl bg-muted/40 p-4 border">
            <GraduationCap className="size-8 text-muted-foreground/65" />
          </div>
          <div className="max-w-sm">
            <p className="text-sm font-semibold text-foreground">
              {filtersActive ? "No matching courses" : "No assigned courses"}
            </p>
            <p className="text-xs text-muted-foreground mt-1">
              {filtersActive
                ? "No course placement matches these filters. Clear them to see the rest."
                : "You don't have any assigned courses in this academic year yet."}
            </p>
          </div>
          <Button
            size="sm"
            onClick={() => setCreateOpen(true)}
            className="mt-2"
          >
            <PlusIcon className="size-4" />
            Create Course
          </Button>
        </div>

        <CourseFormDrawer
          open={createOpen}
          onOpenChange={setCreateOpen}
          mode="create"
          curricula={curricula}
          instructors={instructors}
          courses={courseOptions}
        />
      </>
    );
  }

  // Flatten the courses and their curriculum mappings into distinct cards
  const courseAssignments = courses.flatMap((course) => {
    if (course.curriculum.length === 0) {
      return [
        {
          course,
          entry: null as InstructorCourse["curriculum"][number] | null,
          key: course.id,
        },
      ];
    }
    return course.curriculum.map((entry) => ({
      course,
      entry: entry as InstructorCourse["curriculum"][number] | null,
      key: `${course.id}-${entry.id}`,
    }));
  });

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-semibold text-foreground">Assigned Courses</h2>
          <p className="text-xs text-muted-foreground">
            {courseAssignments.length} {courseAssignments.length === 1 ? "course placement" : "course placements"}
            {" · "}
            {currentSemester
              ? `Active term ${currentAcademicYear} ${currentSemester}`
              : `active for ${currentAcademicYear}`}
          </p>
        </div>
        <Button
          size="sm"
          onClick={() => setCreateOpen(true)}
        >
          <PlusIcon className="size-4" />
          Add Course
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
      {courseAssignments.map(({ course, entry, key }) => {
        if (!entry) {
          return (
            <Card key={key} className="relative">
              <CardContent className="flex flex-col">
                <div className="flex items-center justify-between">
                  <CourseCodeBadge code={course.courseCode} color="secondary" />
                  <span className="text-xs text-muted-foreground font-mono">
                    {course.units} {course.units === 1 ? "unit" : "units"}
                  </span>
                </div>
                <div>
                  <h2 className="font-medium text-base leading-snug tracking-tight text-foreground">
                    {course.title}
                  </h2>
                </div>
                <div className="pt-3 border-t border-border/50">
                  <span className="text-xs text-muted-foreground italic">No curriculum assigned.</span>
                </div>
              </CardContent>
            </Card>
          );
        }

        return (
          <InstructorCoursePlacementCard
            key={key}
            course={course}
            entry={entry}
            syllabi={syllabi}
            currentAcademicYear={currentAcademicYear}
            currentSemester={currentSemester}
            onAssign={(targetCourse, curriculumId) =>
              setAssignTarget({ course: targetCourse, defaultCurriculumId: curriculumId })
            }
          />
        );
      })}
      </div>

      <CourseFormDrawer
        open={createOpen}
        onOpenChange={setCreateOpen}
        mode="create"
        curricula={curricula}
        instructors={instructors}
        courses={courseOptions}
      />

      {assignTarget && (
        <AssignInstructorsDialog
          open={!!assignTarget}
          onOpenChange={(open) => !open && setAssignTarget(null)}
          course={assignTarget.course}
          instructors={instructors}
          defaultCurriculumId={assignTarget.defaultCurriculumId}
        />
      )}
    </div>
  );
}
