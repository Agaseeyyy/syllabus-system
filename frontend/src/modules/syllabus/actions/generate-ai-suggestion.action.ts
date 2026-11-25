"use server";

import { API_BASE_URL } from "@/shared/lib/api";
import { authHeaders } from "@/shared/lib/auth-headers";

import { readApiError } from "@/modules/syllabus/utils/api-error";
import type {
  AiUpdateProposal,
  CopilotStructuredRequest,
  GenerationEvent,
  GenerationProgress,
  SyllabusAiSuggestion,
  TerminalClarificationAction,
  TerminalClarificationKind,
} from "@/modules/syllabus/types/ai";
import { getSession, requireUser } from "@/shared/lib/auth/require-user";
import type {
  SyllabusContents,
} from "@/modules/syllabus/types/syllabus";

export type StartSyllabusGenerationParams = {
  syllabusId: string;
  mode: "full" | "section" | "segment";
  targetSection?: string;
  includeKeys?: string[];
  /**
   * Scope "Auto" marker: the instructor left the section selection empty and
   * asked SAM to choose the scope. Defaults to false so every existing caller
   * (and direct API consumer) keeps today's explicit-Full guard behavior.
   */
  auto?: boolean;
  contextSections?: Record<string, unknown>;
  currentContents: SyllabusContents;
  instruction?: string;
  structuredRequest?: CopilotStructuredRequest;
  withBookLookup?: boolean;
  /**
   * Catalog records the instructor targeted before generating. The pipeline
   * seeds these into the retained pool and evaluates them first for weekly
   * citations; the strict evidence check still decides every citation.
   */
  selectedBookIds?: string[];
  /** When true, cite only the selected books and no other catalog records. */
  exclusiveBooks?: boolean;
  /**
   * §49 instructor override. Ids of books the instructor knowingly includes
   * despite the evidence review finding no topic support. The server validates
   * this as a SUBSET of the answered clarification's flagged bookIds on the
   * current pending proposal; any other id is a structured 400 and starts no
   * job. The flag only lifts the evidence gate for these books - the assessor
   * is unchanged and the override is annotated in metadata/events.
   */
  overrideEvidenceForBookIds?: string[];
  // Revision grounding: switches the AI to the revise system prompt and lets
  // it load the approved source contents for diffing (backend fetches the
  // source by id when oldSyllabusContents is omitted).
  isRevision?: boolean;
  revisionSourceId?: string;
  standardsRevision?: string;
  requestId?: string;
  baseUpdatedAt?: string;
};

export async function startSyllabusGeneration({
  syllabusId,
  mode,
  targetSection,
  includeKeys,
  auto = false,
  contextSections,
  currentContents,
  instruction,
  structuredRequest,
  withBookLookup,
  selectedBookIds,
  exclusiveBooks,
  overrideEvidenceForBookIds,
  isRevision,
  revisionSourceId,
  standardsRevision,
  requestId,
  baseUpdatedAt,
}: StartSyllabusGenerationParams): Promise<{ ok: true; jobId: string; standardsRevision?: string } | { ok: false; error: string }> {
  await requireUser();
  try {
    const submit = await fetch(`${API_BASE_URL}/v1/ai/generate-syllabus`, {
      method: "POST",
      headers: await authHeaders(),
      body: JSON.stringify({
        syllabusId,
        mode,
        targetSection,
        includeKeys,
        auto,
        contextSections,
        currentContents,
        instruction,
        structuredRequest,
        withBookLookup,
        selectedBookIds,
        exclusiveBooks,
        overrideEvidenceForBookIds,
        isRevision,
        revisionSourceId,
        standardsRevision,
        requestId: requestId ?? (typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : undefined),
        baseUpdatedAt,
      }),
    });

    if (!submit.ok) {
      const error = await readApiError(submit);
      return { ok: false, error };
    }

    const { jobId, standardsRevision: resolvedRevision } = await submit.json();
    if (!jobId) {
      return { ok: false, error: "The system could not start generation. Try again." };
    }
    return { ok: true, jobId, standardsRevision: resolvedRevision };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error ? error.message : "Could not start generation. Try again.",
    };
  }
}

export type GetSyllabusGenerationJobResult =
  | {
      ok: true;
      status: "pending" | "running";
      standardsRevision?: string;
      progress: GenerationProgress | null;
      events: GenerationEvent[];
      partialSuggestion: Partial<SyllabusContents> | null;
      proposal?: AiUpdateProposal | null;
      requiresClarification?: boolean;
      clarificationPrompt?: string | null;
      clarificationKind?: TerminalClarificationKind;
      clarificationAction?: TerminalClarificationAction;
      reasonCode?: string;
      // §145 — the job returns the content proposal first and attaches a
      // separate references proposal later. Both are additive/absent on the
      // legacy one-proposal path.
      citationsPending?: boolean;
      referencesProposal?: AiUpdateProposal | null;
      citationsError?: string | null;
    }
  | {
      ok: true;
      status: "done";
      standardsRevision?: string;
      result: SyllabusAiSuggestion;
      events: GenerationEvent[];
      partialSuggestion: Partial<SyllabusContents> | null;
      proposal?: AiUpdateProposal | null;
      requiresClarification?: boolean;
      clarificationPrompt?: string | null;
      clarificationKind?: TerminalClarificationKind;
      clarificationAction?: TerminalClarificationAction;
      reasonCode?: string;
      // §145 — the job returns the content proposal first and attaches a
      // separate references proposal later. Both are additive/absent on the
      // legacy one-proposal path.
      citationsPending?: boolean;
      referencesProposal?: AiUpdateProposal | null;
      citationsError?: string | null;
    }
  | {
      ok: false;
      unauthenticated?: boolean;
      error: string;
      events: GenerationEvent[];
      partialSuggestion: Partial<SyllabusContents> | null;
      proposal?: AiUpdateProposal | null;
      requiresClarification?: boolean;
      clarificationPrompt?: string | null;
      clarificationKind?: TerminalClarificationKind;
      clarificationAction?: TerminalClarificationAction;
      reasonCode?: string;
      // §145 — the job returns the content proposal first and attaches a
      // separate references proposal later. Both are additive/absent on the
      // legacy one-proposal path.
      citationsPending?: boolean;
      referencesProposal?: AiUpdateProposal | null;
      citationsError?: string | null;
      // A failed JOB status is terminal (a transport/auth failure is not).
      // §72: the poll loop must stop on it instead of retrying five times with
      // a stale "Generating…" panel and a raw failure card on screen.
      terminal?: boolean;
    };

