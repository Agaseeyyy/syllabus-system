"use client";

import { useCallback, useMemo, useState, useRef, useEffect } from "react";
import { useWatch, type UseFormReturn } from "react-hook-form";
import { toast } from "sonner";
import { restoreRichTextReviewUnit, type ClarificationOption } from "@syllabus-system/shared";
import { getScheduleReviewSections } from "../utils/ai-schedule-review";
import { toReviewChanges } from "../utils/mappers/ai-proposal-review";

import {
  startSyllabusGeneration,
  getSyllabusGenerationJob,
} from "@/modules/syllabus/actions/generate-ai-suggestion.action";
import { applyAiUpdateProposal } from "../actions/apply-ai-update.action";
import { resolveClarification } from "../actions/resolve-clarification.action";
import { updateSyllabus } from "../actions/update-syllabus.action";
import { fetchPendingProposals } from "@/modules/syllabus/data/fetch-pending-proposals";
import type { AutoSaveFlushResult } from "@/modules/syllabus/hooks/use-auto-save";
import type {
  AiClarification,
  AiUpdateProposal,
  CopilotStructuredRequest,
  GenerationEvent,
  GenerationProgress,
  LinkedUpdateFinding,
  ReplaceContentConfirm,
  SyllabusAiSuggestion,
  TerminalClarification,
  TerminalClarificationChoice,
} from "@/modules/syllabus/types/ai";
import { buildTerminalClarificationRerun, isKnownTerminalClarification } from "@/modules/syllabus/utils/terminal-clarification";
import { useSuggestedBooks } from "@/modules/syllabus/hooks/use-suggested-books";
import type { BookSearchResult } from "@/modules/syllabus/data/search-books";
import {
  mergeAiSuggestion,
  hasAiAuthoredContent,
} from "@/modules/syllabus/utils/mappers/ai-suggestion-merge";
import {
  filterSuggestionToAiCopilotEligibleSections,
  pickEditableSuggestionKeys,
} from "@/modules/syllabus/utils/mappers/ai-suggestion-pick";
import type { EditableSyllabusSection } from "@/modules/syllabus/types/editor";
import type {
  SyllabusContents,
  SyllabusDraft,
} from "@/modules/syllabus/types/syllabus";
import type { SyllabusDraftFormValues } from "@/modules/syllabus/types/wizard";

/**
 * Single review boundary (handoff §64): delegate to the shared adapter so the
 * poll-success and reload-hydration paths derive identical previews. Ops-shaped
 * `changes.values[]` becomes the same section string the diff renderer expects;
 * standard proposals are passed through byte-for-byte.
 */
function deriveSuggestionPreviewFromProposal(
  proposal: AiUpdateProposal | null | undefined,
  currentContents?: Partial<SyllabusContents> | null,
): Partial<SyllabusContents> {
  return toReviewChanges(proposal, currentContents);
}

