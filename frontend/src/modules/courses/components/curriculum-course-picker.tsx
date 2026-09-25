"use client";

import { Check, PlusIcon } from "lucide-react";

import { getOrdinalSuffix } from "@/shared/utils/utils";
import { Button } from "@/shared/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/shared/components/ui/command";
import { cn } from "@/shared/utils/utils";
import type { CurriculumFormValues } from "@/modules/courses/lib/schemas";

export type CourseOption = {
  id: string;
  courseCode: string;
  title: string;
};

type MappedCourse = CurriculumFormValues["courses"][number];

type Props = {
  courses: CourseOption[];
  mappedCourses: MappedCourse[];
  activeYear: number;
  semester: string;
  onCourseSelect: (courseId: string) => void;
};

export function CurriculumCoursePicker({
  courses,
  mappedCourses,
  activeYear,
  semester,
  onCourseSelect,
}: Props) {
  return (
    <div className="p-2 border-t bg-muted/10 shrink-0">
      <Popover>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="w-full bg-background border-dashed hover:bg-muted/40 gap-1"
          >
            <PlusIcon className="size-3" />
            <span>Add Course</span>
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-[min(380px,calc(100vw-2rem))] p-0" align="start">
          <Command>
            <CommandInput placeholder="Search course code or title..." className="h-8 text-xs" />
            <CommandList className="max-h-[250px] overflow-y-auto">
              <CommandEmpty className="py-2 text-xs text-center text-muted-foreground">
                No courses found
              </CommandEmpty>
              <CommandGroup>
                {courses.map((course) => {
                  // A course is selected if it is mapped to ANY semester in the curriculum
                  const mappedEntry = mappedCourses.find((wc) => wc.courseId === course.id);
                  const isSelected = !!mappedEntry;

                  // Show custom message indicating where it's mapped if it's in another semester
                  const isCurrentSemester =
                    mappedEntry &&
                    mappedEntry.yearLevel.includes(activeYear) &&
                    mappedEntry.semester === semester;

                  return (
                    <CommandItem
                      key={course.id}
                      value={`${course.courseCode} ${course.title}`}
                      onSelect={() => onCourseSelect(course.id)}
                      className="text-xs flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <div className="flex items-center min-w-0 flex-1 gap-1.5">
                        <Check
                          className={cn(
                            "size-3.5 shrink-0",
                            isSelected ? "opacity-100" : "opacity-0",
                          )}
                        />
                        <span className="font-mono font-bold shrink-0 whitespace-nowrap">
                          {course.courseCode}
                        </span>
                        <span className="truncate block min-w-0" title={course.title}>
                          {course.title}
                        </span>
                      </div>
                      {isSelected && !isCurrentSemester && (
                        <span className="text-[10px] text-muted-foreground bg-muted border px-1 py-0.5 rounded shrink-0 whitespace-nowrap">
                          Mapped (
                          {mappedEntry.yearLevel
                            .map((lvl) => `${lvl}${getOrdinalSuffix(lvl)}`)
                            .join("/")}{" "}
                          · {mappedEntry.semester})
                        </span>
                      )}
                    </CommandItem>
                  );
                })}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
    </div>
  );
}
