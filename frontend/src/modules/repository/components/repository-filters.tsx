"use client";

import { Search } from "lucide-react";
import { DataViewToolbar } from "@/shared/components/data-display/data-view-toolbar";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@/shared/components/ui/input-group";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";

type RepositoryFiltersProps = {
  search: string;
  onSearchChange: (v: string) => void;
  academicYear: string;
  onAcademicYearChange: (v: string) => void;
  program: string;
  onProgramChange: (v: string) => void;
  instructor: string;
  onInstructorChange: (v: string) => void;
  academicYears: string[];
  programs: string[];
  instructors: string[];
};

export function RepositoryFilters({
  search,
  onSearchChange,
  academicYear,
  onAcademicYearChange,
  program,
  onProgramChange,
  instructor,
  onInstructorChange,
  academicYears,
  programs,
  instructors,
}: RepositoryFiltersProps) {
  return (
    <div className="border-b border-border px-4 py-4 lg:px-6">
      <DataViewToolbar
        start={
          <>
            <div className="w-full sm:w-[220px]">
              <InputGroup>
                <InputGroupAddon>
                  <InputGroupText>
                    <Search />
                  </InputGroupText>
                </InputGroupAddon>
                <InputGroupInput
                  value={search}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                    onSearchChange(e.target.value)
                  }
                  placeholder="Search archived syllabi..."
                />
              </InputGroup>
            </div>

            <Select value={academicYear} onValueChange={onAcademicYearChange}>
              <SelectTrigger className="max-w-40">
                <SelectValue placeholder="Academic Year" />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {academicYears.map((year) => (
                    <SelectItem key={year} value={year}>
                      {year}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>

            <Select value={program} onValueChange={onProgramChange}>
              <SelectTrigger className="max-w-40">
                <SelectValue placeholder="Program" />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {programs.map((cat) => (
                    <SelectItem key={cat} value={cat}>
                      {cat}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>

            <Select value={instructor} onValueChange={onInstructorChange}>
              <SelectTrigger className="max-w-40">
                <SelectValue placeholder="Instructor" />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {instructors.map((inst) => (
                    <SelectItem key={inst} value={inst}>
                      {inst}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </>
        }
        end={null}
      />
    </div>
  );
}