export function useDraftSyllabusAi({
  syllabi,
  form,
  sections,
  normalizeContentsForTemplate,
  setActiveIndex,
  onReviewSection,
  drainInflightSaves,
  flushSave,
  pauseSaveRef,
  currentUpdatedAt: externalUpdatedAt,
  onUpdatedAtChange,
}: {
  syllabi: SyllabusDraft;
  form: UseFormReturn<SyllabusDraftFormValues>;
  sections: EditableSyllabusSection[];
  normalizeContentsForTemplate: (contents: SyllabusContents) => SyllabusContents;
  setActiveIndex: (index: number) => void;
  onReviewSection: (sectionId: string) => void;
  drainInflightSaves?: () => Promise<string | void>;
  flushSave?: (
    fieldKey?: string | null,
    expectedUpdatedAt?: string,
    force?: boolean,
  ) => Promise<AutoSaveFlushResult | null>;
  pauseSaveRef?: { current: boolean };
  currentUpdatedAt?: string;
  onUpdatedAtChange?: (newUpdatedAt: string) => void;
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
  const [currentProposal, setCurrentProposal] = useState<AiUpdateProposal | null>(null);
  const proposalRef = useRef<AiUpdateProposal | null>(null);
  const [clarificationPrompt, setClarificationPrompt] = useState<string | null>(null);
  // PROMPT-ONLY terminal clarification (handoff §50): the structured descriptor
  // on a FAILED job, before any proposal exists. Drives the fix-it choice buttons.
  const [terminalClarification, setTerminalClarification] = useState<TerminalClarification | null>(null);
  // A finished edit can leave a related section describing the same weeks
  // differently. Surfaced as its own offer: the user asks for that write.
  const [linkedUpdates, setLinkedUpdates] = useState<LinkedUpdateFinding[]>([]);
  // Questions answered locally ("exclude") do not need another request; the
  // proposal already excludes that book. Tracked per question id so a new run
  // starts with a clean question surface.
  const [resolvedClarificationKeys, setResolvedClarificationKeys] = useState<string[]>([]);
  // The job error in full: event messages are summarised for the progress log,
  // and a failure reason cut at a fixed width reads as a broken sentence.
  const [failureMessage, setFailureMessage] = useState<string | null>(null);
  // §63: neutral terminal outcomes (ALREADY_SATISFIED) share the failed job
  // shape but must not render as a red error toast/card.
  const [generationReasonCode, setGenerationReasonCode] = useState<string | null>(null);
  const [latestRequest, setLatestRequest] = useState<string | null>(null);
  // §145 — the content proposal reaches `done` first; a references proposal
  // is attached to the same job later. Both stay separate and immutably
  // reviewable; the second is staged only after the first is applied.
  const [citationsPending, setCitationsPending] = useState(false);
  const [citationsError, setCitationsError] = useState<string | null>(null);
  const deferredReferencesRef = useRef<AiUpdateProposal | null>(null);

  const currentUpdatedAtRef = useRef<string>(
    externalUpdatedAt ?? syllabi.updatedAt ?? "",
  );

  useEffect(() => {
    if (externalUpdatedAt !== undefined) {
      currentUpdatedAtRef.current = externalUpdatedAt;
    }
  }, [externalUpdatedAt]);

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

  // Lifecycle resurrection guards: track keys/groups that have been delivered,
  // accepted, or rejected so subsequent/final polls never resurrect them.
  const acceptedSectionKeys = useRef<Set<string>>(new Set());
  const rejectedSectionKeys = useRef<Set<string>>(new Set());
  const acceptedGroupIds = useRef<Set<string>>(new Set());
  const partialDeliveredKeys = useRef<Set<string>>(new Set());

  // Suggested-books state (query, results, multi-selection, targets, append)
  const {
    suggestedBooks,
    isSuggestingBooks,
    suggestBooksError,
    bookQuery,
    setBookQuery,
    sourceFilter,
    setSourceFilter,
    suggestBooks,
    addSources,
    checkedBookIds,
    checkedBooks,
    toggleCheckedBook,
    toggleCheckAll,
    isChecked,
    targetBooks,
    exclusiveBooks,
    setExclusiveBooks,
    removeTargetBook,
    clearTargetBooks,
    isTargeted,
    setSuggestedBooks,
  } = useSuggestedBooks(syllabi.id);

  const visibleContents = useWatch({ control: form.control, name: "contents" });
  const pendingAiByKey = useMemo(
    () => filterSuggestionToAiCopilotEligibleSections(pendingByKey, sections, visibleContents),
    [pendingByKey, sections, visibleContents],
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
        onReviewSection(sections[i].id);
        return;
      }
    }
  }, [pendingAiByKey, sections, setActiveIndex, onReviewSection]);

  // §145 — stage the second (references-only) proposal through the SAME review
  // surface as every other proposal. No new UI: `currentProposal`/`pendingByKey`
  // are the existing pending-updates contracts, so two applies reuse one flow.
  const stageReferencesProposal = useCallback((proposal: AiUpdateProposal) => {
    setCurrentProposal(proposal);
    proposalRef.current = proposal;
    const preview = pickEditableSuggestionKeys(
      deriveSuggestionPreviewFromProposal(proposal, form.getValues("contents")),
      editableSectionIds,
    );
    const scoped = filterSuggestionToAiCopilotEligibleSections(preview, sections, form.getValues("contents"));
    if (Object.keys(scoped).length > 0) setPendingByKey(prev => ({ ...prev, ...scoped }));
  }, [editableSectionIds, form, sections]);

  // instructionOverride lets a caller start the run in the same tick it seeds
  // fullDraftInstruction (e.g. the pending-revision auto-run), avoiding the
  // stale-closure window before the state update re-renders.
  const runGenerate = useCallback(
    async (
      instructionOverride?: string,
      runOptions?: {
        isRevision?: boolean;
        revisionSourceId?: string;
        resumeJobId?: string;
        structuredRequest?: CopilotStructuredRequest;
        ignoreSelection?: boolean;
        /** Scope "Auto": no sections selected; SAM chooses the bounded scope. */
        auto?: boolean;
        /** Force an explicit segment scope for a prompt-only clarification rerun (§50). */
        includeKeys?: string[];
        /** Follow-up requests may target exactly the books a question names. */
        selectedBookIds?: string[];
        /** §49: ids the instructor knowingly includes without evidence support. */
        overrideEvidenceForBookIds?: string[];
      },
    ): Promise<boolean> => {
      if (syllabi.selectedProgramOutcomes.length === 0) {
        toast.error("Select at least one program outcome first.");
        return false;
      }

      // Reset lifecycle resurrection trackers for a fresh generation run
      acceptedSectionKeys.current.clear();
      rejectedSectionKeys.current.clear();
      acceptedGroupIds.current.clear();
      partialDeliveredKeys.current.clear();
      // The proposal is dropped below, so its preview must go with it. Left on
      // screen it reads as the new run's result: the editor keeps showing the
      // previous suggestion and the ready banner stays actionable while SAM is
      // still generating.
      setPendingByKey({});
      setPendingRevisions({});
      setClarificationPrompt(null);
      setTerminalClarification(null);
      setLatestRequest((instructionOverride ?? fullDraftInstruction).trim() || "Generate the selected syllabus sections.");
      setCurrentProposal(null);
      proposalRef.current = null;
      setCitationsPending(false);
      setCitationsError(null);
      deferredReferencesRef.current = null;
      setLinkedUpdates([]);
      setResolvedClarificationKeys([]);

      // 1. DRAIN & FLUSH SAVE COORDINATION BEFORE GENERATION
      // Route through the shared autosave flush (single-flight) so background
      // autosaves cannot race it; flushSave reconciles edits typed during the
      // save onto the canonical baseline instead of clobbering them.
      if (drainInflightSaves && !runOptions?.resumeJobId) {
        const savedVersion = await drainInflightSaves();
        if (savedVersion) currentUpdatedAtRef.current = savedVersion;
      }

      if (runOptions?.isRevision) {
        const { _revisionMeta: _consumed, ...contents } = form.getValues("contents") ?? {};
        form.setValue("contents", contents as SyllabusContents, { shouldDirty: true });
      }

      if (flushSave && !runOptions?.resumeJobId && (form.formState.isDirty || runOptions?.isRevision)) {
        const flushed = await flushSave(null, currentUpdatedAtRef.current || undefined, true);

        if (flushed && !flushed.ok) {
          if (flushed.isConflict) {
            toast.error(
              "The draft was modified in another session. Please refresh before generating.",
            );
          } else {
            toast.error(flushed.error ?? "Failed to save authored changes before generation.");
          }
          return false;
        }

        if (flushed?.ok && flushed.updatedAt) {
          currentUpdatedAtRef.current = flushed.updatedAt;
          onUpdatedAtChange?.(flushed.updatedAt);
        }
      }

      // A prompt-only clarification rerun can force an explicit scope (§50).
      // These keys came from the backend classifier, so they are used verbatim;
      // UI-derived selections are still constrained to editable sections.
      const effectiveSelection = selectedSectionIds.filter((id) => editableSectionIds.has(id));
      const scoped = runOptions?.includeKeys
        ? [...runOptions.includeKeys]
        : runOptions?.ignoreSelection
          ? []
          : effectiveSelection;
      // Scope "Auto" is a real UI choice (empty selection), distinct from the
      // explicit-Full rerun (`ignoreSelection`) and from any forced segment
      // rerun (`includeKeys`). Carry it to the backend so the narrow-instruction
      // guard only fires for a genuine whole-document commitment. Callers that
      // need a non-Auto run can set it explicitly; otherwise derive it here.
      const auto = runOptions?.auto ?? (
        !runOptions?.ignoreSelection
        && !runOptions?.includeKeys?.length
        && effectiveSelection.length === 0
      );
      const rawContents = (form.getValues("contents") as Record<string, unknown>) ?? {};
      const mode = scoped.length === 0 ? "full" : "segment";
      const contextSections =
        mode === "segment" && rawContents
          ? Object.fromEntries(Object.entries(rawContents).filter(([k]) => !scoped.includes(k)))
          : undefined;

      setIsGenerating(true);
      setGenerationProgress(null);
      setGenerationEvents([]);
      setFailureMessage(null);
      setGenerationReasonCode(null);
      // §72: a new run starts with a clean terminal surface. A prior
      // clarification must never survive into the next generation's progress.
      setClarificationPrompt(null);
      setTerminalClarification(null);

      const requestId =
        typeof crypto !== "undefined" && crypto.randomUUID
          ? crypto.randomUUID()
          : `req-${Date.now()}`;
      const baseUpdatedAt = currentUpdatedAtRef.current || undefined;

      const started = runOptions?.resumeJobId ? { ok: true as const, jobId: runOptions.resumeJobId } : await startSyllabusGeneration({
        syllabusId: syllabi.id,
        mode,
        includeKeys: mode === "segment" ? scoped : undefined,
        auto,
        contextSections,
        currentContents: normalizeContentsForTemplate(form.getValues("contents")),
        instruction: (instructionOverride ?? fullDraftInstruction).trim() || undefined,
        structuredRequest: runOptions?.structuredRequest,
        withBookLookup: true,
        // Books the instructor targeted in the catalog panel: the pipeline
        // seeds them into the retained pool and prioritizes them for weekly
        // citations instead of relying on the model to discover their topic.
        selectedBookIds: runOptions?.selectedBookIds ?? (
          (targetBooks ?? []).length > 0
            ? (targetBooks ?? []).map((book: BookSearchResult) => book.id).filter((id: string | undefined): id is string => Boolean(id))
            : undefined
        ),
        // When the instructor ticks "only these sources", the planner must not
        // consider catalog books they did not select.
        exclusiveBooks: Boolean(exclusiveBooks && (targetBooks ?? []).length > 0),
        // Only an answered include_anyway card can produce a non-empty list;
        // the server re-validates it against that pending proposal's bookIds.
        overrideEvidenceForBookIds: runOptions?.overrideEvidenceForBookIds,
        isRevision: runOptions?.isRevision,
        revisionSourceId: runOptions?.revisionSourceId,
        standardsRevision: syllabi.standardsRevision ?? undefined,
        requestId,
        baseUpdatedAt,
      });

      if (!started.ok) {
        setIsGenerating(false);
        setGenerationEvents([{ at: new Date().toISOString(), type: "failed", message: started.error }]);
        setFailureMessage(started.error ?? null);
        toast.error(started.error);
        return false;
      }

      const storageKey = `sam-generation:${syllabi.id}`;
      try { sessionStorage.setItem(storageKey, JSON.stringify({ jobId: started.jobId, instruction: instructionOverride ?? fullDraftInstruction })); } catch { /* Storage can be unavailable in private browsing. */ }

      // Poll client-side so chunk progress streams into the UI.
      let data: SyllabusAiSuggestion | null = null;
      let donePoll: Awaited<ReturnType<typeof getSyllabusGenerationJob>> | null = null;
      let failed: string | null = null;
      let reasonCode: string | null = null;
      let authNoticeShown = false;
      let consecutivePollErrors = 0;
      // §72: captured in this closure so the terminal handling below can clear
      // progress and suppress the raw failure synchronously in the same tick.
      let terminalClarificationPayload: TerminalClarification | null = null;

      while (!data && !failed) {
        await new Promise((r) => setTimeout(r, 2000));
        const polled = await getSyllabusGenerationJob(started.jobId);
        if (polled.events.length > 0) setGenerationEvents(polled.events);
        if (!polled.ok) {
          if (polled.unauthenticated) {
            if (!authNoticeShown) toast.error("Sign in again in another tab. SAM will resume this request without generating again.");
            authNoticeShown = true;
            continue;
          }
          consecutivePollErrors++;
          // §72: a FAILED job is terminal, not a transient poll error. Retrying
          // it five times was why the red failure card and the "Generating…"
          // panel appeared for ~10s before the clarification choices. Only a
          // transport/auth failure (no terminal flag) is retried.
          if (!polled.terminal && consecutivePollErrors < 5) {
            continue;
          }
          failed = polled.error;
          reasonCode = polled.reasonCode ?? null;
          setGenerationReasonCode(reasonCode);
          if (polled.requiresClarification && polled.clarificationPrompt) {
            setClarificationPrompt(polled.clarificationPrompt);
          }
          // PROMPT-ONLY descriptor (§50): capture the structured conflict so the
          // alert can offer the two fix-it reruns instead of plain text only.
          if (polled.clarificationKind && polled.clarificationAction
            && isKnownTerminalClarification({
              kind: polled.clarificationKind,
              action: polled.clarificationAction,
            })) {
            terminalClarificationPayload = {
              kind: polled.clarificationKind,
              action: polled.clarificationAction,
            };
            setTerminalClarification(terminalClarificationPayload);
          }
          break;
        }
        consecutivePollErrors = 0;
        if (polled.status === "done") {
          donePoll = polled;
          data = {
            ...polled.result,
            standardsRevision:
              polled.result.standardsRevision ??
              polled.standardsRevision ??
              started.standardsRevision,
          };
          if (polled.proposal) {
            data.proposal = polled.proposal;
          }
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
            form.getValues("contents"),
          );
          // Never resurrect sections already delivered, accepted, or rejected
          const newKeys = Object.keys(partialScoped).filter(
            (key) =>
              !partialDeliveredKeys.current.has(key) &&
              !acceptedSectionKeys.current.has(key) &&
              !rejectedSectionKeys.current.has(key),
          );
          if (newKeys.length > 0) {
            setPendingRevisions((previous) => ({
              ...previous,
              ...Object.fromEntries(
                newKeys.map((key) => [
                  key,
                  polled.standardsRevision ??
                    started.standardsRevision ??
                    syllabi.standardsRevision ??
                    undefined,
                ]),
              ),
            }));
            setPendingByKey((prev) => ({
              ...prev,
              ...Object.fromEntries(newKeys.map((key) => [key, partialScoped[key]])),
            }));
            for (const key of newKeys) partialDeliveredKeys.current.add(key);
          }
        }
        if (polled.progress) setGenerationProgress(polled.progress);
      }

      setIsGenerating(false);
      try { sessionStorage.removeItem(storageKey); } catch { /* Optional recovery storage. */ }

      // §145 — the deferred references proposal lands on the SAME job after
      // the content proposal was surfaced. Keep polling that job (existing 2 s
      // cadence, existing pending-updates review surface) until the second
      // immutable proposal appears or the backend reports an honest failure.
      if (donePoll?.ok && donePoll.status === "done" && donePoll.citationsPending) {
        setCitationsPending(true);
        let resolved = false;
        for (let attempt = 0; attempt < 90; attempt++) {
          await new Promise((r) => setTimeout(r, 2000));
          const follow = await getSyllabusGenerationJob(started.jobId);
          if (follow.events.length > 0) setGenerationEvents(follow.events);
          if (!follow.ok) {
            if (follow.terminal) { resolved = true; break; }
            continue;
          }
          if (follow.status === "done") {
            if (follow.referencesProposal) {
              resolved = true;
              deferredReferencesRef.current = follow.referencesProposal;
              setCitationsPending(false);
              if (proposalRef.current) {
                toast.message("References are ready. Apply the content suggestion first, then this one.");
              } else {
                stageReferencesProposal(follow.referencesProposal);
                toast.message("References are ready. Review and apply them.");
              }
              break;
            }
            if (follow.citationsError || follow.events.some((event) => event.type === "citations_deferred_failed")) {
              resolved = true;
              setCitationsError(follow.citationsError ?? "References could not be added. Use Add citations to retry.");
              setCitationsPending(false);
              toast.message("References could not be added. The content suggestion stays available; use Add citations to retry.");
              break;
            }
            continue;
          }
        }
        if (!resolved) {
          setCitationsPending(false);
          setCitationsError("References did not arrive in time. Use Add citations to retry.");
        }
      }

      // §72 — one state rule for a terminal clarification: clear the
      // generating/progress state and suppress the raw failure entirely. The
      // clarification card is the only terminal surface (title/message/buttons).
      if (terminalClarificationPayload) {
        setGenerationProgress(null);
        setFailureMessage(null);
        setClarificationPrompt((prompt) => prompt ?? failed ?? null);
        setGenerationEvents(events => events.filter(event => event.type !== "failed"));
        return false;
      }

      if (!data) {
        setGenerationEvents((events) => events.some((event) => event.type === "failed") ? events : [...events, { at: new Date().toISOString(), type: "failed", message: failed ?? "Generation failed." }]);
        setFailureMessage(failed ?? null);
        if (reasonCode === "ALREADY_SATISFIED") {
          toast.message(failed ?? "Already satisfied. No changes were needed.");
        } else {
          toast.error(failed ?? "Generation failed. Try again.");
        }
        return false;
      }

      // Clarification handling
      if (data.requiresClarification || data.proposal?.requiresClarification) {
        const prompt =
          data.clarificationPrompt ||
          data.proposal?.clarificationPrompt ||
          "The AI model requested clarification on your instructions.";
        setClarificationPrompt(prompt);
      }

      if (data.noChanges) {
        // A new request has already cleared the prior proposal. Its old
        // suggestions must not remain actionable without that authorization.
        setPendingByKey({});
        setPendingRevisions({});
        const message = data.message ?? "No changes are needed within the verified field scope.";
        setGenerationEvents(events => [...events, { at: new Date().toISOString(), type: "no_changes", message }]);
        toast.message(message);
        return true;
      }

      // Store server proposal if present
      if (data.proposal) {
        setCurrentProposal(data.proposal);
        proposalRef.current = data.proposal;
      }
      setLinkedUpdates(data.linkedUpdates ?? []);

      if (Array.isArray(data.books)) {
        setSuggestedBooks(data.books);
      }

      const rawSuggestion = data.suggestion ?? {};
      const effectiveSuggestion =
        Object.keys(rawSuggestion).length > 0
          ? rawSuggestion
          : deriveSuggestionPreviewFromProposal(data.proposal, form.getValues("contents"));

      const picked = pickEditableSuggestionKeys(effectiveSuggestion, editableSectionIds);
      const aiScoped = filterSuggestionToAiCopilotEligibleSections(picked, sections, form.getValues("contents"));

      // Late partial overwrite guard & resurrection guard:
      // sections the user already accepted, rejected, or received from early delivery
      // are never overwritten or resurrected.
      const finalScoped = Object.fromEntries(
        Object.entries(aiScoped).filter(
          ([key]) =>
            !partialDeliveredKeys.current.has(key) &&
            !acceptedSectionKeys.current.has(key) &&
            !rejectedSectionKeys.current.has(key),
        ),
      ) as typeof aiScoped;

      const count = Object.keys(finalScoped).length;
      if (count === 0 && partialDeliveredKeys.current.size === 0) {
        if (data.proposal?.requiresClarification) {
          toast.message("Clarification requested. Please review SAM's question.");
          return true;
        }
        toast.message(
          "No AI suggestions available for selected sections. The system skipped metadata fields.",
        );
        return false;
      }

      setPendingByKey((prev) => ({ ...prev, ...finalScoped }));
      const shortfalls = data.proposal?.unfulfilledFacets ?? [];
      if (shortfalls.length > 0) {
        toast.message(
          `${shortfalls.length === 1 ? "One part of your request was skipped" : `${shortfalls.length} parts of your request were skipped`}: ${shortfalls
            .map((facet) => facet.reason)
            .join(" ")
            .slice(0, 300)}`,
        );
      }
      setPendingRevisions((previous) => ({
        ...previous,
        ...Object.fromEntries(
          Object.keys(finalScoped).map((key) => [
            key,
            data.standardsRevision ?? syllabi.standardsRevision ?? undefined,
          ]),
        ),
      }));
      return true;
    },
    [
      drainInflightSaves,
      editableSectionIds,
      flushSave,
      form,
      fullDraftInstruction,
      normalizeContentsForTemplate,
      onUpdatedAtChange,
      sections,
      selectedSectionIds,
      setSuggestedBooks,
      stageReferencesProposal,
      syllabi.id,
      syllabi.selectedProgramOutcomes.length,
      syllabi.standardsRevision,
      targetBooks,
      exclusiveBooks,
    ],
  );

  // A structured partial-fulfillment answer is a NEW authorized request: the
  // instruction is explicit, the selected books are exactly the asked-for
  // remainder, and every server guard re-arms against the current draft.
  const answerClarification = useCallback((
    option: ClarificationOption,
    bookIds: string[],
    question: AiClarification,
  ) => {
    const key = [...question.bookIds].sort().join("|");
    if (option === "exclude") {
      // The proposal already leaves this book out; there is nothing to send.
      // Persist the acknowledgement so the card does not come back on reload
      // (handoff §39). The local key still hides it immediately while the
      // request is in flight; a failed save tells the instructor instead of
      // silently losing their answer.
      setResolvedClarificationKeys(prev => prev.includes(key) ? prev : [...prev, key]);
      const proposalId = proposalRef.current?.proposalId;
      if (proposalId) {
        void resolveClarification({ syllabusId: syllabi.id, proposalId, option }).then((result) => {
          if (!result.ok) {
            setResolvedClarificationKeys(prev => prev.filter(entry => entry !== key));
            toast.error(result.error || "Could not save your answer. Please try again.");
          }
        });
      }
      toast.message("The proposal already excludes this book. You can apply it directly.");
      return;
    }
    const titles = bookIds.map(id => question.titles?.[id] ?? id);
    // §49: include_anyway reinstates the ORIGINAL evidence-refused edit, not a
    // references-only add. Persist the answer first: the server checks the
    // include_anyway acknowledgement before accepting the override payload.
    const isIncludeAnyway = option === "include_anyway";
    const instruction = isIncludeAnyway
      ? (latestRequest?.trim() || `Add ${titles.join(", ")} to the requested section.`)
      : `Add ${titles.join(", ")} to the Suggested Additional References section.`;
    setFullDraftInstruction(instruction);
    setResolvedClarificationKeys(prev => prev.includes(key) ? prev : [...prev, key]);
    if (isIncludeAnyway) {
      void (async () => {
        const proposalId = proposalRef.current?.proposalId;
        if (proposalId) {
          const result = await resolveClarification({ syllabusId: syllabi.id, proposalId, option });
          if (!result.ok) {
            setResolvedClarificationKeys(prev => prev.filter(entry => entry !== key));
            toast.error(result.error || "Could not save your answer. Please try again.");
            return;
          }
        }
        void runGenerate(instruction, { selectedBookIds: bookIds, overrideEvidenceForBookIds: bookIds });
      })();
      return;
    }
    void runGenerate(instruction, { selectedBookIds: bookIds });
  }, [runGenerate, syllabi.id, latestRequest]);

  /**
   * PROMPT-ONLY clarification choice (handoff §50). Each choice is a NEW
   * authorized request; runGenerate re-arms every server guard against the
   * current draft and clears both clarification states (no PATCH persistence
   * needed — there is no proposal). Books are preserved by runGenerate's
   * targetBooks default. Busy state is enforced by the disabled buttons.
   * §73: a section_choice button is that same rerun with includeKeys set to the
   * single chosen section, so the chosen week maps to a bounded segment run on
   * the current draft baseline (baseUpdatedAt is read by runGenerate as usual).
   */
  const resolveTerminalClarification = useCallback((choice: TerminalClarificationChoice) => {
    const rerun = buildTerminalClarificationRerun(choice, latestRequest);
    void runGenerate(rerun.instruction, rerun.runOptions);
  }, [runGenerate, latestRequest]);

  const resumeChecked = useRef(false);
  useEffect(() => {
    if (resumeChecked.current) return;
    resumeChecked.current = true;
    try {
      const saved = JSON.parse(window.sessionStorage.getItem(`sam-generation:${syllabi.id}`) ?? "null") as { jobId?: string; instruction?: string } | null;
      if (saved?.jobId) {
        void runGenerate(saved.instruction, { resumeJobId: saved.jobId });
        return;
      }
      // No in-flight job: a finished run's PROPOSED proposal must stay
      // reviewable after a reload. Review state used to live only in memory,
      // which left a pending proposal unreachable (the live C1r case). The
      // hydration replays the same review state the poll success path builds.
      void (async () => {
        try {
          const pending = await fetchPendingProposals(syllabi.id);
          const proposal = pending.ok ? pending.proposals[0] : undefined;
          if (!proposal || !Array.isArray(proposal.groups) || proposal.groups.length === 0) return;
          if (proposalRef.current) return; // a resumed run owns the review
          setCurrentProposal(proposal);
          proposalRef.current = proposal;
          const preview = pickEditableSuggestionKeys(deriveSuggestionPreviewFromProposal(proposal, form.getValues("contents")), editableSectionIds);
          const aiScoped = filterSuggestionToAiCopilotEligibleSections(preview, sections, form.getValues("contents"));
          if (Object.keys(aiScoped).length > 0) setPendingByKey((prev) => ({ ...prev, ...aiScoped }));
        } catch { /* Recovery is best-effort; a failed fetch must not block editing. */ }
      })();
    } catch { /* Ignore unavailable or invalid recovery storage. */ }
  }, [runGenerate, syllabi.id, sections, form, editableSectionIds]);

  // A 409/410 refusal means this exact proposal can never apply again: the
  // draft moved under it or its TTL elapsed. Drop the review surface the same
  // way a new run does, so Accept cannot keep clicking against a dead
  // proposal; conflict/lock refusals keep the suggestions unapplied in the
  // draft either way (the apply is all-or-nothing server-side).
  const dropRefusedProposal = useCallback(() => {
    setPendingByKey({});
    setPendingRevisions({});
    setCurrentProposal(null);
    proposalRef.current = null;
  }, []);

  const showApplyRefusal = useCallback((result: {
    error: string;
    isConflict?: boolean;
    isExpired?: boolean;
    isLocked?: boolean;
  }) => {
    if (result.isConflict) {
      // The apply has several distinct 409 reasons — a dependency section a
      // later run rewrote, a template or standards change, a reused request
      // id. Naming one "you modified the draft" sends the instructor to look
      // for an edit they never made.
      toast.error(
        "The draft moved under this suggestion. Generate a new suggestion to review.",
        { description: result.error },
      );
    } else if (result.isExpired) {
      toast.error(
        "This suggestion expired before it was reviewed. Generate a new suggestion.",
        { description: result.error },
      );
    } else if (result.isLocked) {
      toast.error(
        "Section is locked by another user. Generate a new suggestion once the lock clears.",
        { description: result.error },
      );
    } else {
      toast.error(result.error || "Failed to apply AI proposal.");
    }
  }, []);

  const acceptPendingKey = useCallback(
    async (sectionId: string, fieldDecision?: { rowIndex: number; field: string; nodeIds?: string[]; operationIds?: string[]; decision: "accept" | "reject" }) => {
      const slice = pendingByKey[sectionId];
      if (slice === undefined) return;

      if (isApplying.current) return;
      isApplying.current = true;
      if (pauseSaveRef) pauseSaveRef.current = true; // SYNCHRONOUS autosave pause
      setIsApplyingSuggestion(true);

      try {
        // 1. Drain in-flight saves
        if (drainInflightSaves) {
          const savedVersion = await drainInflightSaves();
          if (savedVersion) currentUpdatedAtRef.current = savedVersion;
        }

        // 2. Pre-accept flush of edits made while generation ran — routed through
        // the shared autosave single-flight (force, since we just paused it);
        // flushSave reconciles edits typed during the save rather than clobbering.
        if (flushSave && form.formState.isDirty) {
          const flushed = await flushSave(null, currentUpdatedAtRef.current || undefined, true);

          if (flushed && !flushed.ok) {
            // "Recoverable conflict keeps pending"
            if (flushed.isConflict) {
              toast.error(
                "Conflict detected: The draft was modified in another session. Suggestions kept pending.",
              );
            } else {
              toast.error(flushed.error ?? "Could not save pending edits before accepting.");
            }
            return;
          }

          if (flushed?.ok && flushed.updatedAt) {
            currentUpdatedAtRef.current = flushed.updatedAt;
            onUpdatedAtChange?.(flushed.updatedAt);
          }
        }

        const proposal = proposalRef.current;
        const linkedReview = getScheduleReviewSections(proposal, sectionId, Object.keys(pendingByKey));
        const sectionIdsToApply = fieldDecision ? [sectionId] : linkedReview?.accept ?? [sectionId];
        const matchedGroups =
          proposal?.groups?.filter((g) => sectionIdsToApply.includes(g.targetSection) && !acceptedGroupIds.current.has(g.id)) ?? [];

        if (proposal && matchedGroups.length > 0) {
          if (fieldDecision && (matchedGroups.length !== 1 || matchedGroups[0].metadata?.scheduleBundle)) {
            toast.error("These changes are linked. Review and accept them as a section.");
            return;
          }
          // SERVER PROPOSAL GROUP ACCEPTANCE:
          // POST /v1/syllabus/:id/ai-updates/:proposalId/apply
          // Body: groupIds only! No browser contents replacement!
          // Per-group contract: a merged proposal can hold an operations group and a
          // regenerated section at once, so the decision shape follows the group the
          // instructor is reviewing, not the proposal-wide maximum.
          const groupContract = matchedGroups[0]?.contractVersion ?? proposal.contractVersion;
          const groupIdsToApply = matchedGroups.map((g) => g.id);
          const result = await applyAiUpdateProposal({
            syllabusId: syllabi.id,
            proposalId: proposal.proposalId,
            groupIds: groupIdsToApply,
            rejectedGroupIds: proposal.groups.filter(group => rejectedSectionKeys.current.has(group.targetSection) && !acceptedGroupIds.current.has(group.id)).map(group => group.id),
            ...(fieldDecision ? groupContract === 3
              ? { operationDecisions: (fieldDecision.operationIds ?? [fieldDecision.field]).map(operationId => ({ groupId: matchedGroups[0].id, operationId, decision: fieldDecision.decision })) }
              : { fieldDecisions: [{ ...fieldDecision, groupId: matchedGroups[0].id }] } : {}),
          });

          if (!result.ok) {
            // The proposal cannot ever apply again after these refusals: stop
            // offering its Accept controls.
            showApplyRefusal(result);
            dropRefusedProposal();
            return;
          }

          // CANONICAL RESET PRESERVING EDITS MADE WHILE GENERATION RUNS:
          currentUpdatedAtRef.current = result.updatedAt;
          onUpdatedAtChange?.(result.updatedAt);

          form.reset({ contents: result.contents });

          if (result.proposal) {
            proposalRef.current = result.proposal;
            setCurrentProposal(result.proposal);
          }

          if (fieldDecision && result.proposal?.groups.some(group => group.targetSection === sectionId)) {
            if (groupContract === 3) {
              if (result.suggestion?.[sectionId] !== undefined) setPendingByKey(previous => ({ ...previous, [sectionId]: result.suggestion![sectionId]! }));
              toast.success(result.fieldReviewStaged ? "Edit reviewed. Linked changes will apply together." : fieldDecision.decision === "accept" ? "Applied and saved edit." : "Rejected edit.");
              return;
            }
            if (result.fieldReviewStaged && (fieldDecision.decision === "accept" || matchedGroups[0].authorization?.mode === "section_text" ||
              matchedGroups[0].operation === "REGENERATE" && !matchedGroups[0].authorization && typeof matchedGroups[0].changes === "string")) {
              toast.success(`${fieldDecision.decision === "accept" ? "Field selected" : "Field rejected"}. Apply the section or linked suggestions when review is complete.`);
              return;
            }
            setPendingByKey(previous => {
              const pendingRows = previous[sectionId];
              const currentRows = result.contents[sectionId];
              if (typeof pendingRows === "string" && typeof currentRows === "string") {
                return { ...previous, [sectionId]: restoreRichTextReviewUnit(pendingRows, currentRows, fieldDecision.field) };
              }
              if (!Array.isArray(pendingRows)) return previous;
              const rows = pendingRows.map((row, index) => index === fieldDecision.rowIndex
                ? { ...row, [fieldDecision.field]: Array.isArray(currentRows) ? currentRows[index]?.[fieldDecision.field] ?? "" : "" } : row);
              return { ...previous, [sectionId]: rows };
            });
            toast.success(fieldDecision.decision === "accept" ? "Applied and saved field change." : "Rejected field change.");
            return;
          }

          // Record as accepted so no resurrection occurs
          for (const key of sectionIdsToApply) acceptedSectionKeys.current.add(key);
          for (const gid of groupIdsToApply) acceptedGroupIds.current.add(gid);

          setPendingByKey((prev) => {
            const next = { ...prev };
            for (const key of sectionIdsToApply) delete next[key];
            return next;
          });

          toast.success(fieldDecision?.decision === "reject" ? "Rejected field change." : "Applied and saved suggestion.");
          if (deferredReferencesRef.current) {
            const references = deferredReferencesRef.current;
            deferredReferencesRef.current = null;
            stageReferencesProposal(references);
            toast.message("References are ready. Review and apply them.");
          }
          return;
        }

        // NO SERVER PROPOSAL FOUND:
        if (fieldDecision) {
          toast.error("Wait for the completed server proposal before reviewing individual fields.");
          return;
        }
        // "Retain fresh empty generation only when safe, never destructive legacy fallback on populated targets."
        const current = form.getValues("contents");
        const targetHasContent = hasAiAuthoredContent(current, sectionId, syllabi.template.structure, protectedKeys);

        if (targetHasContent) {
          toast.error(
            "Cannot apply updates to populated section without a valid server proposal.",
          );
          return;
        }

        // Safe fresh empty generation fallback ONLY:
        const payload = { [sectionId]: slice };
        const next = mergeAiSuggestion(
          current,
          payload,
          syllabi.template.structure,
          protectedKeys,
        );

        const result = await updateSyllabus(syllabi.id, next, {
          standardsRevision: pendingRevisions[sectionId],
          expectedUpdatedAt: currentUpdatedAtRef.current || undefined,
        });

        if (!result.ok) {
          if (result.isConflict) {
            toast.error("Conflict detected. Suggestion kept pending.");
          } else {
            toast.error(result.error ?? "Could not apply suggestion. Retry saving.");
          }
          return;
        }

        if (result.updatedAt) {
          currentUpdatedAtRef.current = result.updatedAt;
          onUpdatedAtChange?.(result.updatedAt);
        }

        form.reset({ contents: result.contents ?? next });
        acceptedSectionKeys.current.add(sectionId);
        setPendingByKey((prev) => {
          const nextPending = { ...prev };
          delete nextPending[sectionId];
          return nextPending;
        });
        toast.success("Applied and saved suggestion.");
      } finally {
        isApplying.current = false;
        if (pauseSaveRef) pauseSaveRef.current = false; // UNPAUSE AUTOSAVE
        setIsApplyingSuggestion(false);
      }
    },
    [
      drainInflightSaves,
      dropRefusedProposal,
      flushSave,
      form,
      onUpdatedAtChange,
      pauseSaveRef,
      pendingByKey,
      showApplyRefusal,
      pendingRevisions,
      protectedKeys,
      stageReferencesProposal,
      syllabi.id,
      syllabi.standardsRevision,
      syllabi.template.structure,
    ],
  );

  const rejectPendingKey = useCallback((sectionId: string) => {
    const keys = getScheduleReviewSections(proposalRef.current, sectionId, Object.keys(pendingByKey))?.reject ?? [sectionId];
    for (const key of keys) rejectedSectionKeys.current.add(key);
    setPendingByKey((prev) => {
      const nextPending = { ...prev };
      for (const key of keys) delete nextPending[key];
      return nextPending;
    });
  }, [pendingByKey]);

  const acceptAllPending = useCallback(async () => {
    const keys = Object.keys(pendingAiByKey);
    if (keys.length === 0) return;

    if (isApplying.current) return;
    isApplying.current = true;
    if (pauseSaveRef) pauseSaveRef.current = true; // SYNCHRONOUS autosave pause
    setIsApplyingSuggestion(true);

    try {
      if (drainInflightSaves) {
        const savedVersion = await drainInflightSaves();
        if (savedVersion) currentUpdatedAtRef.current = savedVersion;
      }

      // Pre-accept flush of edits made while generation ran — shared autosave
      // single-flight (forced), reconciling post-capture edits.
      if (flushSave && form.formState.isDirty) {
        const flushed = await flushSave(null, currentUpdatedAtRef.current || undefined, true);

        if (flushed && !flushed.ok) {
          if (flushed.isConflict) {
            toast.error(
              "Conflict detected: The draft was modified in another session. Suggestions kept pending.",
            );
          } else {
            toast.error(flushed.error ?? "Could not save pending edits before accepting.");
          }
          return;
        }

        if (flushed?.ok && flushed.updatedAt) {
          currentUpdatedAtRef.current = flushed.updatedAt;
          onUpdatedAtChange?.(flushed.updatedAt);
        }
      }

      const proposal = proposalRef.current;
      const unappliedGroups =
        proposal?.groups?.filter((g) => keys.includes(g.targetSection) && !rejectedSectionKeys.current.has(g.targetSection) && !acceptedGroupIds.current.has(g.id)) ?? [];

      if (proposal && unappliedGroups.length > 0) {
        // SERVER PROPOSAL GROUP ACCEPTANCE:
        const groupIdsToApply = unappliedGroups.map((g) => g.id);
        const result = await applyAiUpdateProposal({
          syllabusId: syllabi.id,
          proposalId: proposal.proposalId,
          groupIds: groupIdsToApply,
          rejectedGroupIds: proposal.groups.filter(group => rejectedSectionKeys.current.has(group.targetSection) && !acceptedGroupIds.current.has(group.id)).map(group => group.id),
        });

        if (!result.ok) {
          showApplyRefusal(result);
          dropRefusedProposal();
          return;
        }

        // Canonical reset
        currentUpdatedAtRef.current = result.updatedAt;
        onUpdatedAtChange?.(result.updatedAt);
        form.reset({ contents: result.contents });

        for (const k of keys) acceptedSectionKeys.current.add(k);
        for (const gid of groupIdsToApply) acceptedGroupIds.current.add(gid);

        setPendingByKey((prev) => {
          const next = { ...prev };
          for (const k of keys) delete next[k];
          return next;
        });

        toast.success("Applied and saved all suggestions.");
        if (deferredReferencesRef.current) {
          const references = deferredReferencesRef.current;
          deferredReferencesRef.current = null;
          stageReferencesProposal(references);
          toast.message("References are ready. Review and apply them.");
        }
        return;
      }

      // Safe fresh empty generation fallback ONLY:
      const current = form.getValues("contents");
      const hasPopulatedTarget = keys.some((key) => hasAiAuthoredContent(current, key, syllabi.template.structure, protectedKeys));
      if (hasPopulatedTarget) {
        toast.error(
          "Cannot apply updates to populated sections without a valid server proposal.",
        );
        return;
      }

      const next = mergeAiSuggestion(
        current,
        pendingAiByKey,
        syllabi.template.structure,
        protectedKeys,
      );

      const revision = Object.values(pendingRevisions).find((r) => r !== undefined);
      const result = await updateSyllabus(syllabi.id, next, {
        standardsRevision: revision,
        expectedUpdatedAt: currentUpdatedAtRef.current || undefined,
      });

      if (!result.ok) {
        if (result.isConflict) {
          toast.error("Conflict detected. Suggestions kept pending.");
        } else {
          toast.error(result.error ?? "Could not apply suggestions. Retry saving.");
        }
        return;
      }

      if (result.updatedAt) {
        currentUpdatedAtRef.current = result.updatedAt;
        onUpdatedAtChange?.(result.updatedAt);
      }

      form.reset({ contents: result.contents ?? next });
      for (const k of keys) acceptedSectionKeys.current.add(k);

      setPendingByKey((prev) => {
        const nextPending = { ...prev };
        for (const k of keys) delete nextPending[k];
        return nextPending;
      });

      toast.success("Applied and saved all suggestions.");
    } finally {
      isApplying.current = false;
      if (pauseSaveRef) pauseSaveRef.current = false; // UNPAUSE AUTOSAVE
      setIsApplyingSuggestion(false);
    }
  }, [
    drainInflightSaves,
    dropRefusedProposal,
    flushSave,
    form,
    onUpdatedAtChange,
    pauseSaveRef,
    pendingAiByKey,
    pendingRevisions,
    protectedKeys,
    showApplyRefusal,
    stageReferencesProposal,
    syllabi.id,
    syllabi.standardsRevision,
    syllabi.template.structure,
  ]);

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
    currentProposal,
    linkedUpdates,
    dismissLinkedUpdate: (finding: LinkedUpdateFinding) => setLinkedUpdates(list => list.filter(entry => entry !== finding)),
    resolvedClarificationKeys,
    answerClarification,
    clarificationPrompt,
    terminalClarification,
    resolveTerminalClarification,
    failureMessage,
    generationReasonCode,
    latestRequest,
    citationsPending,
    citationsError,
    setClarificationPrompt,

    // --- Chunk 4: Suggested books ---
    suggestedBooks,
    isSuggestingBooks,
    suggestBooksError,
    bookQuery,
    setBookQuery,
    sourceFilter,
    setSourceFilter,
    suggestBooks,
    addSources,
    checkedBookIds,
    checkedBooks,
    toggleCheckedBook,
    toggleCheckAll,
    isChecked,
    targetBooks,
    exclusiveBooks,
    setExclusiveBooks,
    removeTargetBook,
    clearTargetBooks,
    isTargeted,
  };
}
