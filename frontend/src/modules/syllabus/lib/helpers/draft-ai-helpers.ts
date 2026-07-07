"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useForm, type UseFormReturn } from "react-hook-form";
import { toast } from "sonner";

import { generateSyllabusAiSuggestion } from "@/modules/syllabus/actions/syllabus.action";
import { isInlineAiCopilotSection } from "@/modules/syllabus/lib/helpers/ai-copilot-helpers";
import type { EditableSyllabusSection } from "@/modules/syllabus/types";
import {
  filterSuggestionToInlineAiCopilotSections,
  hasExistingAiTargets,
  mergeAiSuggestion,
  pickEditableSuggestionKeys,
} from "@/modules/syllabus/lib/mappers/ai-suggestion-mapper";
import type {
  SyllabusContents,
  SyllabusDraft,
  SyllabusDraftFormValues,
} from "@/modules/syllabus/types";

export type ReplaceContentConfirm = {
  title: string;
  description: string;
  onConfirm: () => void;
};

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

  const pendingAiByKey = useMemo(
    () => filterSuggestionToInlineAiCopilotSections(pendingByKey, sections),
    [pendingByKey, sections],
  );

  useEffect(() => {
    setPendingByKey((prev) => {
      const cleaned = filterSuggestionToInlineAiCopilotSections(prev, sections);
      const prevKeys = Object.keys(prev).sort().join("|");
      const nextKeys = Object.keys(cleaned).sort().join("|");
      if (prevKeys !== nextKeys) return cleaned;
      return prev;
    });
  }, [sections, pendingByKey]);

  useEffect(() => {
    if (Object.keys(pendingAiByKey).length === 0) setFullDraftBannerCount(null);
  }, [pendingAiByKey]);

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
    [editableSectionIds, form, sections, syllabi.id, syllabi.selectedProgramOutcomes.length],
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
    setPendingByKey((prev) => ({ ...prev, ...aiScoped }));
    setFullDraftBannerCount(count);
    return true;
  }, [editableSectionIds, form, fullDraftInstruction, syllabi.id, syllabi.selectedProgramOutcomes.length, sections]);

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
          description: `This will replace content in “${sectionId}” with the AI suggestion.`,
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
    fullDraftBannerCount,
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
  };
}

// Suppress lint: ensure types used
export type _UseForm = UseFormReturn<SyllabusDraftFormValues>;
export type _FormFn = typeof useForm;
