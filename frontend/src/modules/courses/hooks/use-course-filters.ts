"use client";

import { useState, useMemo } from "react";
import type { AdminCourse } from "../types/curriculum";

export function useCourseFilters(initialCourses: AdminCourse[]) {
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCurriculum, setSelectedCurriculum] = useState("all");
  const [viewMode, setViewMode] = useState<"grid" | "list">("list");

  const filteredCourses = useMemo(() => {
    return initialCourses.filter((course) => {
      const matchesSearch =
        course.courseCode.toLowerCase().includes(searchQuery.toLowerCase()) ||
        course.title.toLowerCase().includes(searchQuery.toLowerCase());

      const matchesCurriculum =
        selectedCurriculum === "all" ||
        course.curriculum.some((c) => c.curriculumId === selectedCurriculum);

      return matchesSearch && matchesCurriculum;
    });
  }, [initialCourses, searchQuery, selectedCurriculum]);

  return {
    searchQuery,
    setSearchQuery,
    selectedCurriculum,
    setSelectedCurriculum,
    viewMode,
    setViewMode,
    filteredCourses,
  };
}
