"use client";

import { useState, useMemo } from "react";
import { z } from "zod";
import { ArchiveFilters } from "./ArchiveFilters";
import { ArchiveCard } from "./ArchiveCard";
import { DeprecatedTicker } from "./DeprecatedTicker";

export const apiArchiveItemSchema = z.object({
  id: z.string(),
  courses: z.object({
    courseCode: z.string(),
    title: z.string(),
  }),
  semester: z.string(),
  status: z.enum(["PENDING", "DRAFT", "REVISION", "APPROVED"]),
  archived: z.boolean().nullable(),
  deprecated: z.boolean().nullable(),
  instructors: z
    .array(
      z.object({
        id: z.string(),
        name: z.string(),
        image: z.string().nullable().optional(),
      }),
    )
    .default([]),
  programs: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
    }),
  ),
});

export const apiArchiveSchema = z.array(apiArchiveItemSchema);
export type ApiArchiveItem = z.infer<typeof apiArchiveItemSchema>;

type Props = {
  items: unknown[];
  academicYears: string[];
  categories: string[];
  instructors: string[];
};

function getInstructorInitials(name?: string) {
  if (!name) return "NA";
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

function normalizeItem(item: ApiArchiveItem): ArchiveItem {
  const firstInstructor = item.instructors?.[0];

  const cardStatus =
    item.deprecated === true
      ? "Deprecated"
      : item.archived === true
        ? "Archived"
        : "Finalized";

  return {
    id: item.id,
    courseCode: item.courses.courseCode,
    courseTitle: item.courses.title,
    semester: item.semester,
    version: "v 1.0",
    status: cardStatus,
    instructorInitials: getInstructorInitials(firstInstructor?.name),
    instructorColor: "primary",
    category: item.programs?.[0]?.name ?? "GEN",
  };
}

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

  const parsedItems = useMemo(() => {
    const parsed = apiArchiveSchema.safeParse(items);
    if (!parsed.success) {
      console.error(
        "ArchiveGrid input validation failed:",
        parsed.error.flatten(),
      );
      return [] as ApiArchiveItem[];
    }
    return parsed.data;
  }, [items]);

  const normalized = useMemo(
    () => parsedItems.map(normalizeItem),
    [parsedItems],
  );

  const filtered = useMemo(() => {
    let result = normalized.filter(
      (item) => item.status === "Archived" || item.status === "Deprecated",
    );

    if (search.trim()) {
      const q = search.toLowerCase();
      result = result.filter(
        (item) =>
          item.courseCode.toLowerCase().includes(q) ||
          item.courseTitle.toLowerCase().includes(q),
      );
    }

    if (academicYear !== "All Years") {
      result = result.filter((item) => item.semester.includes(academicYear));
    }

    if (category !== "All Categories") {
      result = result.filter((item) => item.category === category);
    }

    if (instructor !== "All Instructors") {
      result = result.filter((item) => item.instructorInitials === instructor);
    }

    result = [...result].sort((a, b) =>
      sortBy === "newest" ? b.id.localeCompare(a.id) : a.id.localeCompare(b.id),
    );

    return result;
  }, [normalized, search, academicYear, category, instructor, sortBy]);

  return (
    <div className="flex flex-col flex-1">
      <DeprecatedTicker items={normalized} />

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
          </button>
        </div>
      </div>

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
