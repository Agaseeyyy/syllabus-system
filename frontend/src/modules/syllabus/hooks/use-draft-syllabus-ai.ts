"use client";

import { useCallback, useMemo, useState } from "react";
import { type UseFormReturn } from "react-hook-form";
import { toast } from "sonner";

import { generateSyllabusAiSuggestion } from "@/modules/syllabus/actions/generate-ai-suggestion.action";
import { useSuggestedBooks } from "@/modules/syllabus/hooks/use-suggested-books";
import { isInlineAiCopilotSection } from "@/modules/syllabus/utils/ai-copilot";
import {
  mergeAiSuggestion,
  hasExistingAiTargets,
} from "@/modules/syllabus/utils/mappers/ai-suggestion-merge";
import {
  filterSuggestionToInlineAiCopilotSections,
  pickEditableSuggestionKeys,
} from "@/modules/syllabus/utils/mappers/ai-suggestion-pick";
import type { ReplaceContentConfirm } from "@/modules/syllabus/types/ai";
import type { EditableSyllabusSection } from "@/modules/syllabus/types/editor";
import type {
  SyllabusContents,
  SyllabusDraft,
} from "@/modules/syllabus/types/syllabus";
import type { SyllabusDraftFormValues } from "@/modules/syllabus/types/wizard";

