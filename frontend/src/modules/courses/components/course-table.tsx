"use client";

import { Pencil, UserPlus, GraduationCap } from "lucide-react";

import type { AdminCourse } from "@/modules/courses/types/curriculum";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Card, CardContent, CardFooter } from "@/shared/components/ui/card";
import { cn } from "@/shared/lib/utils";

type Props = {
  courses: AdminCourse[];
  onEdit: (course: AdminCourse) => void;
  onAssign?: (course: AdminCourse) => void;
  readOnly?: boolean;
  viewMode?: "grid" | "list";
};

export function CourseTable({ courses, onEdit, onAssign, readOnly, viewMode = "list" }: Props) {
  if (courses.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed p-16 text-center bg-card/10 text-muted-foreground">
        <GraduationCap className="size-8 text-muted-foreground/65" />
        <p className="text-sm font-medium text-foreground">No courses found</p>
        <p className="text-xs max-w-xs">Try adjusting your filters or create a new course to get started.</p>
      </div>
    );
  }

  // High-Density List/Table View Mode
  if (viewMode === "list") {
    return (
      <div className="rounded-xl border border-border/60 bg-card/25 overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left border-collapse">
            <thead>
              <tr className="border-b border-border bg-muted/40 text-muted-foreground font-mono text-[10px] uppercase tracking-wider select-none">
                <th className="px-4 py-3 font-semibold w-[120px]">Code</th>
                <th className="px-4 py-3 font-semibold">Title</th>
                <th className="px-4 py-3 font-semibold w-[90px]">Units</th>
                <th className="px-4 py-3 font-semibold">Curricula Mapping</th>
                {!readOnly && <th className="px-4 py-3 font-semibold w-[90px] text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-border/40">
              {courses.map((course) => (
                <tr
                  key={course.id}
                  className="hover:bg-muted/15 transition-colors group/row"
                >
                  <td className="px-4 py-3 font-mono font-semibold text-foreground">
                    <span className="bg-primary/5 text-primary border border-primary/10 rounded px-2 py-0.5 text-xs select-all">
                      {course.courseCode}
                    </span>
                  </td>
                  <td className="px-4 py-3 font-medium text-foreground group-hover/row:text-primary transition-colors">
                    {course.title}
                  </td>
                  <td className="px-4 py-3 font-mono text-muted-foreground">
                    {course.units}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1">
                      {course.curriculum.length === 0 ? (
                        <span className="text-xs text-muted-foreground/60 italic">Unmapped</span>
                      ) : (
                        course.curriculum.map((entry) => (
                          <Badge
                            key={entry.id}
                            variant="secondary"
                            className="text-[10px] font-medium py-0 px-2 bg-muted/40 hover:bg-muted border border-border/50 select-none whitespace-nowrap"
                          >
                            {entry.curriculum?.name ?? entry.curriculumId} · Y{entry.yearLevel.join("/")} · {entry.semester}
                          </Badge>
                        ))
                      )}
                    </div>
                  </td>
                  {!readOnly && (
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-1.5 opacity-80 group-hover/row:opacity-100 transition-opacity">
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => onEdit(course)}
                          className="size-7 p-0 rounded-md hover:bg-muted"
                          title="Edit Course"
                        >
                          <Pencil className="size-3.5 text-muted-foreground hover:text-foreground" />
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={course.curriculum.length === 0}
                          title={course.curriculum.length === 0 ? "No curricula mapped" : "Assign Instructors"}
                          onClick={() => onAssign?.(course)}
                          className="size-7 p-0 rounded-md hover:bg-muted"
                        >
                          <UserPlus className="size-3.5 text-muted-foreground hover:text-foreground" />
                        </Button>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // Graphical Grid Cards View Mode
  return (
    <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
      {courses.map((course) => (
        <Card
          key={course.id}
          className={cn(
            "relative overflow-hidden group/card bg-card/40 border transition-all duration-300 flex flex-col justify-between",
            "hover:-translate-y-1 hover:border-primary/20 hover:shadow-md hover:bg-card/60"
          )}
        >
          <CardContent className="p-5 flex-1 flex flex-col gap-4">
            {/* Monospace Code Tag & Units Badge */}
            <div className="flex items-center justify-between">
              <span className="font-mono bg-primary/5 text-primary border border-primary/10 rounded-md px-2.5 py-0.5 text-xs font-semibold select-none group-hover/card:bg-primary/10 transition-colors">
                {course.courseCode}
              </span>
              <span className="text-xs text-muted-foreground font-mono font-medium">
                {course.units} {course.units === 1 ? "Unit" : "Units"}
              </span>
            </div>

            {/* Course Title */}
            <div>
              <h3 className="font-semibold text-base leading-snug tracking-tight text-foreground group-hover/card:text-primary transition-colors">
                {course.title}
              </h3>
            </div>

            {/* Curricula mappings listing */}
            <div className="flex-1 flex flex-col gap-2 pt-4 border-t border-border/50">
              <p className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground font-semibold">
                Curricula Mapping
              </p>
              <div className="flex flex-wrap gap-1.5 mt-1">
                {course.curriculum.length === 0 ? (
                  <span className="text-muted-foreground text-xs italic">Unmapped</span>
                ) : (
                  course.curriculum.map((entry) => (
                    <Badge
                      key={entry.id}
                      variant="secondary"
                      className="text-[10px] font-medium py-0.5 px-2 bg-muted/40 hover:bg-muted border border-border/50 select-none"
                    >
                      {entry.curriculum?.name ?? entry.curriculumId} · Y{entry.yearLevel.join("/")} · {entry.semester}
                    </Badge>
                  ))
                )}
              </div>
            </div>
          </CardContent>

          {/* Actions Bottom Bar */}
          {!readOnly && (
            <CardFooter className="px-5 py-3.5 bg-muted/20 border-t border-border/30 flex justify-end gap-2 shrink-0">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => onEdit(course)}
                className="size-8 p-0 rounded-lg shadow-sm"
                title="Edit Course"
              >
                <Pencil className="size-4 text-muted-foreground" />
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={course.curriculum.length === 0}
                title={course.curriculum.length === 0 ? "No curricula mapped to assign to" : "Assign Instructors"}
                onClick={() => onAssign?.(course)}
                className="size-8 p-0 rounded-lg shadow-sm"
              >
                <UserPlus className="size-4 text-muted-foreground" />
              </Button>
            </CardFooter>
          )}
        </Card>
      ))}
    </div>
  );
}
