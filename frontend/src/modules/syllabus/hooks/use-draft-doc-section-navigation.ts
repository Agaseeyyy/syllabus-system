"use client";

import { useMemo } from "react";

import { buildTemplateDocumentSections, useActiveTemplateSection } from "@/modules/templates";
import type { SyllabusDraft } from "@/modules/syllabus/types/syllabus";

/**
 * Derives the template-driven document-section list and owns which section is
 * active, keeping the `?section=` URL param in sync. The section order is a
 * property of the template, not the form, so it lives apart from the
 * content-form navigation hooks.
 */
export function useDraftDocSectionNavigation({
  structure,
  lockedFields,
  initialSectionId,
}: {
  structure: SyllabusDraft["template"]["structure"];
  lockedFields: SyllabusDraft["template"]["lockedFields"];
  initialSectionId?: string;
}) {
  const docSections = useMemo(() => {
    const rawStructure = structure ?? { variables: [], loops: [] };
    const safeStructure = {
      variables: (rawStructure.variables ?? []).map((v) => ({
        ...v,
        locked: Boolean(v.locked),
      })),
      loops: (rawStructure.loops ?? []).map((l) => ({
        ...l,
        fields: (l.fields ?? []).map((f) => ({
          ...f,
          locked: Boolean(f.locked),
        })),
      })),
      sectionOrder: rawStructure.sectionOrder ?? [],
    };
    return buildTemplateDocumentSections(
      safeStructure as unknown as Parameters<typeof buildTemplateDocumentSections>[0],
      (lockedFields ?? {}) as unknown as Parameters<typeof buildTemplateDocumentSections>[1],
    );
  }, [structure, lockedFields]);

  const {
    activeSection: activeDocSection,
    handleSelectSection: handleSelectDocSection,
  } = useActiveTemplateSection({ sections: docSections, initialSectionId });

  const activeDocIndex = docSections.findIndex((s) => s.id === activeDocSection?.id);
  const canGoPrevious = activeDocIndex > 0;
  const canGoNext = activeDocIndex >= 0 && activeDocIndex < docSections.length - 1;
  const handlePreviousDocSection = () => {
    if (activeDocIndex > 0) handleSelectDocSection(docSections[activeDocIndex - 1].id);
  };
  const handleNextDocSection = () => {
    if (activeDocIndex >= 0 && activeDocIndex < docSections.length - 1) {
      handleSelectDocSection(docSections[activeDocIndex + 1].id);
    }
  };

  return {
    docSections,
    activeDocSection,
    handleSelectDocSection,
    canGoPrevious,
    canGoNext,
    handlePreviousDocSection,
    handleNextDocSection,
  };
}