export async function getSyllabusGenerationJob(
  jobId: string,
): Promise<GetSyllabusGenerationJobResult> {
  // Only a clean null proves the user is signed out. A transient auth-service
  // fetch failure is not evidence of that: the job GET is authoritative and
  // returns 401 for an unauthenticated request, so let it decide.
  let session: Awaited<ReturnType<typeof getSession>> | undefined;
  try {
    session = await getSession();
  } catch {
    // Fall through to the job GET instead of aborting the generation poll.
  }
  if (session === null) return { ok: false, unauthenticated: true, error: "Sign in again to resume this generation request.", events: [], partialSuggestion: null };
  const headers = await authHeaders();
  const url = `${API_BASE_URL}/v1/ai/generate-syllabus/${encodeURIComponent(jobId)}`;

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      if (attempt > 0) await new Promise((r) => setTimeout(r, 500));
      const poll = await fetch(url, { headers });
      if (!poll.ok) {
        const error = await readApiError(poll);
        return { ok: false, unauthenticated: poll.status === 401, error, events: [], partialSuggestion: null };
      }
      const body = await poll.json();
      // Decision history travels on every poll state — the panel accumulates
      // it even for failed jobs (guard rejections arrive with status failed).
      const events = (body.events as GenerationEvent[] | undefined) ?? [];
      // Mid-run sections shipped by the backend as they finalize — null once
      // the job is terminal (the full result replaces it).
      const partialSuggestion =
        (body.partialResult as Partial<SyllabusContents> | undefined) ?? null;
      const proposal =
        (body.proposal as AiUpdateProposal | undefined) ??
        (body.result?.proposal as AiUpdateProposal | undefined) ??
        null;
      const requiresClarification = Boolean(
        body.requiresClarification ??
          proposal?.requiresClarification ??
          body.result?.requiresClarification,
      );
      const clarificationPrompt =
        (body.clarificationPrompt as string | undefined) ??
        (proposal?.clarificationPrompt as string | undefined) ??
        (body.result?.clarificationPrompt as string | undefined) ??
        null;
      // PROMPT-ONLY terminal descriptor (handoff §50). Present only on failed
      // conflict jobs; absent/unknown = today's plain-text clarification alert.
      const clarificationKind = (body.clarificationKind as TerminalClarificationKind | undefined) ?? undefined;
      const clarificationAction = (body.clarificationAction as TerminalClarificationAction | undefined) ?? undefined;
      // §63: a neutral terminal outcome (e.g. ALREADY_SATISFIED) travels on the
      // same failed-status job; the reasonCode distinguishes it from a defect.
      const reasonCode = (body.reasonCode as string | undefined) ?? undefined;
      const citationsPending = Boolean(body.citationsPending);
      const referencesProposal = (body.referencesProposal as AiUpdateProposal | undefined) ?? null;
      const citationsError = (body.citationsError as string | undefined) ?? null;

      if (body.status === "done") {
        const result = (body.result ?? {}) as SyllabusAiSuggestion;
        if (proposal && !result.proposal) {
          result.proposal = proposal;
        }
        if (requiresClarification) {
          result.requiresClarification = true;
          result.clarificationPrompt = clarificationPrompt;
        }
        return {
          ok: true,
          status: "done",
          standardsRevision: body.standardsRevision,
          result,
          events,
          partialSuggestion,
          proposal,
          requiresClarification,
          clarificationPrompt,
          clarificationKind,
          clarificationAction,
          reasonCode,
          citationsPending,
          referencesProposal,
          citationsError,
        };
      }
      if (body.status === "failed") {
        return {
          ok: false,
          terminal: true,
          error: body.error ?? "Generation failed. Try again.",
          events,
          partialSuggestion,
          proposal,
          requiresClarification,
          clarificationPrompt,
          clarificationKind,
          clarificationAction,
          reasonCode,
          citationsPending,
          referencesProposal,
          citationsError,
        };
      }
      return {
        ok: true,
        status: body.status,
        standardsRevision: body.standardsRevision,
        progress: (body.progress as GenerationProgress | null) ?? null,
        events,
        partialSuggestion,
        proposal,
        requiresClarification,
        clarificationPrompt,
        clarificationKind,
        clarificationAction,
        reasonCode,
        citationsPending,
        referencesProposal,
        citationsError,
      };
    } catch (error) {
      if (attempt === 0) continue;
      return {
        ok: false,
        error:
          error instanceof Error ? error.message : "Could not check generation status. Refresh the page.",
        events: [],
        partialSuggestion: null,
      };
    }
  }
  return {
    ok: false,
    error: "Could not check generation status. Refresh the page.",
    events: [],
    partialSuggestion: null,
  };
}
