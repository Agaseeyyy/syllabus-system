"use client";

import { useCallback, useMemo, useState } from "react";
import { type UseFormReturn } from "react-hook-form";
import { toast } from "sonner";

import { generateSyllabusAiSuggestion } from "@/modules/syllabus/actions/generate-ai-suggestion.action";
import { searchBooks } from "@/modules/syllabus/data/search-books";
import { isInlineAiCopilotSection } from "@/modules/syllabus/utils/ai-copilot";
import { toSafeHeaderCase } from "@/shared/utils/utils";
import {
  filterSuggestionToInlineAiCopilotSections,
  pickEditableSuggestionKeys,
} from "@/modules/syllabus/utils/mappers/ai-suggestion-pick";
import {
  mergeAiSuggestion,
  hasExistingAiTargets,
} from "@/modules/syllabus/utils/mappers/ai-suggestion-merge";
import type { ReplaceContentConfirm } from "@/modules/syllabus/types/ai";
import type { EditableSyllabusSection } from "@/modules/syllabus/types/editor";
import type {
  SyllabusContents,
  SyllabusDraft,
} from "@/modules/syllabus/types/syllabus";
import type { SyllabusDraftFormValues } from "@/modules/syllabus/types/wizard";
import type { BookSearchResult } from "@/modules/syllabus/data/search-books";
import { formatBookReference } from "@/modules/syllabus/components/ai-copilot/suggested-books-panel";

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
  const [pendingByKey, setPendingByKey] = useState<Partial<SyllabusContents>>({});
  const [fullDraftBannerCount, setFullDraftBannerCount] = useState<number | null>(null);
  const [generatingSectionId, setGeneratingSectionId] = useState<string | null>(null);
  const [isGeneratingFull, setIsGeneratingFull] = useState(false);
  const [fullDraftInstruction, setFullDraftInstruction] = useState("");
  const [replaceConfirm, setReplaceConfirm] = useState<ReplaceContentConfirm | null>(null);

  // --- Chunk 4: Suggested books ---
  const [suggestedBooks, setSuggestedBooks] = useState<BookSearchResult[]>([]);
  const [isSuggestingBooks, setIsSuggestingBooks] = useState(false);
  const [suggestBooksError, setSuggestBooksError] = useState<string | null>(null);
  const [bookQuery, setBookQuery] = useState("");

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
  }

  const pendingSuggestionSectionIds = useMemo(
    () => new Set(Object.keys(pendingAiByKey)),
    [pendingAiByKey],
  );

  const dismissFullDraftBanner = useCallback(() => setFullDraftBannerCount(null), []);
  const reviewPendingSuggestions = useCallback(() => {
    for (let i = 0; i < sections.length; i++) {
      if (pendingAiByKey[sections[i].id] !== undefined) {
        setActiveIndex(i);
        return;
      }
    }
  }, [pendingAiByKey, sections, setActiveIndex]);

  const regenerateSection = useCallback(
    async (sectionId: string, instruction: string) => {
      const section = sections.find((s) => s.id === sectionId);
      if (!section || !isInlineAiCopilotSection(section)) {
        toast.error("AI section generation isn't available for this part of the syllabus.");
        return;
      }
      if (syllabi.selectedProgramOutcomes.length === 0) {
        toast.error("Select at least one program outcome first");
        return;
      }
      setGeneratingSectionId(sectionId);
      const result = await generateSyllabusAiSuggestion({
        syllabusId: syllabi.id,
        mode: "section",
        targetSection: sectionId,
        currentContents: normalizeContentsForTemplate(form.getValues("contents")),
        instruction: instruction.trim() || undefined,
      });
      setGeneratingSectionId(null);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      const picked = pickEditableSuggestionKeys(result.data.suggestion, editableSectionIds);
      const scoped = filterSuggestionToInlineAiCopilotSections(picked, sections);
      if (Object.keys(scoped).length === 0) {
        toast.message("No editable suggestion returned for this section.");
        return;
      }
      setPendingByKey((prev) => ({ ...prev, ...scoped }));
      toast.success("Suggestion ready — review below.");
    },
    [
      editableSectionIds,
      form,
      normalizeContentsForTemplate,
      sections,
      syllabi.id,
      syllabi.selectedProgramOutcomes.length,
    ],
  );

  // --- Chunk 4: suggestBooks (manual lookup) ---
  const suggestBooks = useCallback(
    async (query: string) => {
      if (!query.trim()) {
        setSuggestBooksError("Enter a search query");
        return;
      }
      setIsSuggestingBooks(true);
      setSuggestBooksError(null);
      const result = await searchBooks(query);
      setIsSuggestingBooks(false);
      if (!result.ok) {
        setSuggestBooksError(result.error);
        return;
      }
      setSuggestedBooks(result.books);
      if (result.books.length === 0) {
        toast.message("No books found for that query.");
      }
    },
    [],
  );

  // --- Chunk 4: addBookToReferences ---
  const addBookToReferences = useCallback(
    (book: BookSearchResult) => {
      const refStr = formatBookReference(book);
      const current = form.getValues("contents");
      const refs = current.references;

      if (Array.isArray(refs)) {
        toast.error(
          "This syllabus uses structured reference rows. Please copy the book details manually.",
        );
        return;
      }

      const updatedRef = refs ? `${refs}\n${refStr}` : refStr;
      const updated = { ...current, references: updatedRef };
      form.setValue("contents", updated, {
        shouldDirty: true,
        shouldTouch: true,
        shouldValidate: true,
      });
      toast.success(`Added "${book.title}" to references`);
    },
    [form],
  );

  const runFullDraftGenerate = useCallback(async (): Promise<boolean> => {
    if (syllabi.selectedProgramOutcomes.length === 0) {
      toast.error("Select at least one program outcome first");
      return false;
    }
    setIsGeneratingFull(true);
    const result = await generateSyllabusAiSuggestion({
      syllabusId: syllabi.id,
      mode: "full",
      currentContents: normalizeContentsForTemplate(form.getValues("contents")),
      instruction: fullDraftInstruction.trim() || undefined,
      withBookLookup: true,
    });
    setIsGeneratingFull(false);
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
    setFullDraftBannerCount(count);
    return true;
  }, [
    editableSectionIds,
    form,
    fullDraftInstruction,
    normalizeContentsForTemplate,
    sections,
    syllabi.id,
    syllabi.selectedProgramOutcomes.length,
  ]);

  const acceptPendingKey = useCallback(
    (sectionId: string) => {
      const sec = sections.find((s) => s.id === sectionId);
      if (!sec || !isInlineAiCopilotSection(sec)) return;
      const slice = pendingByKey[sectionId];
      if (slice === undefined) return;
      const payload = { [sectionId]: slice };
      const apply = () => {
        const current = form.getValues("contents");
        const next = mergeAiSuggestion(current, payload, syllabi.template.structure);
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
          description: `This will replace content in "${toSafeHeaderCase(sectionId)}" with the AI suggestion.`,
          onConfirm: apply,
        });
        return;
      }
      apply();
    },
    [form, pendingByKey, sections, syllabi.template.structure],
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
      const next = mergeAiSuggestion(current, pendingAiByKey, syllabi.template.structure);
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
  }, [form, pendingAiByKey, syllabi.template.structure]);

  return {
    pendingAiByKey,
    pendingSectionCount: Object.keys(pendingAiByKey).length,
    pendingSuggestionSectionIds,
    fullDraftBannerCount:
      Object.keys(pendingAiByKey).length === 0 ? null : fullDraftBannerCount,
    generatingSectionId,
    isGeneratingFull,
    fullDraftInstruction,
    setFullDraftInstruction,
    replaceConfirm,
    setReplaceConfirm,
    regenerateSection,
    acceptPendingKey,
    rejectPendingKey,
    acceptAllPending,
    runFullDraftGenerate,
    dismissFullDraftBanner,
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