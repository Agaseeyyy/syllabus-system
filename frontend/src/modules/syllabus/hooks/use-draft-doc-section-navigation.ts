"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import { buildTemplateDocumentSections } from "@/modules/templates";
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
      safeStructure as any,
      (lockedFields ?? {}) as any
    );
  }, [structure, lockedFields]);

  const [activeDocSectionId, setActiveDocSectionId] = useState<string>(initialSectionId ?? "");

  useEffect(() => {
    if (docSections.length > 0) {
      setActiveDocSectionId((current) => {
        // 1. If currently active section is still valid, retain it
        if (current && docSections.some((s) => s.id === current)) {
          return current;
        }
        // 2. If initialSectionId from URL/server is valid, use it for initial load
        if (initialSectionId && docSections.some((s) => s.id === initialSectionId)) {
          return initialSectionId;
        }
        // 3. Fallback to the first section
        return docSections[0].id;
      });
    }
  }, [docSections, initialSectionId]);

  const handleSelectDocSection = useCallback((sectionId: string) => {
    setActiveDocSectionId(sectionId);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("section", sectionId);
      window.history.replaceState(null, "", url.toString());
    }
  }, []);

  const activeDocSection = useMemo(() => {
    return docSections.find((s) => s.id === activeDocSectionId) ?? docSections[0];
  }, [docSections, activeDocSectionId]);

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
