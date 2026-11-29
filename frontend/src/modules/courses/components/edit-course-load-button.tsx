"use client";

import { useState } from "react";
import { Pencil } from "lucide-react";

import { ProgramPlanEditDialog } from "@/modules/courses/components/program-plan-edit-dialog";
import type { CourseOption } from "@/modules/courses/components/program-course-picker";
import type { ProgramPlanEditTarget } from "@/modules/courses/types/program-plan";
import { Button } from "@/shared/components/ui/button";

type Props = {
  plan: ProgramPlanEditTarget;
  courses: CourseOption[];
};

/**
 * A PC owns one program, so the course-load editor belongs on the Courses page
 * rather than on a separate program list.
 */
export function EditCourseLoadButton({ plan, courses }: Props) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button
        type="button"
        variant="outline"
        className="h-9"
        onClick={() => setOpen(true)}
      >
        <Pencil className="mr-2 size-4" />
        Edit Course Load
      </Button>
      <ProgramPlanEditDialog
        open={open}
        onOpenChange={setOpen}
        planToEdit={plan}
        courses={courses}
      />
    </>
  );
}
