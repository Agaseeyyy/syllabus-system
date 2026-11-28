"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, ListChecks, X } from "lucide-react";
import { toast } from "sonner";

import { saveElectiveMapping } from "@/modules/courses/actions/save-elective-mapping.action";
import type { CourseOption } from "@/modules/courses/components/program-course-picker";
import type { ElectiveMapping } from "@/modules/courses/data/get-elective-mappings";
import type { ProgramPlanEditTarget } from "@/modules/courses/types/program-plan";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/shared/components/ui/command";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/components/ui/dialog";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/shared/components/ui/popover";

type Props = {
  plan: ProgramPlanEditTarget;
  courses: CourseOption[];
  mappings: ElectiveMapping[];
  /** "2026-2027 · 1st Semester" */
  termLabel: string;
};

/** Matches the planner's normalizeCode so both sides agree on the slot. */
function normalizeCode(value: string | null | undefined) {
  return String(value ?? "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
}

/** SIAS sends "Elective 1" for a slot; a real course has its own title. */
function isGenericElective(course: CourseOption) {
  return /^(is\s+)?elective\b/i.test(course.title.trim());
}

type Slot = {
  siasCode: string;
  /** The generic course still in the plan, for example "ELECT 1B · Elective 1". */
  slotLabel: string | null;
};

export function MapElectivesButton({ plan, courses, mappings, termLabel }: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Record<string, string | null>>({});
  const [isPending, startTransition] = useTransition();

  const mappingByCode = useMemo(
    () => new Map(mappings.map((mapping) => [normalizeCode(mapping.siasCode), mapping])),
    [mappings],
  );
  const optionById = useMemo(() => {
    const byId = new Map(courses.map((course) => [course.id, course]));
    // A mapped course that fell out of the scoped options still needs a label.
    for (const mapping of mappings) {
      if (!byId.has(mapping.courseId)) {
        byId.set(mapping.courseId, {
          id: mapping.courseId,
          courseCode: mapping.courseCode,
          title: mapping.title,
        });
      }
    }
    return byId;
  }, [courses, mappings]);

  const slots = useMemo(() => {
    const byCode = new Map<string, Slot>();
    for (const entry of plan.entries) {
      const course = optionById.get(entry.courseId);
      if (!course || !isGenericElective(course)) continue;
      const code = normalizeCode(course.siasCourseCode ?? course.courseCode);
      if (byCode.has(code)) continue;
      byCode.set(code, {
        siasCode: course.siasCourseCode ?? course.courseCode,
        slotLabel: `${course.courseCode} · ${course.title}`,
      });
    }
    for (const mapping of mappings) {
      const code = normalizeCode(mapping.siasCode);
      const existing = byCode.get(code);
      byCode.set(code, {
        siasCode: mapping.siasCode,
        slotLabel: existing?.slotLabel ?? null,
      });
    }
    return [...byCode.values()].sort((a, b) => a.siasCode.localeCompare(b.siasCode));
  }, [optionById, mappings, plan.entries]);

  if (slots.length === 0) return null;

  const effectiveCourseId = (code: string) =>
    draft[code] !== undefined
      ? draft[code]
      : (mappingByCode.get(code)?.courseId ?? null);

  const apply = (code: string, courseId: string | null) => {
    setDraft((current) => ({ ...current, [code]: courseId }));
    startTransition(async () => {
      const result = await saveElectiveMapping(plan.id, code, courseId);
      if (!result.success) {
        setDraft((current) => {
          const next = { ...current };
          delete next[code];
          return next;
        });
        toast.error(result.error);
        return;
      }
      toast.success(
        courseId
          ? "Elective mapped. Run Sync Courses to apply it."
          : "Elective mapping removed. The next sync restores the generic slot.",
      );
      router.refresh();
    });
  };

  const usedCourseIds = new Map(
    slots.map((slot) => {
      const code = normalizeCode(slot.siasCode);
      return [code, effectiveCourseId(code)] as const;
    }),
  );

  return (
    <>
      <Button
        type="button"
        variant="outline"
        className="h-9"
        onClick={() => setOpen(true)}
      >
        <ListChecks className="mr-2 size-4" />
        Map Electives
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-(--max-height-dialog-tall) overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Map electives</DialogTitle>
            <DialogDescription>
              SIAS names only the slot, not the course. Pick what this program
              offers for {termLabel}. The course must already be in the plan
              (add it with Edit Course Load). The next sync places it.
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-3">
            {slots.map((slot) => {
              const code = normalizeCode(slot.siasCode);
              const courseId = effectiveCourseId(code);
              const selected = courseId ? optionById.get(courseId) : null;
              const excludeIds = new Set(
                [...usedCourseIds.entries()]
                  .filter(([otherCode, id]) => otherCode !== code && Boolean(id))
                  .map(([, id]) => id as string),
              );
              return (
                <div
                  key={code}
                  className="flex flex-col gap-2 rounded-lg border p-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">
                        {slot.slotLabel ?? slot.siasCode}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        SIAS slot {slot.siasCode}
                      </p>
                    </div>
                    {courseId ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={isPending}
                        onClick={() => apply(slot.siasCode, null)}
                      >
                        <X className="mr-1 size-4" />
                        Clear
                      </Button>
                    ) : null}
                  </div>

                  <ElectiveCoursePicker
                    courses={courses}
                    selected={selected ?? null}
                    excludeIds={excludeIds}
                    disabled={isPending}
                    onSelect={(course) => apply(slot.siasCode, course.id)}
                  />
                </div>
              );
            })}
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Done
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function ElectiveCoursePicker({
  courses,
  selected,
  excludeIds,
  disabled,
  onSelect,
}: {
  courses: CourseOption[];
  selected: CourseOption | null;
  excludeIds: Set<string>;
  disabled: boolean;
  onSelect: (course: CourseOption) => void;
}) {
  const [open, setOpen] = useState(false);
  const options = courses.filter(
    (course) => !isGenericElective(course) && !excludeIds.has(course.id),
  );

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant={selected ? "secondary" : "outline"}
          size="sm"
          disabled={disabled}
          className="w-full justify-start"
        >
          {selected ? (
            <span className="flex min-w-0 items-center gap-2">
              <Badge variant="secondary" mono bold size="sm">
                {selected.courseCode}
              </Badge>
              <span className="truncate">{selected.title}</span>
            </span>
          ) : (
            "Select the specific course"
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-80" align="start">
        <Command>
          <CommandInput placeholder="Search course code or title..." />
          <CommandList>
            <CommandEmpty>No courses found</CommandEmpty>
            <CommandGroup>
              {options.map((course) => (
                <CommandItem
                  key={course.id}
                  value={`${course.courseCode} ${course.title}`}
                  onSelect={() => {
                    setOpen(false);
                    onSelect(course);
                  }}
                >
                  <Check
                    className={
                      course.id === selected?.id
                        ? "size-4 opacity-100"
                        : "size-4 opacity-0"
                    }
                  />
                  <span className="shrink-0 whitespace-nowrap font-mono font-bold">
                    {course.courseCode}
                  </span>
                  <span className="truncate" title={course.title}>
                    {course.title}
                  </span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