export function useDraftSyllabusAi({
  syllabi,
  form,
  sections,
  normalizeContentsForTemplate,
  setActiveIndex,
}: {
  syllabi: SyllabusDraft;
  form: UseFormReturn<SyllabusDraftFormValues>;
  sections: EditableSyllabusSection[];
  normalizeContentsForTemplate: (contents: SyllabusContents) => SyllabusContents;
  setActiveIndex: (index: number) => void;
}) {
  const editableSectionIds = useMemo(
    () => new Set(sections.map((section) => section.id)),
    [sections],
  );
  const protectedKeys = useMemo(
    () => Object.keys(syllabi.template.lockedFields ?? {}),
    [syllabi.template.lockedFields],
  );
  const [pendingByKey, setPendingByKey] = useState<Partial<SyllabusContents>>({});
  const [isGenerating, setIsGenerating] = useState(false);
  const [fullDraftInstruction, setFullDraftInstruction] = useState("");
  const [selectedSectionIds, setSelectedSectionIds] = useState<string[]>([]);
  const [replaceConfirm, setReplaceConfirm] = useState<ReplaceContentConfirm | null>(null);

  // Suggested-books state (query, results, add-to-references)
  const {
    suggestedBooks,
    isSuggestingBooks,
    suggestBooksError,
    bookQuery,
    setBookQuery,
    suggestBooks,
    addBookToReferences,
    setSuggestedBooks,
  } = useSuggestedBooks(form);

  const pendingAiByKey = useMemo(
    () => filterSuggestionToInlineAiCopilotSections(pendingByKey, sections),
    [pendingByKey, sections],
  );

  const sectionsKey = useMemo(
    () => sections.map((section) => section.id).join("|"),
    [sections],
  );
  const [prevSectionsKey, setPrevSectionsKey] = useState("");
  if (sectionsKey !== prevSectionsKey) {
    setPrevSectionsKey(sectionsKey);
    setPendingByKey((prev) => {
      const cleaned = filterSuggestionToInlineAiCopilotSections(prev, sections);
      return Object.keys(cleaned).length === Object.keys(prev).length
        ? prev
        : cleaned;
    });
    setSelectedSectionIds((prev) =>
      prev.filter((id) => editableSectionIds.has(id)),
    );
  }

  const pendingSuggestionSectionIds = useMemo(
    () => new Set(Object.keys(pendingAiByKey)),
    [pendingAiByKey],
  );

  const reviewPendingSuggestions = useCallback(() => {
    for (let i = 0; i < sections.length; i++) {
      if (pendingAiByKey[sections[i].id] !== undefined) {
        setActiveIndex(i);
        return;
      }
    }
  }, [pendingAiByKey, sections, setActiveIndex]);

  const runGenerate = useCallback(async (): Promise<boolean> => {
    if (syllabi.selectedProgramOutcomes.length === 0) {
      toast.error("Select at least one program outcome first");
      return false;
    }
    const scoped = selectedSectionIds.filter((id) => editableSectionIds.has(id));
    const rawContents = (form.getValues("contents") as Record<string, unknown>) ?? {};
    const mode = scoped.length === 0 ? "full" : "segment";
    const contextSections =
      mode === "segment" && rawContents
        ? Object.fromEntries(Object.entries(rawContents).filter(([k]) => !scoped.includes(k)))
        : undefined;
    setIsGenerating(true);
    const result = await generateSyllabusAiSuggestion({
      syllabusId: syllabi.id,
      mode,
      includeKeys: mode === "segment" ? scoped : undefined,
      contextSections,
      currentContents: normalizeContentsForTemplate(form.getValues("contents")),
      instruction: fullDraftInstruction.trim() || undefined,
      withBookLookup: true,
    });
    setIsGenerating(false);
    if (!result.ok) {
      toast.error(result.error);
      return false;
    }
    const picked = pickEditableSuggestionKeys(result.data.suggestion, editableSectionIds);
    const aiScoped = filterSuggestionToInlineAiCopilotSections(picked, sections);
    const count = Object.keys(aiScoped).length;
    if (count === 0) {
      toast.message("No AI-assisted sections in the response (metadata fields were skipped).");
      return false;
    }
    // If the response includes books, store them for the suggested-books panel
    if (Array.isArray(result.data.books)) {
      setSuggestedBooks(result.data.books);
    }
    setPendingByKey((prev) => ({ ...prev, ...aiScoped }));
    return true;
  }, [
    editableSectionIds,
    form,
    fullDraftInstruction,
    normalizeContentsForTemplate,
    sections,
    selectedSectionIds,
    setSuggestedBooks,
    syllabi.id,
    syllabi.selectedProgramOutcomes.length,
  ]);

  const acceptPendingKey = useCallback(
    (sectionId: string) => {
      const slice = pendingByKey[sectionId];
      if (slice === undefined) return;
      const payload = { [sectionId]: slice };
      const apply = () => {
        const current = form.getValues("contents");
        const next = mergeAiSuggestion(
          current,
          payload,
          syllabi.template.structure,
          protectedKeys,
        );
        form.setValue("contents", next, { shouldDirty: true, shouldTouch: true, shouldValidate: true });
        setPendingByKey((prev) => {
          const nextPending = { ...prev };
          delete nextPending[sectionId];
          return nextPending;
        });
        toast.success("Applied — save the draft to persist.");
      };
      const current = form.getValues("contents");
      if (hasExistingAiTargets(current, payload)) {
        setReplaceConfirm({
          title: "Replace existing content?",
          description: `This will replace the existing content in this section with the AI suggestion.`,
          onConfirm: apply,
        });
        return;
      }
      apply();
    },
    [form, pendingByKey, syllabi.template.structure, protectedKeys],
  );

  const rejectPendingKey = useCallback((sectionId: string) => {
    setPendingByKey((prev) => {
      const nextPending = { ...prev };
      delete nextPending[sectionId];
      return nextPending;
    });
  }, []);

  const acceptAllPending = useCallback(() => {
    if (Object.keys(pendingAiByKey).length === 0) return;
    const apply = () => {
      const current = form.getValues("contents");
      const next = mergeAiSuggestion(
        current,
        pendingAiByKey,
        syllabi.template.structure,
        protectedKeys,
      );
      form.setValue("contents", next, { shouldDirty: true, shouldTouch: true, shouldValidate: true });
      setPendingByKey((prev) => {
        const nextPending = { ...prev };
        for (const k of Object.keys(pendingAiByKey)) delete nextPending[k];
        return nextPending;
      });
      toast.success("Applied all suggestions — save the draft to persist.");
    };
    const current = form.getValues("contents");
    if (hasExistingAiTargets(current, pendingAiByKey)) {
      setReplaceConfirm({
        title: "Replace existing content?",
        description: "Some sections already have content. Replace those fields with all pending AI suggestions?",
        onConfirm: apply,
      });
      return;
    }
    apply();
  }, [form, pendingAiByKey, syllabi.template.structure, protectedKeys]);

  return {
    pendingAiByKey,
    pendingSectionCount: Object.keys(pendingAiByKey).length,
    pendingSuggestionSectionIds,
    isGenerating,
    fullDraftInstruction,
    setFullDraftInstruction,
    selectedSectionIds,
    setSelectedSectionIds,
    replaceConfirm,
    setReplaceConfirm,
    runGenerate,
    acceptPendingKey,
    rejectPendingKey,
    acceptAllPending,
    reviewPendingSuggestions,

    // --- Chunk 4: Suggested books ---
    suggestedBooks,
    isSuggestingBooks,
    suggestBooksError,
    bookQuery,
    setBookQuery,
    suggestBooks,
    addBookToReferences,
  };
}