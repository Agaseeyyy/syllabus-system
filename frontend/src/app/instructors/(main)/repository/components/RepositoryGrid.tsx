"use client";

import { useState, useMemo } from "react";
import { Package } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { RepositoryFilters } from "./RepositoryFilters";
import { RepositoryCard } from "./RepositoryCard";
import { DeprecatedTicker } from "./DeprecatedTicker";
import { staggerContainer, fadeSlideUp } from "@/lib/animations";
import type { RepositoryItem } from "../types";

type Props = {
  items: RepositoryItem[];
  academicYears: string[];
  programs: string[];
  instructors: string[];
};

export function ArchiveGrid({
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

  const filtered = useMemo(() => {
    let result = items;

    if (search.trim()) {
      const q = search.toLowerCase();
      result = result.filter(
        (item) =>
          item.courseCode.toLowerCase().includes(q) ||
          item.title.toLowerCase().includes(q),
      );
    }

    if (academicYear !== "All Years") {
      result = result.filter((item) => item.semester.includes(academicYear));
    }

    if (program !== "All Programs") {
      result = result.filter((item) =>
        item.programs.some((p) => p.name === program),
      );
    }

    if (instructor !== "All Instructors") {
      result = result.filter((item) =>
        item.instructors.some((i) => i.name === instructor),
      );
    }

    result = [...result].sort((a, b) =>
      sortBy === "newest" ? b.id.localeCompare(a.id) : a.id.localeCompare(b.id),
    );

    return result;
  }, [items, search, academicYear, program, instructor, sortBy]);

  return (
    <motion.div
      className="flex flex-col flex-1"
      variants={fadeSlideUp}
      initial="hidden"
      animate="visible"
    >
      <DeprecatedTicker items={items} />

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

      <div className="flex items-center justify-between py-3">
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

      <div className="pb-6">
        <AnimatePresence mode="wait">
          {filtered.length === 0 ? (
            <motion.div
              key="empty"
              variants={fadeSlideUp}
              initial="hidden"
              animate="visible"
              exit={{ opacity: 0, y: -8, transition: { duration: 0.15 } }}
              className="py-20"
            >
              <Empty className="border border-dashed border-border py-12">
                <EmptyHeader>
                  <motion.div
                    initial={{ scale: 0.8, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={{ delay: 0.1, duration: 0.3, ease: "easeOut" }}
                  >
                    <EmptyMedia variant="icon">
                      <Package className="size-4" />
                    </EmptyMedia>
                  </motion.div>
                  <EmptyTitle>No archived records found</EmptyTitle>
                  <EmptyDescription>
                    Try adjusting your filters or search term.
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            </motion.div>
          ) : (
            <motion.div
              key={`grid-${filtered.length}-${search}-${academicYear}-${program}-${instructor}-${sortBy}`}
              className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4"
              variants={staggerContainer}
              initial="hidden"
              animate="visible"
              exit={{ opacity: 0, transition: { duration: 0.15 } }}
            >
              {filtered.map((item) => (
                <RepositoryCard key={item.id} item={item} />
              ))}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.div>
  );
}
