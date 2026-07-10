"use client";

import { Pencil, UserPlus } from "lucide-react";

import type { AdminCourse } from "@/modules/courses/types/curriculum";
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
  courses: AdminCourse[];
  onEdit: (course: AdminCourse) => void;
  onAssign?: (course: AdminCourse) => void;
  readOnly?: boolean;
};

export function CourseTable({ courses, onEdit, onAssign, readOnly }: Props) {
  if (courses.length === 0) {
    return (
      <div className="text-muted-foreground rounded-md border p-8 text-center text-sm">
        No courses yet.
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
            <TableHead>Curricula</TableHead>
            {!readOnly ? <TableHead className="w-24" /> : null}
          </TableRow>
        </TableHeader>
        <TableBody>
          {courses.map((course) => (
            <TableRow key={course.id}>
              <TableCell className="font-mono">{course.courseCode}</TableCell>
              <TableCell>{course.title}</TableCell>
              <TableCell>{course.units}</TableCell>
              <TableCell>
                <div className="flex flex-wrap gap-1">
                  {course.curriculum.length === 0 ? (
                    <span className="text-muted-foreground text-xs">None</span>
                  ) : (
                    course.curriculum.map((entry) => (
                      <Badge key={entry.id} variant="secondary">
                        {entry.curriculum?.name ?? entry.curriculumId} · Y
                        {entry.yearLevel.join("/")} · {entry.semester}
                      </Badge>
                    ))
                  )}
                </div>
              </TableCell>
              {!readOnly ? (
                <TableCell>
                  <div className="flex gap-1">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => onEdit(course)}
                    >
                      <Pencil className="size-4" />
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={course.curriculum.length === 0}
                      title={course.curriculum.length === 0 ? "No curricula to assign to" : undefined}
                      onClick={() => onAssign?.(course)}
                    >
                      <UserPlus className="size-4" />
                    </Button>
                  </div>
                </TableCell>
              ) : null}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
