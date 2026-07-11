"use client";

import { useState, useMemo } from "react";
import type { CurriculumOption } from "../types/curriculum";

export function useCurriculumFilters(initialCurricula: CurriculumOption[]) {
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedProgram, setSelectedProgram] = useState("all");
  const [viewMode, setViewMode] = useState<"grid" | "list">("list");

  const filteredCurricula = useMemo(() => {
    return initialCurricula.filter((c) => {
      const matchesSearch = c.name.toLowerCase().includes(searchQuery.toLowerCase());
      const matchesProgram = selectedProgram === "all" || c.programId === selectedProgram;
      return matchesSearch && matchesProgram;
    });
  }, [initialCurricula, searchQuery, selectedProgram]);

  return {
    searchQuery,
    setSearchQuery,
    selectedProgram,
    setSelectedProgram,
    viewMode,
    setViewMode,
    filteredCurricula,
  };
}
