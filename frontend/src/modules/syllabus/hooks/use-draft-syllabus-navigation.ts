"use client";

import { useCallback, useMemo, useState } from "react";

import { getDraftLandingSectionIndex } from "@/modules/syllabus/utils/ai-copilot";
import {
  getEditableSections,
  getSectionProgress,
} from "@/modules/syllabus/utils/syllabus-sections";
import type {
  SyllabusContents,
  SyllabusDraft,
} from "@/modules/syllabus/types/syllabus";

export function useDraftSyllabusNavigation(
  syllabi: SyllabusDraft,
  watchedContents: SyllabusContents,
) {
  const structure = syllabi.template.structure;
  const sections = useMemo(() => getEditableSections(structure), [structure]);
  const landingIndex = useMemo(() => getDraftLandingSectionIndex(sections), [sections]);
  const [activeIndex, setActiveIndex] = useState(landingIndex);
  const [prevLandingIndex, setPrevLandingIndex] = useState(landingIndex);
  if (prevLandingIndex !== landingIndex) {
    setPrevLandingIndex(landingIndex);
    setActiveIndex(landingIndex);
  }
  const [prevSectionCount, setPrevSectionCount] = useState(sections.length);
  if (prevSectionCount !== sections.length) {
    setPrevSectionCount(sections.length);
    setActiveIndex((current) =>
      sections.length === 0 ? 0 : Math.min(current, sections.length - 1),
    );
  }
  const activeSection = sections[activeIndex] ?? sections[0];
  const progressBySection = useMemo(
    () =>
      Object.fromEntries(
        sections.map((section) => [section.id, getSectionProgress(section, watchedContents)]),
      ),
    [sections, watchedContents],
  );
  const overallProgress = useMemo(() => {
    const totals = Object.values(progressBySection).reduce(
      (acc, progress) => ({ completed: acc.completed + progress.completed, total: acc.total + progress.total }),
      { completed: 0, total: 0 },
    );
    return totals.total === 0 ? 0 : Math.round((totals.completed / totals.total) * 100);
  }, [progressBySection]);
  const activeProgress = activeSection ? progressBySection[activeSection.id] : undefined;
  const navigateToSection = useCallback(
    (sectionId: string) => {
      const nextIndex = sections.findIndex((section) => section.id === sectionId);
      if (nextIndex !== -1) setActiveIndex(nextIndex);
    },
    [sections],
  );
  const goToPreviousSection = useCallback(() => setActiveIndex((c) => Math.max(0, c - 1)), []);
  const goToNextSection = useCallback(
    () => setActiveIndex((c) => Math.min(sections.length - 1, c + 1)),
    [sections.length],
  );
  return {
    sections,
    activeIndex,
    setActiveIndex,
    activeSection,
    activeProgress,
    progressBySection,
    overallProgress,
    navigateToSection,
    goToPreviousSection,
    goToNextSection,
  };
}
