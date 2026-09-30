"use client";

import { useActionState, useEffect, useState, useMemo } from "react";
import { useRouter } from "next/navigation";
import { Search, Users } from "lucide-react";
import { toast } from "sonner";

import {
  assignInstructors,
} from "@/modules/courses/actions/assign-instructors.action";
import type { InstructorOption } from "@/modules/courses/types/curriculum";
import { getOrdinalSuffix } from "@/shared/utils/utils";
import { Checkbox } from "@/shared/components/ui/checkbox";
import { Label } from "@/shared/components/ui/label";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupText,
  InputGroupInput,
} from "@/shared/components/ui/input-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/components/ui/dialog";
import { ScrollArea } from "@/shared/components/ui/scroll-area";
import { Button } from "@/shared/components/ui/button";

export type AssignableCourse = {
  id: string;
  courseCode: string;
  title: string;
  units: number;
  curriculum: {
    id?: string;
    curriculumId: string;
    yearLevel: number[];
    semester: string;
    curriculum?: { id?: string; name: string } | null;
    instructors?: { id: string; name: string; email?: string }[];
  }[];
};

type AssignInstructorsDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The course to assign instructors for. */
  course: AssignableCourse;
  /** All available instructors (from `getInstructors`). */
  instructors: InstructorOption[];
  /** Optional pre-selected curriculum ID. */
  defaultCurriculumId?: string;
  /** Called after a successful assignment. */
  onSuccess?: () => void;
};

/**
 * Dialog for Faculty / Program Chair / Dean Staff to assign themselves
 * and co-instructors to a specific course+curriculum placement.
 */
