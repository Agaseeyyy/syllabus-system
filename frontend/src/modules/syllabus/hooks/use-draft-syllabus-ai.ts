"use client";

import { useCallback, useMemo, useState, useRef } from "react";
import { type UseFormReturn } from "react-hook-form";
import { toast } from "sonner";

import { startSyllabusGeneration, getSyllabusGenerationJob } from "@/modules/syllabus/actions/generate-ai-suggestion.action";
import { updateSyllabus } from "../actions/update-syllabus.action";
import type { GenerationEvent, GenerationProgress } from "@/modules/syllabus/types/ai";
import { useSuggestedBooks } from "@/modules/syllabus/hooks/use-suggested-books";
import {
  mergeAiSuggestion,
  hasExistingAiTargets,
} from "@/modules/syllabus/utils/mappers/ai-suggestion-merge";
import {
  filterSuggestionToAiCopilotEligibleSections,
  pickEditableSuggestionKeys,
} from "@/modules/syllabus/utils/mappers/ai-suggestion-pick";
import type { ReplaceContentConfirm, SyllabusAiSuggestion } from "@/modules/syllabus/types/ai";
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
    () => syllabi.template.lockedFields ?? {},
    [syllabi.template.lockedFields],
  );
  const [pendingByKey, setPendingByKey] = useState<Partial<SyllabusContents>>({});
  const [pendingRevisions, setPendingRevisions] = useState<Record<string, string | undefined>>({});
  const isApplying = useRef(false);
  const [isApplyingSuggestion, setIsApplyingSuggestion] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [generationProgress, setGenerationProgress] = useState<GenerationProgress | null>(null);
  // Pipeline decision history (guard rejections, library checks, repairs) —
  // kept per-run so the AI panel timeline persists for the session.
  const [generationEvents, setGenerationEvents] = useState<GenerationEvent[]>([]);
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
  } = useSuggestedBooks(form, sections);

  const pendingAiByKey = useMemo(
    () => filterSuggestionToAiCopilotEligibleSections(pendingByKey, sections),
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
      const cleaned = filterSuggestionToAiCopilotEligibleSections(prev, sections);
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

  // instructionOverride lets a caller start the run in the same tick it seeds
  // fullDraftInstruction (e.g. the pending-revision auto-run), avoiding the
  // stale-closure window before the state update re-renders.
  const runGenerate = useCallback(async (
    instructionOverride?: string,
    runOptions?: { isRevision?: boolean; revisionSourceId?: string },
  ): Promise<boolean> => {
    if (syllabi.selectedProgramOutcomes.length === 0) {
      toast.error("Select at least one program outcome first.");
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
    setGenerationProgress(null);
    setGenerationEvents([]);
    const started = await startSyllabusGeneration({
      syllabusId: syllabi.id,
      mode,
      includeKeys: mode === "segment" ? scoped : undefined,
      contextSections,
      currentContents: normalizeContentsForTemplate(form.getValues("contents")),
      instruction: (instructionOverride ?? fullDraftInstruction).trim() || undefined,
      withBookLookup: true,
      isRevision: runOptions?.isRevision,
      revisionSourceId: runOptions?.revisionSourceId,
      standardsRevision: syllabi.standardsRevision ?? undefined,
    });
    if (!started.ok) {
      setIsGenerating(false);
      toast.error(started.error);
      return false;
    }
    // Poll client-side so chunk progress streams into the UI. No client-side
    // deadline: degraded provider windows can push single chunks past 10 min,
    // and the backend expires the job after 30 min (AI_JOB_TTL_MS) which this
    // loop surfaces as a normal failure.
    let data: SyllabusAiSuggestion | null = null;
    let failed: string | null = null;
    // Sections delivered early (partial delivery): pended as they arrive so
    // users review while the grounded half still generates. Recorded so the
    // FINAL result skips them — the user may have accepted/edited/discarded
    // already, and a late overwrite would resurrect reviewed content.
    const partialDeliveredKeys = new Set<string>();
    while (!data && !failed) {
      await new Promise((r) => setTimeout(r, 2000));
      const polled = await getSyllabusGenerationJob(started.jobId);
      if (polled.events.length > 0) setGenerationEvents(polled.events);
      if (!polled.ok) {
        failed = polled.error;
        break;
      }
      if (polled.status === "done") {
        data = { ...polled.result, standardsRevision: polled.result.standardsRevision ?? polled.standardsRevision ?? started.standardsRevision };
        break;
      }
      if (polled.partialSuggestion) {
        const partialPicked = pickEditableSuggestionKeys(
          polled.partialSuggestion,
          editableSectionIds,
        );
        const partialScoped = filterSuggestionToAiCopilotEligibleSections(
          partialPicked,
          sections,
        );
        const newKeys = Object.keys(partialScoped).filter(
          (key) => !partialDeliveredKeys.has(key),
        );
        if (newKeys.length > 0) {
          setPendingRevisions((previous) => ({ ...previous, ...Object.fromEntries(newKeys.map((key) => [key, polled.standardsRevision ?? started.standardsRevision ?? syllabi.standardsRevision ?? undefined])) }));
          setPendingByKey((prev) => ({
            ...prev,
            ...Object.fromEntries(newKeys.map((key) => [key, partialScoped[key]])),
          }));
          for (const key of newKeys) partialDeliveredKeys.add(key);
        }
      }
      if (polled.progress) setGenerationProgress(polled.progress);
    }
    setIsGenerating(false);
    if (!data) {
      toast.error(failed ?? "Generation failed. Try again.");
      return false;
    }
    const picked = pickEditableSuggestionKeys(data.suggestion, editableSectionIds);
    const aiScoped = filterSuggestionToAiCopilotEligibleSections(picked, sections);
    // Late partial overwrite guard: sections the user already reviewed from
    // the early delivery keep their reviewed state — only undelivered
    // sections arrive with the final result.
    const finalScoped = Object.fromEntries(
      Object.entries(aiScoped).filter(([key]) => !partialDeliveredKeys.has(key)),
    ) as typeof aiScoped;
    const count = Object.keys(finalScoped).length;
    if (count === 0 && partialDeliveredKeys.size === 0) {
      toast.message("No AI suggestions available for selected sections. The system skipped metadata fields.");
      return false;
    }
    // If the response includes books, store them for the suggested-books panel
    if (Array.isArray(data.books)) {
      setSuggestedBooks(data.books);
    }
    setPendingByKey((prev) => ({ ...prev, ...finalScoped }));
    setPendingRevisions((previous) => ({ ...previous, ...Object.fromEntries(Object.keys(finalScoped).map((key) => [key, data.standardsRevision ?? syllabi.standardsRevision ?? undefined])) }));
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
    syllabi.standardsRevision,
  ]);

  const acceptPendingKey = useCallback(
    (sectionId: string) => {
      const slice = pendingByKey[sectionId];
      if (slice === undefined) return;
      const payload = { [sectionId]: slice };
      const apply = async () => {
        if (isApplying.current) return;
        isApplying.current = true;
        setIsApplyingSuggestion(true);
        const current = form.getValues("contents");
        const next = mergeAiSuggestion(
          current,
          payload,
          syllabi.template.structure,
          protectedKeys,
        );
        const result = await updateSyllabus(syllabi.id, next, pendingRevisions[sectionId]);
        isApplying.current = false;
        setIsApplyingSuggestion(false);
        if (!result.ok) { toast.error(result.error ?? "Could not apply suggestion. Retry saving."); return; }
        form.reset({ contents: next });
        setPendingByKey((prev) => {
          const nextPending = { ...prev };
          delete nextPending[sectionId];
          return nextPending;
        });
        toast.success("Applied and saved suggestion.");
      };
      const current = form.getValues("contents");
      if (hasExistingAiTargets(current, payload)) {
        setReplaceConfirm({
          title: "Replace existing content?",
          description: "The AI suggestion will replace the existing content in this section. This action cannot be undone.",
          onConfirm: apply,
        });
        return;
      }
      void apply();
    },
    [form, pendingByKey, pendingRevisions, syllabi.id, syllabi.template.structure, protectedKeys],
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
    const apply = async () => {
      if (isApplying.current) return;
      const revisions = new Set(Object.keys(pendingAiByKey).map((key) => pendingRevisions[key]).filter((revision) => revision !== undefined));
      if (revisions.size > 1) { toast.error("Suggestions use different program settings. Generate them again before applying together."); return; }
      isApplying.current = true;
      setIsApplyingSuggestion(true);
      const current = form.getValues("contents");
      const next = mergeAiSuggestion(
        current,
        pendingAiByKey,
        syllabi.template.structure,
        protectedKeys,
      );
      const result = await updateSyllabus(syllabi.id, next, revisions.values().next().value);
      isApplying.current = false;
      setIsApplyingSuggestion(false);
      if (!result.ok) { toast.error(result.error ?? "Could not apply suggestions. Retry saving."); return; }
      form.reset({ contents: next });
      setPendingByKey((prev) => {
        const nextPending = { ...prev };
        for (const k of Object.keys(pendingAiByKey)) delete nextPending[k];
        return nextPending;
      });
      toast.success("Applied and saved all suggestions.");
    };
    const current = form.getValues("contents");
    if (hasExistingAiTargets(current, pendingAiByKey)) {
      setReplaceConfirm({
        title: "Replace existing content?",
        description: "AI suggestions will replace existing content in filled sections. This action cannot be undone.",
        onConfirm: apply,
      });
      return;
    }
    void apply();
  }, [form, pendingAiByKey, pendingRevisions, syllabi.id, syllabi.template.structure, protectedKeys]);

  return {
    isApplyingSuggestion,
    pendingAiByKey,
    pendingSectionCount: Object.keys(pendingAiByKey).length,
    pendingSuggestionSectionIds,
    isGenerating,
    generationProgress,
    generationEvents,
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
