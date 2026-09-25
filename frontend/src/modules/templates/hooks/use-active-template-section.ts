"use client";

import { useCallback, useMemo, useState } from "react";

/**
 * Owns which template document section is active: keeps the selection valid
 * against the section list, syncs the `?section=` URL param on selection, and
 * falls back to the initial (URL/server) section, then the first section.
 * Shared by the template configuration workspace and the syllabus draft form,
 * which build their section lists differently.
 */
export function useActiveTemplateSection<T extends { id: string }>({
  sections,
  initialSectionId,
}: {
  sections: T[];
  initialSectionId?: string;
}) {
  const [selectedSectionId, setSelectedSectionId] = useState<string>(initialSectionId ?? "");

  const handleSelectSection = useCallback((sectionId: string) => {
    setSelectedSectionId(sectionId);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("section", sectionId);
      window.history.replaceState(null, "", url.toString());
    }
  }, []);

  const activeSection = useMemo(() => {
    return (
      sections.find((s) => s.id === selectedSectionId) ??
      (initialSectionId
        ? sections.find((s) => s.id === initialSectionId)
        : undefined) ??
      sections[0]
    );
  }, [sections, selectedSectionId, initialSectionId]);

  return { activeSection, handleSelectSection };
}
