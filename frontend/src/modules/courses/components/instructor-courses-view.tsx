"use client";

import Link from "next/link";
import { FilePlus2, Pencil, Eye, GraduationCap, ArrowRight } from "lucide-react";

import type { InstructorCourse } from "@/modules/courses/types";
import type { InstructorSyllabus } from "@/modules/syllabus/types/instructor-syllabus";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Card, CardContent } from "@/shared/components/ui/card";
import { cn } from "@/shared/lib/utils";

type Props = {
  courses: InstructorCourse[];
  syllabi: InstructorSyllabus[];
  currentAcademicYear: string;
};

function findSyllabus(
  syllabi: InstructorSyllabus[],
  courseId: string,
  curriculumId: string,
  academicYear: string,
) {
  return syllabi.find(
    (s) =>
      s.courses.id === courseId &&
      s.curriculum?.id === curriculumId &&
      s.academicYear === academicYear,
  );
}

function getAcademicYearLabel(yearLevels: number[]) {
  if (!yearLevels.length) return "—";
  return yearLevels.length === 1
    ? `Year ${yearLevels[0]}`
    : `Years ${yearLevels.join(", ")}`;
}

export function InstructorCoursesView({
  courses,
  syllabi,
  currentAcademicYear,
}: Props) {
  if (courses.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center gap-4 rounded-xl border border-dashed p-16 text-center bg-card/10 text-muted-foreground">
        <div className="rounded-2xl bg-muted/40 p-4 border">
          <GraduationCap className="size-8 text-muted-foreground/65" />
        </div>
        <div className="max-w-sm">
          <p className="text-sm font-semibold text-foreground">No assigned courses</p>
          <p className="text-xs text-muted-foreground mt-1">
            You don't have any assigned courses in this academic year yet.
          </p>
        </div>
      </div>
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
    <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
      {courseAssignments.map(({ course, entry, key }) => {
        if (!entry) {
          return (
            <Card
              key={key}
              className="relative overflow-hidden bg-card/40 border opacity-85 flex flex-col justify-between"
            >
              <CardContent className="p-5 flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <span className="font-mono bg-muted text-muted-foreground border rounded-md px-2.5 py-0.5 text-xs font-semibold">
                    {course.courseCode}
                  </span>
                  <span className="text-xs text-muted-foreground font-mono">
                    {course.units} {course.units === 1 ? "Unit" : "Units"}
                  </span>
                </div>
                <div>
                  <h3 className="font-semibold text-base leading-snug tracking-tight text-foreground">
                    {course.title}
                  </h3>
                </div>
                <div className="pt-3 border-t border-border/50">
                  <span className="text-xs text-muted-foreground italic">No curriculum assigned.</span>
                </div>
              </CardContent>
            </Card>
          );
        }

        const syllabus = findSyllabus(
          syllabi,
          course.id,
          entry.curriculumId,
          currentAcademicYear,
        );

        const createHref =
          `/instructors/syllabi-list/create-syllabus` +
          `?courseId=${encodeURIComponent(course.id)}` +
          `&curriculumId=${encodeURIComponent(entry.curriculumId)}` +
          `&academicYear=${encodeURIComponent(currentAcademicYear)}` +
          `&semester=${encodeURIComponent(entry.semester)}` +
          `&yearLevel=${encodeURIComponent(String(entry.yearLevel[0] ?? 1))}`;

        // Dynamic status badge styling
        const status = syllabus?.status ?? "NONE";
        const isDraft = status === "DRAFT" || status === "REVISION";
        const isApproved = status === "APPROVED";

        return (
          <Card
            key={key}
            className={cn(
              "relative overflow-hidden group/card bg-card/40 border transition-all duration-300 flex flex-col justify-between",
              "hover:-translate-y-1 hover:border-primary/20 hover:shadow-md hover:bg-card/60"
            )}
          >
            <CardContent className="p-5 flex flex-col gap-4 justify-between h-full">
              {/* Monospace Code Tag & Units Badge */}
              <div className="flex items-center justify-between">
                <span className="font-mono bg-primary/5 text-primary border border-primary/10 rounded-md px-2.5 py-0.5 text-xs font-semibold select-none group-hover/card:bg-primary/10 transition-colors">
                  {course.courseCode}
                </span>
                <span className="text-xs text-muted-foreground font-mono font-medium">
                  {course.units} {course.units === 1 ? "Unit" : "Units"}
                </span>
              </div>

              {/* Title & Curriculum Details */}
              <div>
                <h3 className="font-semibold text-base leading-snug tracking-tight text-foreground group-hover/card:text-primary transition-colors">
                  {course.title}
                </h3>
                <div className="flex flex-col gap-1 mt-2">
                  <span className="text-xs text-muted-foreground font-medium">
                    {entry.curriculum.name}
                  </span>
                  <div className="flex items-center gap-2 mt-1">
                    <span className="text-[10px] font-mono text-muted-foreground uppercase bg-muted/60 px-1.5 py-0.5 rounded border">
                      {getAcademicYearLabel(entry.yearLevel)}
                    </span>
                    <Badge variant="secondary" className="text-[10px] font-medium py-0 px-2 bg-muted/40 hover:bg-muted border border-border/50">
                      {entry.semester}
                    </Badge>
                  </div>
                </div>
              </div>

              {/* Syllabus Draft status area & Trigger Button */}
              <div className="pt-4 border-t border-border/50 flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground font-semibold">
                    Syllabus
                  </span>
                  {syllabus ? (
                    <div className="flex items-center gap-1.5">
                      <span className={cn(
                        "size-1.5 rounded-full animate-pulse",
                        isApproved ? "bg-emerald-500" : isDraft ? "bg-amber-500" : "bg-neutral-400"
                      )} />
                      <span className={cn(
                        "text-[10px] font-bold font-mono tracking-wide uppercase",
                        isApproved ? "text-emerald-600" : isDraft ? "text-amber-600" : "text-muted-foreground"
                      )}>
                        {status}
                      </span>
                    </div>
                  ) : (
                    <span className="text-[10px] font-mono text-muted-foreground uppercase italic">
                      Not Created
                    </span>
                  )}
                </div>

                {syllabus ? (
                  <Button
                    type="button"
                    size="sm"
                    variant={isDraft ? "default" : "outline"}
                    className="w-full text-xs gap-1.5 shadow-sm group-hover/card:border-primary/20 transition-all duration-300"
                    asChild
                  >
                    <Link href={`/instructors/syllabi-list/${syllabus.id}`}>
                      {isDraft ? (
                        <>
                          <Pencil className="size-3.5" />
                          <span>Continue Draft</span>
                        </>
                      ) : (
                        <>
                          <Eye className="size-3.5" />
                          <span>View Syllabus</span>
                        </>
                      )}
                      <ArrowRight className="size-3.5 ml-auto opacity-0 -translate-x-1 group-hover/card:opacity-100 group-hover/card:translate-x-0 transition-all duration-300" />
                    </Link>
                  </Button>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="w-full text-xs gap-1.5 border border-dashed shadow-sm hover:border-primary/20 hover:bg-primary/5 transition-all duration-300"
                    asChild
                  >
                    <Link href={createHref}>
                      <FilePlus2 className="size-3.5" />
                      <span>Create Syllabus</span>
                      <ArrowRight className="size-3.5 ml-auto opacity-0 -translate-x-1 group-hover/card:opacity-100 group-hover/card:translate-x-0 transition-all duration-300" />
                    </Link>
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
