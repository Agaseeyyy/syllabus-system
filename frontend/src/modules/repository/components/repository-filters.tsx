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

function FilterSelect({
  value,
  onValueChange,
  placeholder,
  triggerClassName,
  options,
}: {
  value: string;
  onValueChange: (value: string) => void;
  placeholder: string;
  triggerClassName: string;
  options: string[];
}) {
  return (
    <Select value={value} onValueChange={onValueChange}>
      <SelectTrigger className={triggerClassName}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          {options.map((option) => (
            <SelectItem key={option} value={option}>
              {option}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );
}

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
    <div className="border-b border-border pb-4">
      <DataViewToolbar
        start={
          <>
            <div className="w-full sm:w-auto sm:min-w-56 sm:max-w-xs flex-1 fluid-sm">
              <InputGroup className="w-full">
                <InputGroupAddon>
                  <InputGroupText>
                    <Search />
                  </InputGroupText>
                </InputGroupAddon>
                <InputGroupInput
                  className="w-full"
                  value={search}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                    onSearchChange(e.target.value)
                  }
                  placeholder="Search repository syllabi..."
                />
              </InputGroup>
            </div>

            <div className="grid grid-cols-1 sm:flex sm:items-center gap-2.5 w-full sm:w-auto">
              <FilterSelect
                value={academicYear}
                onValueChange={onAcademicYearChange}
                placeholder="Academic Year"
                triggerClassName="w-full sm:w-38"
                options={academicYears}
              />
              <FilterSelect
                value={program}
                onValueChange={onProgramChange}
                placeholder="Program"
                triggerClassName="w-full sm:w-44"
                options={programs}
              />
              <FilterSelect
                value={instructor}
                onValueChange={onInstructorChange}
                placeholder="Instructor"
                triggerClassName="w-full sm:w-44"
                options={instructors}
              />
            </div>
          </>
        }
        end={null}
      />
    </div>
  );
}
