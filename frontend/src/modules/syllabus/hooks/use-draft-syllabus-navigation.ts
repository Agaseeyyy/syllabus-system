"use client";

import { useCallback, useMemo, useState } from "react";

import { getDraftLandingSectionIndex } from "@/modules/syllabus/utils/ai-copilot";
import { groupManagedSignatoryVariables } from "@/modules/templates";
import {
  getEditableSections,
  getSectionProgress,
} from "@/modules/syllabus/utils/syllabus-sections";
import type { EditableSyllabusSection } from "@/modules/syllabus/types/editor";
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
  const groupedByTitle = useMemo(() => {
    const map = new Map<string, EditableSyllabusSection[]>();
    for (const s of sections) {
      const title = (s.sectionTitle as string | undefined) ?? "General Fields";
      // loops without sectionTitle will also bucket under "General Fields" or their own title
      // keep order of first appearance
      if (!map.has(title)) map.set(title, []);
      map.get(title)!.push(s);
    }
    return map;
  }, [sections]);

  const [activeGroupTitle, setActiveGroupTitle] = useState<string | null>(null);

  const activeSection = sections[activeIndex] ?? sections[0];
  const activeGroupSections = useMemo(() => {
    if (!activeGroupTitle) return null;
    return groupedByTitle.get(activeGroupTitle) ?? null;
  }, [activeGroupTitle, groupedByTitle]);

  const progressBySection = useMemo(
    () => {
      const sectionsById = new Map(sections.map((section) => [section.id, section]));
      const designationByName = new Map<string, string>();
      const designationNames = new Set<string>();
      for (const { variable, designation } of groupManagedSignatoryVariables(structure.variables ?? [])) {
        if (!designation) continue;
        designationByName.set(variable.name, designation.name);
        designationNames.add(designation.name);
      }

      return Object.fromEntries(
        sections.map((section) => {
          if (designationNames.has(section.id)) {
            return [section.id, { completed: 0, total: 0, status: "done" as const }];
          }

          const designationName = designationByName.get(section.id);
          if (!designationName) return [section.id, getSectionProgress(section, watchedContents)];

          const nameProgress = getSectionProgress(section, watchedContents);
          const designationSection = sectionsById.get(designationName);
          const designationProgress = designationSection
            ? getSectionProgress(designationSection, watchedContents)
            : { completed: 1, total: 1, status: "done" as const };
          const isComplete =
            nameProgress.completed === nameProgress.total &&
            designationProgress.completed === designationProgress.total;

          return [section.id, {
            completed: isComplete ? 1 : 0,
            total: 1,
            status: isComplete ? "done" as const : "empty" as const,
          }];
        }),
      );
    },
    [sections, structure.variables, watchedContents],
  );
  const overallProgress = useMemo(() => {
    const totals = Object.values(progressBySection).reduce(
      (acc, progress) => ({ completed: acc.completed + progress.completed, total: acc.total + progress.total }),
      { completed: 0, total: 0 },
    );
    return totals.total === 0 ? 0 : Math.round((totals.completed / totals.total) * 100);
  }, [progressBySection]);

  /** Sections with at least one unfilled field — drives the Submit-for-Review gate. */
  const incompleteSections = useMemo(
    () =>
      sections
        .filter((section) => progressBySection[section.id]?.completed < progressBySection[section.id]?.total)
        .map((section) => (section.sectionTitle as string | undefined) ?? "General Fields")
        .filter((title, index, all) => all.indexOf(title) === index),
    [sections, progressBySection],
  );
  const activeProgress = activeSection ? progressBySection[activeSection.id] : undefined;
  const navigateToSection = useCallback(
    (sectionId: string) => {
      const nextIndex = sections.findIndex((section) => section.id === sectionId);
      if (nextIndex !== -1) {
        setActiveGroupTitle(null);
        setActiveIndex(nextIndex);
      }
    },
    [sections],
  );
  const navigateToGroup = useCallback(
    (title: string) => {
      const group = groupedByTitle.get(title);
      if (!group || group.length === 0) return;
      setActiveGroupTitle(title);
      // keep activeIndex on first item of group for footer / initial selection if needed
      const firstId = group[0].id;
      const idx = sections.findIndex((s) => s.id === firstId);
      if (idx !== -1) setActiveIndex(idx);
    },
    [groupedByTitle, sections],
  );
  const goToPreviousSection = useCallback(() => {
    if (activeGroupTitle) {
      // previous group
      const titles = Array.from(groupedByTitle.keys());
      const idx = titles.indexOf(activeGroupTitle);
      if (idx > 0) {
        navigateToGroup(titles[idx - 1]);
        return;
      }
      // fallback to section navigation
      setActiveGroupTitle(null);
    }
    setActiveIndex((c) => Math.max(0, c - 1));
  }, [activeGroupTitle, groupedByTitle, navigateToGroup]);
  const goToNextSection = useCallback(
    () => {
      if (activeGroupTitle) {
        const titles = Array.from(groupedByTitle.keys());
        const idx = titles.indexOf(activeGroupTitle);
        if (idx !== -1 && idx < titles.length - 1) {
          navigateToGroup(titles[idx + 1]);
          return;
        }
        setActiveGroupTitle(null);
      }
      setActiveIndex((c) => Math.min(sections.length - 1, c + 1));
    },
    [sections.length, activeGroupTitle, groupedByTitle, navigateToGroup],
  );
  return {
    sections,
    activeIndex,
    setActiveIndex,
    activeSection,
    activeGroupTitle,
    activeGroupSections,
    groupedByTitle,
    activeProgress,
    progressBySection,
    overallProgress,
    incompleteSections,
    navigateToSection,
    navigateToGroup,
    goToPreviousSection,
    goToNextSection,
  };
}
