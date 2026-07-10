"use client";

import Link from "next/link";
import { FilePlus2, Pencil, Eye } from "lucide-react";

import type { InstructorCourse } from "@/modules/courses/types";
import type { InstructorSyllabus } from "@/modules/syllabus/types/instructor-syllabus";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/shared/components/ui/table";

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
      <div className="text-muted-foreground rounded-md border p-8 text-center text-sm">
        You have no assigned courses yet.
      </div>
    );
  }

  return (
    <div className="rounded-md border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Code</TableHead>
            <TableHead>Title</TableHead>
            <TableHead className="w-16">Units</TableHead>
            <TableHead>Curriculum</TableHead>
            <TableHead>Year / Semester</TableHead>
            <TableHead className="w-48">Syllabus</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {courses.map((course) =>
            course.curriculum.length === 0 ? (
              <TableRow key={course.id}>
                <TableCell className="font-mono">{course.courseCode}</TableCell>
                <TableCell>{course.title}</TableCell>
                <TableCell>{course.units}</TableCell>
                <TableCell colSpan={3}>
                  <span className="text-muted-foreground text-sm">
                    No curriculum assigned.
                  </span>
                </TableCell>
              </TableRow>
            ) : (
              course.curriculum.map((entry, index) => {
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

                return (
                  <TableRow key={`${course.id}-${entry.id}`}>
                    {index === 0 ? (
                      <TableCell
                        rowSpan={course.curriculum.length}
                        className="font-mono"
                      >
                        {course.courseCode}
                      </TableCell>
                    ) : null}
                    {index === 0 ? (
                      <TableCell rowSpan={course.curriculum.length}>
                        {course.title}
                      </TableCell>
                    ) : null}
                    {index === 0 ? (
                      <TableCell rowSpan={course.curriculum.length}>
                        {course.units}
                      </TableCell>
                    ) : null}
                    <TableCell>{entry.curriculum.name}</TableCell>
                    <TableCell>
                      <div className="flex flex-col gap-1">
                        <span className="text-sm">
                          {getAcademicYearLabel(entry.yearLevel)}
                        </span>
                        <Badge variant="secondary">{entry.semester}</Badge>
                      </div>
                    </TableCell>
                    <TableCell>
                      {syllabus ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          asChild
                        >
                          <Link
                            href={`/instructors/syllabi-list/${syllabus.id}`}
                          >
                            {syllabus.status === "DRAFT" ||
                            syllabus.status === "REVISION" ? (
                              <>
                                <Pencil className="mr-2 size-4" />
                                Continue Draft
                              </>
                            ) : (
                              <>
                                <Eye className="mr-2 size-4" />
                                View Syllabus
                              </>
                            )}
                          </Link>
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          asChild
                        >
                          <Link href={createHref}>
                            <FilePlus2 className="mr-2 size-4" />
                            Create Syllabus
                          </Link>
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })
            ),
          )}
        </TableBody>
      </Table>
    </div>
  );
}
