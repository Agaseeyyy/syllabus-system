"use client";

import { Check, PlusIcon } from "lucide-react";

import { getOrdinalSuffix } from "@/shared/utils/utils";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/shared/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/shared/components/ui/command";
import { cn } from "@/shared/utils/utils";
import type { ProgramPlanFormValues } from "@/modules/courses/lib/schemas";

export type CourseOption = {
  id: string;
  courseCode: string;
  title: string;
  siasCourseCode?: string | null;
};

type MappedCourse = ProgramPlanFormValues["courses"][number];

type Props = {
  courses: CourseOption[];
  mappedCourses: MappedCourse[];
  activeYear: number;
  semester: string;
  onCourseSelect: (courseId: string) => void;
};

export function ProgramCoursePicker({
  courses,
  mappedCourses,
  activeYear,
  semester,
  onCourseSelect,
}: Props) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" size="sm" className="w-full">
          <PlusIcon />
          <span>Add Course</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-80" align="start">
        <Command>
          <CommandInput placeholder="Search course code or title..." />
          <CommandList>
            <CommandEmpty>No courses found</CommandEmpty>
            <CommandGroup>
              {courses.map((course) => {
                // A course is selected if it is mapped to ANY semester in the program
                const mappedEntry = mappedCourses.find((wc) => wc.courseId === course.id);
                const isSelected = !!mappedEntry;

                // Show where it is mapped if it is in another semester
                const isCurrentSemester =
                  mappedEntry &&
                  mappedEntry.yearLevel.includes(activeYear) &&
                  mappedEntry.semester === semester;

                return (
                  <CommandItem
                    key={course.id}
                    value={`${course.courseCode} ${course.title}`}
                    onSelect={() => onCourseSelect(course.id)}
                    className="flex items-center justify-between"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-2">
                      <Check
                        className={cn(
                          "size-4 shrink-0",
                          isSelected ? "opacity-100" : "opacity-0",
                        )}
                      />
                      <span className="shrink-0 whitespace-nowrap font-mono font-bold">
                        {course.courseCode}
                      </span>
                      <span className="truncate" title={course.title}>
                        {course.title}
                      </span>
                    </div>
                    {isSelected && !isCurrentSemester ? (
                      <Badge variant="secondary" className="shrink-0 whitespace-nowrap">
                        Mapped (
                        {mappedEntry.yearLevel
                          .map((lvl) => `${lvl}${getOrdinalSuffix(lvl)}`)
                          .join("/")}{" "}
                        · {mappedEntry.semester})
                      </Badge>
                    ) : null}
                  </CommandItem>
                );
              })}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
