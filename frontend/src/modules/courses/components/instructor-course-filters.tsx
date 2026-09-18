"use client";

import { usePathname, useRouter } from "next/navigation";
import { XIcon } from "lucide-react";

import {
  ALL_FILTER_VALUE,
  hasActiveFilters,
  type InstructorCourseFilters,
} from "@/modules/courses/utils/instructor-course-filters";
import { DataViewToolbar } from "@/shared/components/data-display/data-view-toolbar";
import { Button } from "@/shared/components/ui/button";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";

type Props = {
  filters: InstructorCourseFilters;
  defaults: InstructorCourseFilters;
  semesterOptions: string[];
  curriculumOptions: { id: string; name: string }[];
  yearLevelOptions: number[];
};

/**
 * Toolbar filters that live in the URL so the course list stays server-rendered.
 * A value equal to its default is left out of the query.
 */
export function InstructorCourseFiltersBar({
  filters,
  defaults,
  semesterOptions,
  curriculumOptions,
  yearLevelOptions,
}: Props) {
  const router = useRouter();
  const pathname = usePathname();

  function apply(next: InstructorCourseFilters) {
    const params = new URLSearchParams();
    if (next.semester !== defaults.semester) params.set("semester", next.semester);
    if (next.curriculumId !== defaults.curriculumId) params.set("curriculum", next.curriculumId);
    if (next.yearLevel !== defaults.yearLevel) params.set("year", next.yearLevel);

    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }

  const isFiltered = hasActiveFilters(filters, defaults);

  return (
    <div className={isFiltered ? "border-b border-border pb-4" : undefined}>
      <DataViewToolbar
        start={
          <div className="grid grid-cols-1 gap-2.5 sm:flex sm:items-center sm:w-auto">
            <Select
              value={filters.semester}
              onValueChange={(semester) => apply({ ...filters, semester })}
            >
              <SelectTrigger className="w-full sm:w-44">
                <SelectValue placeholder="Semester" />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value={ALL_FILTER_VALUE}>All semesters</SelectItem>
                  {semesterOptions.map((semester) => (
                    <SelectItem key={semester} value={semester}>
                      {semester}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>

            <Select
              value={filters.curriculumId}
              onValueChange={(curriculumId) => apply({ ...filters, curriculumId })}
            >
              <SelectTrigger className="w-full sm:w-56">
                <SelectValue placeholder="Curriculum" />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value={ALL_FILTER_VALUE}>All curricula</SelectItem>
                  {curriculumOptions.map((curriculum) => (
                    <SelectItem key={curriculum.id} value={curriculum.id}>
                      {curriculum.name}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>

            <Select
              value={filters.yearLevel}
              onValueChange={(yearLevel) => apply({ ...filters, yearLevel })}
            >
              <SelectTrigger className="w-full sm:w-40">
                <SelectValue placeholder="Year Level" />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value={ALL_FILTER_VALUE}>All year levels</SelectItem>
                  {yearLevelOptions.map((level) => (
                    <SelectItem key={level} value={String(level)}>
                      {`Year ${level}`}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </div>
        }
        end={
          isFiltered ? (
            <Button
              size="sm"
              variant="ghost"
              className="gap-1.5 text-xs"
              onClick={() => apply(defaults)}
            >
              <XIcon className="size-3.5" />
              Clear filters
            </Button>
          ) : null
        }
      />
    </div>
  );
}
