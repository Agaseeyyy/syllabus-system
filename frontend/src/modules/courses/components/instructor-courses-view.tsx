"use client";

import { FilePlus2 } from "lucide-react";

import type { InstructorCourse } from "@/modules/courses/types";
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
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/shared/components/ui/tooltip";

type Props = {
  courses: InstructorCourse[];
};

export function InstructorCoursesView({ courses }: Props) {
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
            <TableHead>Curricula</TableHead>
            <TableHead className="w-56" />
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
                  <span className="text-muted-foreground text-xs">
                    (curriculum data populated by server)
                  </span>
                </div>
              </TableCell>
              <TableCell>
                <TooltipProvider>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button type="button" size="sm" variant="outline" disabled>
                        <FilePlus2 className="mr-2 size-4" />
                        Create / Continue Syllabus
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>
                      Syllabus creation will be enabled in the next phase.
                    </TooltipContent>
                  </Tooltip>
                </TooltipProvider>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
