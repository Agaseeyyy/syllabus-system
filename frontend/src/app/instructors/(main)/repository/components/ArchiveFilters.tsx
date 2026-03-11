"use client";

import { Search, SlidersHorizontal, Bell } from "lucide-react";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";

type ArchiveFiltersProps = {
  search: string;
  onSearchChange: (v: string) => void;
  academicYear: string;
  onAcademicYearChange: (v: string) => void;
  category: string;
  onCategoryChange: (v: string) => void;
  instructor: string;
  onInstructorChange: (v: string) => void;
  academicYears: string[];
  categories: string[];
  instructors: string[];
};

export function ArchiveFilters({
  search,
  onSearchChange,
  academicYear,
  onAcademicYearChange,
  category,
  onCategoryChange,
  instructor,
  onInstructorChange,
  academicYears,
  categories,
  instructors,
}: ArchiveFiltersProps) {
  return (
    <div className="flex flex-wrap items-center gap-3 px-4 lg:px-6 py-4 border-b border-border">
      {/* Search Input */}
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground pointer-events-none" />
        <Input
          value={search}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
            onSearchChange(e.target.value)
          }
          placeholder="Search..."
          className="pl-9 w-[220px] bg-background text-foreground border-border"
        />
      </div>

      {/* Academic Year Select */}
      <Select value={academicYear} onValueChange={onAcademicYearChange}>
        <SelectTrigger className="w-[160px] bg-background text-foreground border-border">
          <SelectValue placeholder="Academic Year" />
        </SelectTrigger>
        <SelectContent>
          {academicYears.map((year) => (
            <SelectItem key={year} value={year}>
              {year}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      {/* Category Select */}
      <Select value={category} onValueChange={onCategoryChange}>
        <SelectTrigger className="w-[160px] bg-background text-foreground border-border">
          <SelectValue placeholder="Category" />
        </SelectTrigger>
        <SelectContent>
          {categories.map((cat) => (
            <SelectItem key={cat} value={cat}>
              {cat}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      {/* Instructor Select */}
      <Select value={instructor} onValueChange={onInstructorChange}>
        <SelectTrigger className="w-[160px] bg-background text-foreground border-border">
          <SelectValue placeholder="Instructor" />
        </SelectTrigger>
        <SelectContent>
          {instructors.map((inst) => (
            <SelectItem key={inst} value={inst}>
              {inst}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      {/* Right-side actions */}
      <div className="ml-auto flex items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          className="gap-2 border-border text-foreground"
        >
          <SlidersHorizontal className="size-4" />
          More Filters
        </Button>

        <Button variant="ghost" size="icon" className="text-foreground">
          <Bell className="size-4" />
          <span className="sr-only">Notifications</span>
        </Button>
      </div>
    </div>
  );
}