export function AssignInstructorsDialog({
  open,
  onOpenChange,
  course,
  instructors,
  defaultCurriculumId,
  onSuccess,
}: AssignInstructorsDialogProps) {
  const router = useRouter();

  const fallbackCurriculumId =
    defaultCurriculumId &&
    course.curriculum.some((c) => c.curriculumId === defaultCurriculumId)
      ? defaultCurriculumId
      : course.curriculum.length > 0
        ? course.curriculum[0].curriculumId
        : "";

  const initialInstructorIds = (curriculumId: string) =>
    course.curriculum.find((c) => c.curriculumId === curriculumId)?.instructors?.map((i) => i.id) ?? [];

  const [selectedCurriculumId, setSelectedCurriculumId] = useState(fallbackCurriculumId);
  const [selectedInstructorIds, setSelectedInstructorIds] = useState<string[]>(() =>
    initialInstructorIds(fallbackCurriculumId),
  );
  const [search, setSearch] = useState("");

  // Re-seed the selection (React's "adjust state when a prop changes" pattern)
  // when the dialog opens or the course/default-curriculum props change while
  // it is open — replacing the previous sync-on-open effect.
  const [prevSync, setPrevSync] = useState({ open, course, defaultCurriculumId });
  if (
    prevSync.open !== open ||
    prevSync.course !== course ||
    prevSync.defaultCurriculumId !== defaultCurriculumId
  ) {
    setPrevSync({ open, course, defaultCurriculumId });
    if (open) {
      setSelectedCurriculumId(fallbackCurriculumId);
      setSelectedInstructorIds(initialInstructorIds(fallbackCurriculumId));
      setSearch("");
    }
  }

  const handleCurriculumChange = (curId: string) => {
    setSelectedCurriculumId(curId);
    const entry = course.curriculum.find((c) => c.curriculumId === curId);
    const initialIds = entry?.instructors?.map((i) => i.id) ?? [];
    setSelectedInstructorIds(initialIds);
  };

  const [assignState, assignAction, isAssigning] = useActionState(
    async (_prev: unknown, formData: FormData) => {
      const curriculumId = String(formData.get("curriculumId") ?? "").trim();
      const instructorIds = formData.getAll("instructorIds") as string[];

      if (!curriculumId || instructorIds.length === 0) {
        return {
          success: false,
          errors: "Please select a curriculum and at least one instructor.",
        };
      }

      return assignInstructors({
        courseId: course.id,
        curriculumId,
        instructorIds,
      });
    },
    undefined,
  );

  useEffect(() => {
    if (!assignState) return;

    if (assignState.success) {
      toast.success("Assigned instructors.");
      onOpenChange(false);
      onSuccess?.();
      router.refresh();
    }
  }, [assignState, onOpenChange, onSuccess, router]);

  const filteredInstructors = useMemo(() => {
    if (!search.trim()) return instructors;
    const q = search.toLowerCase();
    return instructors.filter(
      (i) => i.name.toLowerCase().includes(q) || i.email.toLowerCase().includes(q)
    );
  }, [instructors, search]);

  const toggleInstructor = (id: string) => {
    setSelectedInstructorIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-(--width-dialog-flush) sm:w-full sm:max-w-lg max-h-(--max-height-dialog-tall) flex flex-col overflow-hidden">
        <DialogHeader className="shrink-0">
          <DialogTitle className="flex items-center">
            <Users className="size-4 text-primary shrink-0 mr-2" />
            <span className="truncate">
              Assign Instructors to{" "}
              <span className="font-mono font-semibold whitespace-nowrap">{course.courseCode}</span>
            </span>
          </DialogTitle>
          <DialogDescription>
            {course.title} — {course.units} {course.units === 1 ? "unit" : "units"}
          </DialogDescription>
        </DialogHeader>

        <form action={assignAction} className="flex flex-col gap-4 flex-1 min-h-0 overflow-y-auto overflow-x-hidden pr-0.5">
          {course.curriculum.length > 0 ? (
            <fieldset className="flex flex-col gap-1.5 min-w-0">
              <Label htmlFor="curriculum-select">
                Curriculum Placement
              </Label>
              <Select
                name="curriculumId"
                value={selectedCurriculumId}
                onValueChange={handleCurriculumChange}
              >
                <SelectTrigger id="curriculum-select" className="w-full">
                  <SelectValue placeholder="Select curriculum" />
                </SelectTrigger>
                <SelectContent>
                  {course.curriculum.map((entry) => (
                    <SelectItem
                      key={entry.id ?? entry.curriculumId}
                      value={entry.curriculumId}
                    >
                      {entry.curriculum?.name ?? entry.curriculumId} ·{" "}
                      {entry.yearLevel.map((lvl) => `${lvl}${getOrdinalSuffix(lvl)} Year`).join("/")} ·{" "}
                      {entry.semester}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </fieldset>
          ) : (
            <p className="text-xs text-muted-foreground">
              This course has no curriculum placement yet.
            </p>
          )}

          {/* Instructor checklist */}
          <fieldset className="flex flex-col gap-2 min-w-0">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <Label className="shrink-0">
                Faculty / Instructors ({selectedInstructorIds.length} selected)
              </Label>
              {instructors.length > 3 && (
                <InputGroup className="w-full sm:w-48">
                  <InputGroupAddon>
                    <InputGroupText>
                      <Search />
                    </InputGroupText>
                  </InputGroupAddon>
                  <InputGroupInput
                    placeholder="Filter faculty..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="h-7"
                  />
                </InputGroup>
              )}
            </div>

            <div className="rounded-lg border bg-card overflow-hidden">
              <ScrollArea className="h-56 w-full">
                <div className="p-2 space-y-1">
                  {instructors.length === 0 ? (
                    <p className="text-muted-foreground py-6 text-center text-xs">
                      No instructors found.
                    </p>
                  ) : filteredInstructors.length === 0 ? (
                    <p className="text-muted-foreground py-6 text-center text-xs">
                      No faculty matching &ldquo;{search}&rdquo;.
                    </p>
                  ) : (
                    filteredInstructors.map((instructor) => {
                      const isChecked = selectedInstructorIds.includes(instructor.id);
                      return (
                        <label
                          key={instructor.id}
                          className="flex cursor-pointer items-center justify-between gap-2.5 rounded-md px-2.5 py-1.5 text-xs hover:bg-muted/60 transition-colors border border-transparent hover:border-border/50"
                        >
                          <div className="flex items-center gap-2.5 min-w-0 flex-1">
                            <Checkbox
                              name="instructorIds"
                              value={instructor.id}
                              checked={isChecked}
                              onCheckedChange={() => toggleInstructor(instructor.id)}
                              className="shrink-0"
                            />
                            <div className="flex flex-col min-w-0 flex-1">
                              <span className="font-medium text-foreground truncate">
                                {instructor.name}
                              </span>
                              <span className="text-muted-foreground text-xs truncate">
                                {instructor.email}
                              </span>
                            </div>
                          </div>
                          {isChecked && (
                            <span className="text-xs uppercase font-mono px-1.5 py-0.5 rounded bg-primary/10 text-primary font-medium shrink-0">
                              Assigned
                            </span>
                          )}
                        </label>
                      );
                    })
                  )}
                </div>
              </ScrollArea>
            </div>
          </fieldset>

          {/* Action feedback */}
          {assignState?.success === false && assignState.errors ? (
            <p className="text-destructive text-xs shrink-0">{assignState.errors}</p>
          ) : null}

          <DialogFooter className="shrink-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={
                isAssigning ||
                instructors.length === 0 ||
                selectedInstructorIds.length === 0
              }
            >
              {isAssigning ? "Saving…" : "Save Assignments"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}