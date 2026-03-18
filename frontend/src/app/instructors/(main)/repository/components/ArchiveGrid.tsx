"use client";

import { useState, useMemo } from "react";
import { Package } from "lucide-react";
import { z } from "zod";
import { motion, AnimatePresence } from "motion/react";
import { ArchiveFilters } from "./ArchiveFilters";
import { ArchiveCard } from "./ArchiveCard";
import { DeprecatedTicker } from "./DeprecatedTicker";
import { staggerContainer, fadeSlideUp } from "@/lib/animations";
import { ArchiveItem } from "../types";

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
    <motion.div
      className="flex flex-col flex-1"
      variants={fadeSlideUp}
      initial="hidden"
      animate="visible"
    >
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
            className="font-semibold text-foreground flex items-center gap-0.5 hover:text-primary transition-colors cursor-pointer"
          >
            {sortBy === "newest" ? "Newest First" : "Oldest First"}
          </button>
        </div>
      </div>

      <div className="px-4 lg:px-6 pb-6">
        <AnimatePresence mode="wait">
          {filtered.length === 0 ? (
            <motion.div
              key="empty"
              variants={fadeSlideUp}
              initial="hidden"
              animate="visible"
              exit={{ opacity: 0, y: -8, transition: { duration: 0.15 } }}
              className="flex flex-col items-center justify-center py-20 text-muted-foreground"
            >
              <motion.div
                initial={{ scale: 0.8, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ delay: 0.1, duration: 0.3, ease: "easeOut" }}
              >
                <Package className="size-10 mb-3 opacity-30" />
              </motion.div>
              <p className="font-medium">No archived records found</p>
              <p className="text-sm mt-1">
                Try adjusting your filters or search term.
              </p>
            </motion.div>
          ) : (
            <motion.div
              key={`grid-${filtered.length}-${search}-${academicYear}-${category}-${instructor}-${sortBy}`}
              className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4"
              variants={staggerContainer}
              initial="hidden"
              animate="visible"
              exit={{ opacity: 0, transition: { duration: 0.15 } }}
            >
              {filtered.map((item) => (
                <ArchiveCard key={item.id} item={item} />
              ))}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.div>
  );
}
