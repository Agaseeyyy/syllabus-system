"use client";

import { useState, useMemo } from "react";
import { ArchiveFilters } from "./ArchiveFilters";
import { ArchiveCard } from "./ArchiveCard";
import { DeprecatedTicker } from "./DeprecatedTicker";
import type { ArchiveItem } from "../types";

type Props = {
  items: ArchiveItem[];
  academicYears: string[];
  categories: string[];
  instructors: string[];
};

export function ArchiveGrid({
  items,
  academicYears,
  categories,
  instructors,
}: Props) {
  const [search, setSearch] = useState("");
  const [academicYear, setAcademicYear] = useState("All Years");
  const [category, setCategory] = useState("All Categories");
  const [instructor, setInstructor] = useState("All Instructors");
  const [sortBy, setSortBy] = useState<"newest" | "oldest">("newest");

  const filtered = useMemo(() => {
    return items.filter((item) => {
      const matchesSearch =
        !search ||
        item.courseCode.toLowerCase().includes(search.toLowerCase()) ||
        item.courseTitle.toLowerCase().includes(search.toLowerCase());
      const matchesYear =
        academicYear === "All Years" ||
        item.semester.includes(academicYear.replace("-", "-"));
      const matchesCategory =
        category === "All Categories" || item.category === category;
      const matchesInstructor =
        instructor === "All Instructors" ||
        item.instructorInitials === instructor;
      return (
        matchesSearch && matchesYear && matchesCategory && matchesInstructor
      );
    });
  }, [items, search, academicYear, category, instructor]);

  return (
    <div className="flex flex-col flex-1">
      {/* Deprecated records ticker */}
      <DeprecatedTicker items={items} />

      {/* Filter bar */}
      <ArchiveFilters
        search={search}
        onSearchChange={setSearch}
        academicYear={academicYear}
        onAcademicYearChange={setAcademicYear}
        category={category}
        onCategoryChange={setCategory}
        instructor={instructor}
        onInstructorChange={setInstructor}
        academicYears={academicYears}
        categories={categories}
        instructors={instructors}
      />

      {/* Results meta row */}
      <div className="flex items-center justify-between px-4 lg:px-6 py-3">
        <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
          {filtered.length} Archived Records Found
        </span>
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <span>Sort By:</span>
          <button
            onClick={() => setSortBy(sortBy === "newest" ? "oldest" : "newest")}
            className="font-semibold text-foreground flex items-center gap-0.5 hover:text-primary transition-colors"
          >
            {sortBy === "newest" ? "Newest First" : "Oldest First"}
            <svg
              className="size-3 ml-0.5"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M8 9l4-4 4 4M16 15l-4 4-4-4"
              />
            </svg>
          </button>
        </div>
      </div>

      {/* Cards grid */}
      <div className="px-4 lg:px-6 pb-6">
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-muted-foreground">
            <span className="text-4xl mb-3">📭</span>
            <p className="font-medium">No archived records found</p>
            <p className="text-sm mt-1">
              Try adjusting your filters or search term.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
            {filtered.map((item) => (
              <ArchiveCard key={item.id} item={item} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
