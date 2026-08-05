"use client";

import { useState } from "react";
import { RepositoryFilters } from "./repository-filters";
import { RepositoryCard } from "./repository-card";
import { RepositoryGridEmpty } from "./repository-grid-empty";
import { RepositoryGridSort } from "./repository-grid-sort";
import { filterRepositoryItems } from "@/modules/repository/utils/repository-filters";
import type { RepositoryItem } from "@/modules/repository/types/repository";

type Props = {
  items: RepositoryItem[];
  academicYears: string[];
  programs: string[];
  instructors: string[];
};

export function RepositoryGrid({
  items,
  academicYears,
  programs,
  instructors,
}: Props) {
  const [search, setSearch] = useState("");
  const [academicYear, setAcademicYear] = useState("All Years");
  const [program, setProgram] = useState("All Programs");
  const [instructor, setInstructor] = useState("All Instructors");
  const [sortBy, setSortBy] = useState<"newest" | "oldest">("newest");

  const filtered = filterRepositoryItems(items, {
    search,
    academicYear,
    program,
    instructor,
    sortBy,
  });

  return (
    <div className="flex flex-col flex-1">
      <RepositoryFilters
        search={search}
        onSearchChange={setSearch}
        academicYear={academicYear}
        onAcademicYearChange={setAcademicYear}
        program={program}
        onProgramChange={setProgram}
        instructor={instructor}
        onInstructorChange={setInstructor}
        academicYears={academicYears}
        programs={programs}
        instructors={instructors}
      />

      <RepositoryGridSort
        count={filtered.length}
        sortBy={sortBy}
        onSortToggle={() => setSortBy(sortBy === "newest" ? "oldest" : "newest")}
      />

      <div className="pb-6">
        {filtered.length === 0 ? (
          <RepositoryGridEmpty />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
            {filtered.map((item) => (
              <RepositoryCard key={item.id} item={item} candidates={items} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
