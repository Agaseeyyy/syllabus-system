"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import { RepositoryFilters } from "./repository-filters";
import { RepositoryCard } from "./repository-card";
import { RepositoryGridEmpty } from "./repository-grid-empty";
import { RepositoryGridSort } from "./repository-grid-sort";
import { filterRepositoryItems } from "@/modules/repository/lib/helpers/repository-filters";
import { staggerContainer, fadeSlideUp } from "@/shared/lib/animations";
import type { RepositoryItem } from "@/modules/repository/types/repository";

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

  const filtered = filterRepositoryItems(items, {
    search,
    academicYear,
    program,
    instructor,
    sortBy,
  });

  return (
    <motion.div
      className="flex flex-col flex-1"
      variants={fadeSlideUp}
      initial="hidden"
      animate="visible"
    >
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
        <AnimatePresence mode="wait">
          {filtered.length === 0 ? (
            <RepositoryGridEmpty />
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
                <RepositoryCard key={item.id} item={item} candidates={items} />
              ))}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.div>
  );
}