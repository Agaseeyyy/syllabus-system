// @vitest-environment node
// This sandbox cannot boot a jsdom Vitest worker inside the hardcoded 60s start
// window (see jsdom-env.ts). Hook tests run under the node environment and
// install a jsdom global manually, so they execute deterministically here too.
import "./jsdom-env";

import { act, render, renderHook, screen } from "@testing-library/react";
import { useForm } from "react-hook-form";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const order: string[] = [];
  return {
    order,
    start: vi.fn(),
    poll: vi.fn(),
    fetchPending: vi.fn(),
    apply: vi.fn(),
    update: vi.fn(),
    flush: vi.fn(),
    drain: vi.fn(),
    toast: { error: vi.fn(), success: vi.fn(), message: vi.fn() },
  };
});

vi.mock("@/modules/syllabus/actions/generate-ai-suggestion.action", () => ({
  startSyllabusGeneration: (...a: unknown[]) => {
    mocks.order.push("start");
    return mocks.start(...a);
  },
  getSyllabusGenerationJob: (...a: unknown[]) => {
    mocks.order.push("poll");
    return mocks.poll(...a);
  },
}));
vi.mock("@/modules/syllabus/data/fetch-pending-proposals", () => ({
  fetchPendingProposals: (...a: unknown[]) => mocks.fetchPending(...a),
}));
vi.mock("@/modules/syllabus/actions/apply-ai-update.action", () => ({
  applyAiUpdateProposal: (...a: unknown[]) => {
    mocks.order.push("apply");
    return mocks.apply(...a);
  },
}));
vi.mock("@/modules/syllabus/actions/update-syllabus.action", () => ({
  updateSyllabus: (...a: unknown[]) => {
    mocks.order.push("update");
    return mocks.update(...a);
  },
}));
vi.mock("sonner", () => ({ toast: mocks.toast }));
vi.mock("@/modules/syllabus/hooks/use-suggested-books", () => ({
  useSuggestedBooks: () => ({
    suggestedBooks: [],
    isSuggestingBooks: false,
    suggestBooksError: null,
    bookQuery: "",
    setBookQuery: vi.fn(),
    suggestBooks: vi.fn(),
    addSources: vi.fn(),
    sourceFilter: [],
    setSourceFilter: vi.fn(),
    checkedBookIds: [],
    checkedBooks: [],
    toggleCheckedBook: vi.fn(),
    toggleCheckAll: vi.fn(),
    isChecked: vi.fn(),
    targetBooks: [],
    removeTargetBook: vi.fn(),
    clearTargetBooks: vi.fn(),
    isTargeted: vi.fn(),
    setSuggestedBooks: vi.fn(),
  }),
}));

import { GenerationStatus } from "@/modules/syllabus/components/ai-copilot/generation-status";
import { useDraftSyllabusAi } from "@/modules/syllabus/hooks/use-draft-syllabus-ai";
import type { SyllabusDraft } from "@/modules/syllabus/types/syllabus";
import type { SyllabusDraftFormValues } from "@/modules/syllabus/types/wizard";
import type { EditableSyllabusSection } from "@/modules/syllabus/types/editor";

const LP_GROUP = { id: "grp-lp", operation: "APPEND", targetSection: "learning_plan", changes: { newRows: [{ topic: "Recursion" }] } };
const PROPOSAL = {
  proposalId: "prop-1",
  syllabusId: "syl-1",
  actorId: "user-1",
  baseUpdatedAt: "2026-10-11T00:00:00.000Z",
  contractVersion: 2,
  requiresClarification: false,
  groups: [LP_GROUP],
};

const SECTIONS = [
  {
    id: "learning_plan",
    label: "Learning Plan",
    kind: "loop" as const,
    fields: [{ name: "topic" }],
    sectionTitle: "Learning Plan",
    aiConfig: { enabled: true },
  },
];

function makeSyllabus(over: Partial<SyllabusDraft> = {}): SyllabusDraft {
  return {
    id: "syl-1",
    status: "DRAFT",
    updatedAt: "2026-10-11T00:00:00.000Z",
    academicYear: "2026",
    semester: "1st",
    yearLevel: 1,
    course: { courseCode: "CS101", title: "Computing" },
    selectedProgramOutcomes: [{ id: "po-1" } as never],
    standardsRevision: "rev-1",
    contents: { learning_plan: [{ topic: "Algorithms" }] },
    template: {
      id: "tpl-1",
      structure: { variables: [], loops: [{ name: "learning_plan", fields: [{ name: "topic" }] }] },
      lockedFields: {},
    },
    ...over,
  };
}

function setup(syllabi = makeSyllabus(), initialVersion = "2026-10-11T00:00:00.000Z", sections: EditableSyllabusSection[] = SECTIONS) {
  const onUpdatedAtChange = vi.fn();
  const pauseSaveRef = { current: false };
  const normalize = (c: never) => c as never;
  let formRef: ReturnType<typeof useForm<SyllabusDraftFormValues>> | null = null;
  const { result } = renderHook(() => {
    const form = useForm<SyllabusDraftFormValues>({
      defaultValues: { contents: syllabi.contents as SyllabusDraftFormValues["contents"] },
    });
    // react-hook-form formState is proxy-backed; subscribe so runGenerate's
    // out-of-render `isDirty` read stays fresh.
    void form.formState.isDirty;
    formRef = form;
    return useDraftSyllabusAi({
      syllabi,
      form,
      sections,
      normalizeContentsForTemplate: normalize as never,
      setActiveIndex: vi.fn(),
      onReviewSection: vi.fn(),
      drainInflightSaves: mocks.drain,
      flushSave: mocks.flush,
      pauseSaveRef,
      currentUpdatedAt: initialVersion,
      onUpdatedAtChange,
    });
  });
  return { result, formRef: () => formRef!, onUpdatedAtChange, pauseSaveRef };
}

function dirtyForm(ctx: ReturnType<typeof setup>, value: string) {
  act(() => {
    ctx.formRef().register("contents.learning_plan.0.topic");
    ctx.formRef().setValue("contents.learning_plan.0.topic", value, { shouldDirty: true });
  });
}

beforeEach(() => {
  mocks.order.length = 0;
  vi.clearAllMocks();
  // Each test starts with no in-flight generation recorded for the draft.
  window.sessionStorage.clear();
  mocks.drain.mockResolvedValue(undefined);
  // Default: nothing to flush (clean form) unless a test overrides.
  mocks.flush.mockResolvedValue(null);
  // Default: no pending proposal on the server unless a test overrides.
  mocks.fetchPending.mockResolvedValue({ ok: true, proposals: [] });
});

describe("useDraftSyllabusAi — save/apply coordination", () => {
  it.each(["No updates are needed for the selected fields.", undefined])(
    "shows a no-change result without creating reviewable suggestions (%s)", async (message) => {
      const ctx = setup();
      const before = structuredClone(ctx.formRef().getValues("contents"));
      mocks.start.mockResolvedValue({ ok: true, jobId: "no-change-job" });
      mocks.poll.mockResolvedValue({ ok: true, status: "done", partialSuggestion: null,
        events: [{ at: "2026-10-22T00:00:00.000Z", type: "done", message: "Draft completed." }],
        result: { mode: "full", suggestion: {}, proposal: null, noChanges: true, message } });
      let succeeded = false;
      await act(async () => { succeeded = await ctx.result.current.runGenerate("Preserve all existing fields."); });
      const expected = message ?? "No changes are needed within the verified field scope.";
      expect(succeeded).toBe(true);
      expect(ctx.formRef().getValues("contents")).toEqual(before);
      expect(ctx.result.current.pendingSectionCount).toBe(0);
      expect(ctx.result.current.pendingAiByKey).toEqual({});
      expect(mocks.apply).not.toHaveBeenCalled();
      expect(mocks.toast.message).toHaveBeenCalledExactlyOnceWith(expected);
      expect(ctx.result.current.generationEvents).toContainEqual(expect.objectContaining({ type: "no_changes", message: expected }));
      render(<GenerationStatus events={ctx.result.current.generationEvents} isBusy={false} finalSectionCount={0} />);
      expect(screen.getByRole("status").textContent).toBe(expected);
      expect(screen.queryByText(/Draft generated|Review the suggestions below|skipped metadata/)).toBeNull();
    },
  );

  it("removes stale suggestions and their proposal when the next request needs no changes", async () => {
    const ctx = setup();
    mocks.start.mockResolvedValue({ ok: true, jobId: "job" });
    mocks.poll.mockResolvedValueOnce({ ok: true, status: "done", events: [], partialSuggestion: null,
      result: { mode: "full", suggestion: { learning_plan: [{ topic: "Recursion" }] }, proposal: PROPOSAL } });
    await act(async () => { await ctx.result.current.runGenerate("Refine this section"); });
    expect(ctx.result.current.currentProposal?.proposalId).toBe(PROPOSAL.proposalId);
    expect(ctx.result.current.pendingSectionCount).toBe(1);
    mocks.poll.mockResolvedValueOnce({ ok: true, status: "done", events: [], partialSuggestion: null,
      result: { mode: "full", suggestion: {}, proposal: null, noChanges: true } });
    await act(async () => { await ctx.result.current.runGenerate("Preserve everything"); });
    expect(ctx.result.current.currentProposal).toBeNull();
    expect(ctx.result.current.pendingSectionCount).toBe(0);
    expect(ctx.result.current.pendingSuggestionSectionIds.size).toBe(0);
    expect(mocks.apply).not.toHaveBeenCalled();
  });

  it("resumes polling the same job after authentication expires without regenerating", async () => {
    const ctx = setup();
    mocks.start.mockResolvedValue({ ok: true, jobId: "existing-job" });
    mocks.poll.mockResolvedValueOnce({ ok: false, unauthenticated: true, error: "Sign in", events: [], partialSuggestion: null })
      .mockResolvedValueOnce({ ok: true, status: "done", events: [], partialSuggestion: null,
        result: { mode: "full", suggestion: { learning_plan: [{ topic: "Resumed result" }] } } });
    await act(async () => { await ctx.result.current.runGenerate("Revise the topic"); });
    expect(mocks.start).toHaveBeenCalledTimes(1);
    expect(mocks.poll.mock.calls.map(call => call[0])).toEqual(["existing-job", "existing-job"]);
    expect(ctx.result.current.pendingAiByKey.learning_plan).toEqual([{ topic: "Resumed result" }]);
  });

  it("recovers a pending proposal from the server when no in-flight job exists", async () => {
    mocks.fetchPending.mockResolvedValue({ ok: true, proposals: [PROPOSAL] });
    const ctx = setup();
    await act(async () => {});
    expect(mocks.fetchPending).toHaveBeenCalledWith("syl-1");
    expect(ctx.result.current.currentProposal?.proposalId).toBe(PROPOSAL.proposalId);
    expect(ctx.result.current.pendingSectionCount).toBe(1);
    expect(ctx.result.current.pendingAiByKey.learning_plan).toBeTruthy();
    expect(mocks.start).not.toHaveBeenCalled();
    expect(mocks.apply).not.toHaveBeenCalled();
  });

  it("flushes a clean repository revision before generation and uses its saved version", async () => {
    const ctx = setup();
    mocks.drain.mockImplementation(async () => {
      ctx.formRef().setValue("contents", { learning_plan: [{ topic: "Original" }], _revisionMeta: { instruction: "Revise" } } as unknown as SyllabusDraftFormValues["contents"]);
      return "2026-10-11T04:00:00.000Z";
    });
    mocks.flush.mockImplementation(async () => {
      expect(ctx.formRef().getValues("contents")).not.toHaveProperty("_revisionMeta");
      mocks.order.push("update");
      return { ok: true, updatedAt: "2026-10-11T05:00:00.000Z" };
    });
    mocks.start.mockResolvedValue({ ok: false, error: "Stop after verifying the request" });
    await act(async () => {
      await ctx.result.current.runGenerate("Revise the draft", { isRevision: true, revisionSourceId: "approved" });
    });
    expect(mocks.flush).toHaveBeenCalledWith(null, expect.any(String), true);
    expect(mocks.order).toEqual(["update", "start"]);
    expect(mocks.start.mock.calls[0][0].baseUpdatedAt).toBe("2026-10-11T05:00:00.000Z");
  });

  it("drains, then flushes authored edits through the shared autosave before starting generation", async () => {
    const ctx = setup();
    dirtyForm(ctx, "My authored edit");
    mocks.drain.mockResolvedValue("2026-10-11T04:00:00.000Z");

    mocks.flush.mockImplementation(() => {
      mocks.order.push("update");
      return Promise.resolve({
        ok: true,
        contents: { learning_plan: [{ topic: "My authored edit" }] },
        updatedAt: "2026-10-11T05:00:00.000Z",
      });
    });
    mocks.start.mockResolvedValue({ ok: true, jobId: "job-1", standardsRevision: "rev-1" });
    mocks.poll.mockResolvedValue({
      ok: true,
      status: "done",
      events: [],
      partialSuggestion: null,
      proposal: null,
      result: { mode: "full", suggestion: { learning_plan: [{ topic: "Draft LP" }] } },
    });

    let ran = false;
    await act(async () => {
      ran = await ctx.result.current.runGenerate("expand the plan");
    });
    expect(ran).toBe(true);

    // drain precedes everything; the shared flush precedes generation start
    expect(mocks.drain).toHaveBeenCalled();
    expect(mocks.order.slice(0, 2)).toEqual(["update", "start"]);

    // explicit whole-draft, forced flush checked against the current baseline
    const [fieldKey, expectedUpdatedAt, force] = mocks.flush.mock.calls[0] as [unknown, string, boolean];
    expect(fieldKey).toBeNull();
    expect(expectedUpdatedAt).toBe("2026-10-11T04:00:00.000Z");
    expect(force).toBe(true);

    // generation carries the post-flush canonical base version
    const startArg = mocks.start.mock.calls[0][0] as { baseUpdatedAt?: string };
    expect(startArg.baseUpdatedAt).toBe("2026-10-11T05:00:00.000Z");
    expect(ctx.onUpdatedAtChange).toHaveBeenCalledWith("2026-10-11T05:00:00.000Z");

    // the suggestion landed as pending for review
    expect(ctx.result.current.pendingAiByKey).toHaveProperty("learning_plan");
  });

  it("sends a structured schedule fit as whole-document work even with a section selected", async () => {
    const ctx = setup();
    act(() => {
      ctx.result.current.setSelectedSectionIds(["learning_plan"]);
    });
    mocks.start.mockResolvedValue({ ok: true, jobId: "job-fit" });
    mocks.poll.mockResolvedValue({
      ok: true,
      status: "done",
      events: [],
      partialSuggestion: null,
      result: { mode: "full", suggestion: { learning_plan: [{ topic: "Recursion" }] } },
      proposal: null,
    });

    let ran = false;
    await act(async () => {
      ran = await ctx.result.current.runGenerate("Adjust schedule", {
        structuredRequest: { kind: "schedule_fit", termWeeks: 19 },
        ignoreSelection: true,
      });
    });

    expect(ran).toBe(true);
    const startArg = mocks.start.mock.calls[0][0] as {
      mode: string;
      targetSection?: string;
      includeKeys?: string[];
      structuredRequest?: { kind: string; termWeeks: number };
    };
    expect(startArg.mode).toBe("full");
    expect(startArg.targetSection).toBeUndefined();
    expect(startArg.includeKeys).toBeUndefined();
    expect(startArg.structuredRequest).toEqual({ kind: "schedule_fit", termWeeks: 19 });
  });

  it("does not start generation when the pre-generation flush conflicts", async () => {
    const ctx = setup();
    dirtyForm(ctx, "dirty");
    mocks.flush.mockResolvedValue({ ok: false, isConflict: true, error: "changed while saving" });

    let ran = true;
    await act(async () => {
      ran = await ctx.result.current.runGenerate("x");
    });

    expect(ran).toBe(false);
    expect(mocks.start).not.toHaveBeenCalled();
  });

  it("applies a server proposal with groupIds only, resets to canonical contents, and pauses autosave synchronously", async () => {
    const ctx = setup();
    // clean form → generate returns a proposal without a flush
    mocks.start.mockResolvedValue({ ok: true, jobId: "job-1" });
    mocks.poll.mockResolvedValue({
      ok: true,
      status: "done",
      events: [],
      partialSuggestion: null,
      proposal: PROPOSAL,
      result: { mode: "full", suggestion: { learning_plan: [{ topic: "Recursion" }] }, proposal: PROPOSAL },
    });
    await act(async () => {
      await ctx.result.current.runGenerate("add rows");
    });
    expect(ctx.result.current.pendingAiByKey).toHaveProperty("learning_plan");
    vi.clearAllMocks();

    let resolveApply!: (v: unknown) => void;
    mocks.apply.mockReturnValue(
      new Promise((r) => {
        resolveApply = r;
      }),
    );

    let accept!: Promise<void>;
    act(() => {
      accept = ctx.result.current.acceptPendingKey("learning_plan");
    });
    // autosave is paused the instant apply begins — the ref (not a lagging effect)
    // and the UI flag are both already set before the apply promise resolves.
    expect(ctx.pauseSaveRef.current).toBe(true);
    expect(ctx.result.current.isApplyingSuggestion).toBe(true);

    resolveApply({
      ok: true,
      syllabusId: "syl-1",
      updatedAt: "2026-10-11T08:00:00.000Z",
      standardsRevision: "rev-2",
      contents: { learning_plan: [{ topic: "Algorithms" }, { topic: "Recursion" }] },
      receipt: { proposalId: "prop-1", appliedGroupIds: ["grp-lp"], appliedAt: "x", appliedBy: "user-1" },
    });
    await act(async () => {
      await accept;
    });

    // apply received groupIds only — no browser replacement contents
    const applyArg = mocks.apply.mock.calls[0][0] as { proposalId: string; groupIds?: string[] };
    expect(applyArg.proposalId).toBe("prop-1");
    expect(applyArg.groupIds).toEqual(["grp-lp"]);
    expect((applyArg as Record<string, unknown>).contents).toBeUndefined();

    // editor reset to canonical server contents, version advanced, pause released
    expect(ctx.formRef().getValues("contents")).toEqual({ learning_plan: [{ topic: "Algorithms" }, { topic: "Recursion" }] });
    expect(ctx.onUpdatedAtChange).toHaveBeenCalledWith("2026-10-11T08:00:00.000Z");
    expect(ctx.result.current.pendingAiByKey).not.toHaveProperty("learning_plan");
    expect(ctx.result.current.isApplyingSuggestion).toBe(false);
    expect(ctx.pauseSaveRef.current).toBe(false);
  });

  it("accept all sends rejected section groups separately and preserves their original content", async () => {
    const syllabus = makeSyllabus();
    syllabus.template.structure.variables = [{ name: "notes", valueSource: "user" }];
    syllabus.contents.notes = "Original notes";
    const ctx = setup(syllabus, undefined, [...SECTIONS, { id: "notes", label: "Notes", kind: "variable", field: { name: "notes" }, sectionTitle: "Notes", aiConfig: { enabled: true } }]);
    const proposal = { ...PROPOSAL, groups: [LP_GROUP, { id: "grp-notes", operation: "REFINE", targetSection: "notes", changes: "Revised notes" }] };
    mocks.start.mockResolvedValue({ ok: true, jobId: "job-1" });
    mocks.poll.mockResolvedValue({ ok: true, status: "done", events: [], proposal,
      result: { mode: "full", suggestion: { learning_plan: [{ topic: "Rejected topic" }], notes: "Revised notes" }, proposal } });
    await act(async () => { await ctx.result.current.runGenerate("Revise the academic sections"); });
    act(() => { ctx.result.current.rejectPendingKey("learning_plan"); });
    expect(ctx.result.current.pendingAiByKey).not.toHaveProperty("learning_plan");
    const contents = { learning_plan: [{ topic: "Algorithms" }], notes: "Revised notes" };
    mocks.apply.mockResolvedValue({ ok: true, contents, updatedAt: "2026-10-11T08:00:00.000Z" });
    await act(async () => { await ctx.result.current.acceptAllPending(); });
    expect(mocks.apply).toHaveBeenCalledWith({ syllabusId: "syl-1", proposalId: "prop-1", groupIds: ["grp-notes"], rejectedGroupIds: ["grp-lp"] });
    expect(ctx.formRef().getValues("contents")).toEqual(contents);
    expect(ctx.result.current.pendingAiByKey).toEqual({});
  });

  it.each([false, true])("applies linked schedules together and retains explicit rejections (reject first: %s)", async rejectFirst => {
    const syllabus = makeSyllabus();
    syllabus.template.structure.loops!.push({ name: "requirements", fields: [{ name: "topic" }] });
    syllabus.template.structure.variables = [{ name: "notes", valueSource: "user" }];
    syllabus.contents.requirements = [{ topic: "Original requirements" }];
    syllabus.contents.notes = "Original notes";
    const sections: EditableSyllabusSection[] = [...SECTIONS, { ...SECTIONS[0], id: "requirements", label: "Requirements" },
      { id: "notes", kind: "variable", label: "Notes", sectionTitle: "Notes", field: { name: "notes" }, aiConfig: { enabled: true } }];
    const ctx = setup(syllabus, undefined, sections);
    const suggestion = { learning_plan: [{ topic: "Updated schedule" }], requirements: [{ topic: "Updated requirements" }], notes: "Updated notes" };
    const bundle = [{ sectionKey: "learning_plan" }, { sectionKey: "requirements" }];
    const proposal = { ...PROPOSAL, groups: Object.keys(suggestion).map(targetSection => ({ id: targetSection,
      targetSection, operation: "REGENERATE", changes: suggestion[targetSection as keyof typeof suggestion],
      metadata: { plannerVersion: 5, contextReadKeys: Object.keys(suggestion), ...(targetSection === "notes" ? {} : { scheduleBundle: bundle }) } })) };
    mocks.start.mockResolvedValue({ ok: true, jobId: "job" });
    mocks.poll.mockResolvedValue({ ok: true, status: "done", events: [], result: { mode: "full", suggestion, proposal } });
    await act(async () => { await ctx.result.current.runGenerate("Complete and reschedule the syllabus"); });
    if (rejectFirst) {
      act(() => { ctx.result.current.rejectPendingKey("requirements"); });
      expect(Object.keys(ctx.result.current.pendingAiByKey)).toEqual(["notes"]);
      expect(mocks.apply).not.toHaveBeenCalled();
    }
    const contents = rejectFirst ? { ...syllabus.contents, notes: suggestion.notes } : suggestion;
    mocks.apply.mockResolvedValue({ ok: true, contents, updatedAt: "2026-10-11T08:00:00.000Z" });
    await act(async () => { await ctx.result.current.acceptPendingKey(rejectFirst ? "notes" : "learning_plan"); });
    expect(mocks.apply).toHaveBeenCalledExactlyOnceWith({ syllabusId: "syl-1", proposalId: "prop-1",
      groupIds: rejectFirst ? ["notes"] : ["learning_plan", "requirements", "notes"],
      rejectedGroupIds: rejectFirst ? ["learning_plan", "requirements"] : [] });
    expect(ctx.result.current.pendingAiByKey).toEqual({});
    expect(ctx.formRef().getValues("contents")).toEqual(contents);
  });

  it("retains the draft, reports the refusal, and retires the dead review surface when apply conflicts", async () => {
    const ctx = setup();
    mocks.start.mockResolvedValue({ ok: true, jobId: "job-1" });
    mocks.poll.mockResolvedValue({
      ok: true,
      status: "done",
      events: [],
      partialSuggestion: null,
      proposal: PROPOSAL,
      result: { mode: "full", suggestion: { learning_plan: [{ topic: "Recursion" }] }, proposal: PROPOSAL },
    });
    await act(async () => {
      await ctx.result.current.runGenerate("add rows");
    });
    vi.clearAllMocks();

    const before = ctx.formRef().getValues("contents");
    mocks.apply.mockResolvedValue({ ok: false, isConflict: true, error: "Target section or dependent content (learning_plan) was modified after this suggestion was generated." });

    await act(async () => {
      await ctx.result.current.acceptPendingKey("learning_plan");
    });

    // The refusal is user-visible with the server detail, and the stale review
    // surface cannot be clicked again against the dead proposal.
    expect(mocks.toast.error).toHaveBeenCalledExactlyOnceWith(
      "The draft moved under this suggestion. Generate a new suggestion to review.",
      { description: "Target section or dependent content (learning_plan) was modified after this suggestion was generated." },
    );
    expect(ctx.result.current.pendingAiByKey).toEqual({});
    expect(ctx.result.current.pendingSectionCount).toBe(0);
    expect(ctx.result.current.currentProposal).toBeNull();
    expect(ctx.formRef().getValues("contents")).toEqual(before);
    expect(ctx.onUpdatedAtChange).not.toHaveBeenCalled();
    // pause always released, even on conflict
    expect(ctx.pauseSaveRef.current).toBe(false);

    // Retiring the surface is recoverable: a fresh run works normally.
    mocks.apply.mockResolvedValue({ ok: true, contents: before, updatedAt: "2026-10-11T09:00:00.000Z" });
    mocks.start.mockResolvedValue({ ok: true, jobId: "job-2" });
    mocks.poll.mockResolvedValue({
      ok: true,
      status: "done",
      events: [],
      partialSuggestion: null,
      proposal: PROPOSAL,
      result: { mode: "full", suggestion: { learning_plan: [{ topic: "Fresh" }] }, proposal: PROPOSAL },
    });
    await act(async () => {
      await ctx.result.current.runGenerate("try again");
    });
    expect(ctx.result.current.pendingSectionCount).toBe(1);
    await act(async () => {
      await ctx.result.current.acceptPendingKey("learning_plan");
    });
    expect(mocks.toast.success).toHaveBeenCalledWith("Applied and saved suggestion.");
  });

  it("reports an expired proposal (410) and retires its review surface", async () => {
    const ctx = setup();
    mocks.start.mockResolvedValue({ ok: true, jobId: "job-1" });
    mocks.poll.mockResolvedValue({
      ok: true,
      status: "done",
      events: [],
      partialSuggestion: null,
      proposal: PROPOSAL,
      result: { mode: "full", suggestion: { learning_plan: [{ topic: "Recursion" }] }, proposal: PROPOSAL },
    });
    await act(async () => {
      await ctx.result.current.runGenerate("add rows");
    });
    vi.clearAllMocks();

    mocks.apply.mockResolvedValue({ ok: false, isExpired: true, error: "Proposal has expired. Please generate a new suggestion." });

    await act(async () => {
      await ctx.result.current.acceptPendingKey("learning_plan");
    });
    expect(mocks.apply).toHaveBeenCalledTimes(1);
    expect(mocks.toast.error).toHaveBeenCalledExactlyOnceWith(
      "This suggestion expired before it was reviewed. Generate a new suggestion.",
      { description: "Proposal has expired. Please generate a new suggestion." },
    );
    expect(ctx.result.current.pendingAiByKey).toEqual({});
    expect(ctx.result.current.pendingSectionCount).toBe(0);
    expect(ctx.result.current.currentProposal).toBeNull();

    // The dead proposal cannot be applied again from any remaining surface.
    await act(async () => {
      await ctx.result.current.acceptAllPending();
    });
    expect(mocks.apply).toHaveBeenCalledTimes(1);
  });

  it("reports an expired proposal on accept all and clears the stale banner", async () => {
    const ctx = setup();
    mocks.start.mockResolvedValue({ ok: true, jobId: "job-1" });
    mocks.poll.mockResolvedValue({
      ok: true,
      status: "done",
      events: [],
      partialSuggestion: null,
      proposal: PROPOSAL,
      result: { mode: "full", suggestion: { learning_plan: [{ topic: "Recursion" }] }, proposal: PROPOSAL },
    });
    await act(async () => {
      await ctx.result.current.runGenerate("add rows");
    });
    vi.clearAllMocks();

    mocks.apply.mockResolvedValue({ ok: false, isExpired: true, error: "Proposal has expired. Please generate a new suggestion." });

    await act(async () => {
      await ctx.result.current.acceptAllPending();
    });

    expect(mocks.toast.error).toHaveBeenCalledExactlyOnceWith(
      "This suggestion expired before it was reviewed. Generate a new suggestion.",
      { description: "Proposal has expired. Please generate a new suggestion." },
    );
    expect(ctx.result.current.pendingSectionCount).toBe(0);
    expect(ctx.result.current.currentProposal).toBeNull();
    expect(ctx.formRef().getValues("contents")).toEqual({ learning_plan: [{ topic: "Algorithms" }] });
  });

  it("reports a 409 conflict on accept all with the server detail", async () => {
    const ctx = setup();
    mocks.start.mockResolvedValue({ ok: true, jobId: "job-1" });
    mocks.poll.mockResolvedValue({
      ok: true,
      status: "done",
      events: [],
      partialSuggestion: null,
      proposal: PROPOSAL,
      result: { mode: "full", suggestion: { learning_plan: [{ topic: "Recursion" }] }, proposal: PROPOSAL },
    });
    await act(async () => {
      await ctx.result.current.runGenerate("add rows");
    });
    vi.clearAllMocks();

    mocks.apply.mockResolvedValue({ ok: false, isConflict: true, error: "API Error: reused request id" });

    await act(async () => {
      await ctx.result.current.acceptAllPending();
    });

    expect(mocks.toast.error).toHaveBeenCalledExactlyOnceWith(
      "The draft moved under this suggestion. Generate a new suggestion to review.",
      { description: "API Error: reused request id" },
    );
    expect(ctx.result.current.pendingSectionCount).toBe(0);
    expect(ctx.result.current.currentProposal).toBeNull();
  });

  it("refuses a destructive fallback when a populated target has no server proposal", async () => {
    const ctx = setup();
    mocks.start.mockResolvedValue({ ok: true, jobId: "job-1" });
    mocks.poll.mockResolvedValue({
      ok: true,
      status: "done",
      events: [],
      partialSuggestion: null,
      proposal: null,
      result: { mode: "full", suggestion: { learning_plan: [{ topic: "Overwrite?" }] } },
    });
    await act(async () => {
      await ctx.result.current.runGenerate("x");
    });
    expect(ctx.result.current.pendingAiByKey).toHaveProperty("learning_plan");
    vi.clearAllMocks();

    await act(async () => {
      await ctx.result.current.acceptPendingKey("learning_plan");
    });

    expect(mocks.update).not.toHaveBeenCalled();
    expect(mocks.apply).not.toHaveBeenCalled();
    expect(ctx.result.current.pendingAiByKey).toHaveProperty("learning_plan");
  });

  it("accepts a fresh generation into an empty target through the version-checked save", async () => {
    const syllabi = makeSyllabus({ contents: { learning_plan: [] } as never });
    const ctx = setup(syllabi);
    mocks.start.mockResolvedValue({ ok: true, jobId: "job-1" });
    mocks.poll.mockResolvedValue({
      ok: true,
      status: "done",
      events: [],
      partialSuggestion: null,
      proposal: null,
      result: { mode: "full", suggestion: { learning_plan: [{ topic: "Week 1" }] } },
    });
    await act(async () => {
      await ctx.result.current.runGenerate("x");
    });
    vi.clearAllMocks();

    mocks.update.mockResolvedValue({
      ok: true,
      contents: { learning_plan: [{ topic: "Week 1" }] },
      updatedAt: "2026-10-11T09:00:00.000Z",
      standardsRevision: "rev-3",
    });

    await act(async () => {
      await ctx.result.current.acceptPendingKey("learning_plan");
    });

    expect(mocks.apply).not.toHaveBeenCalled();
    expect(mocks.update).toHaveBeenCalledTimes(1);
    const updateOpts = mocks.update.mock.calls[0][2] as { expectedUpdatedAt?: string };
    expect(updateOpts.expectedUpdatedAt).toBe("2026-10-11T00:00:00.000Z");
    expect(ctx.result.current.pendingAiByKey).not.toHaveProperty("learning_plan");
    expect(ctx.onUpdatedAtChange).toHaveBeenCalledWith("2026-10-11T09:00:00.000Z");
  });
});

// handoff §50 — PROMPT-ONLY terminal clarification reruns. We assert the
// outgoing startSyllabusGeneration payload (mode / includeKeys / instruction),
// which is the real rerun contract driven by the buttons.
describe("useDraftSyllabusAi — prompt-only clarification reruns (§50)", () => {
  async function setupWithLatest(instruction: string) {
    mocks.start.mockResolvedValueOnce({ ok: false, error: "stop before poll" });
    const ctx = setup();
    await act(async () => { await ctx.result.current.runGenerate(instruction); });
    mocks.start.mockClear();
    return ctx;
  }

  it("full_mode_conflict / narrow reruns as a segment on routedKeys with the original instruction", async () => {
    const ctx = setup();
    await act(async () => {
      ctx.result.current.resolveTerminalClarification({
        kind: "full_mode_conflict", intent: "narrow",
        action: {
          type: "full_mode_conflict",
          routedKeys: ["suggested_additional_references"],
          instruction: "Add the selected books to Suggested Additional References.",
        },
      });
    });
    const payload = mocks.start.mock.calls[0][0];
    expect(payload.mode).toBe("segment");
    expect(payload.includeKeys).toEqual(["suggested_additional_references"]);
    expect(payload.instruction).toBe("Add the selected books to Suggested Additional References.");
  });

  it("full_mode_conflict / full reruns as full mode with a genuinely whole-document instruction", async () => {
    const ctx = setup();
    await act(async () => {
      ctx.result.current.resolveTerminalClarification({
        kind: "full_mode_conflict", intent: "full",
        action: {
          type: "full_mode_conflict",
          routedKeys: ["suggested_additional_references"],
          instruction: "Add the selected books to Suggested Additional References.",
        },
      });
    });
    const payload = mocks.start.mock.calls[0][0];
    expect(payload.mode).toBe("full");
    expect(payload.includeKeys).toBeUndefined();
    expect(payload.instruction).toMatch(/^Regenerate the complete syllabus in full\./);
    expect(payload.instruction).toContain("Add the selected books to Suggested Additional References.");
    expect(payload.instruction).toContain("not as a section-only change");
  });

  it("scope_conflict / change-selection reruns a segment on only the requested keys", async () => {
    const ctx = await setupWithLatest("Revise the course outcomes.");
    await act(async () => {
      ctx.result.current.resolveTerminalClarification({
        kind: "scope_conflict", intent: "change_selection",
        action: { type: "scope_conflict", requestedKeys: ["course_outcomes"], currentSelection: ["notes"] },
      });
    });
    const payload = mocks.start.mock.calls[0][0];
    expect(payload.mode).toBe("segment");
    expect(payload.includeKeys).toEqual(["course_outcomes"]);
    expect(payload.instruction).toBe("Revise the course outcomes.");
  });

  it("scope_conflict / add-to-selection reruns a segment on current + requested keys", async () => {
    const ctx = await setupWithLatest("Revise the course outcomes.");
    await act(async () => {
      ctx.result.current.resolveTerminalClarification({
        kind: "scope_conflict", intent: "add_to_selection",
        action: { type: "scope_conflict", requestedKeys: ["course_outcomes"], currentSelection: ["notes"] },
      });
    });
    const payload = mocks.start.mock.calls[0][0];
    expect(payload.mode).toBe("segment");
    expect(payload.includeKeys).toEqual(["notes", "course_outcomes"]);
  });
});

// §85 — Scope "Auto" is the empty-selection choice. The flag travels to the
// backend so a classifier-bound instruction is not mistaken for an explicit
// full regeneration, while every forced segment/full rerun stays non-Auto.
describe("useDraftSyllabusAi — Scope Auto flag", () => {
  it("sends auto:true when no section is selected (Scope Auto)", async () => {
    mocks.start.mockResolvedValueOnce({ ok: false, error: "stop before poll" });
    const ctx = setup();
    await act(async () => {
      await ctx.result.current.runGenerate("add topic sdgs for the content area, do not change already existing topics therea");
    });
    const payload = mocks.start.mock.calls[0][0];
    expect(payload.auto).toBe(true);
    expect(payload.mode).toBe("full");
    expect(payload.includeKeys).toBeUndefined();
  });

  it("sends auto:true for an empty instruction with no selection", async () => {
    mocks.start.mockResolvedValueOnce({ ok: false, error: "stop before poll" });
    const ctx = setup();
    await act(async () => { await ctx.result.current.runGenerate(""); });
    const payload = mocks.start.mock.calls[0][0];
    expect(payload.auto).toBe(true);
    expect(payload.mode).toBe("full");
    expect(payload.instruction).toBeUndefined();
  });

  it("sends auto:false when a section is selected", async () => {
    mocks.start.mockResolvedValueOnce({ ok: false, error: "stop before poll" });
    const ctx = setup();
    act(() => { ctx.result.current.setSelectedSectionIds(["learning_plan"]); });
    await act(async () => { await ctx.result.current.runGenerate("reword the topic for week 5"); });
    const payload = mocks.start.mock.calls[0][0];
    expect(payload.auto).toBe(false);
    expect(payload.mode).toBe("segment");
    expect(payload.includeKeys).toEqual(["learning_plan"]);
  });

  it("sends auto:false for the explicit-full clarification rerun", async () => {
    mocks.start.mockResolvedValueOnce({ ok: false, error: "stop before poll" });
    const ctx = setup();
    await act(async () => {
      ctx.result.current.resolveTerminalClarification({
        kind: "full_mode_conflict", intent: "full",
        action: {
          type: "full_mode_conflict",
          routedKeys: ["learning_plan"],
          instruction: "add topic sdgs for the content area, do not change already existing topics therea",
        },
      });
    });
    const payload = mocks.start.mock.calls[0][0];
    expect(payload.auto).toBe(false);
    expect(payload.mode).toBe("full");
    expect(payload.includeKeys).toBeUndefined();
  });

  it("sends auto:false for a section-choice rerun (includeKeys)", async () => {
    mocks.start.mockResolvedValueOnce({ ok: false, error: "stop before poll" });
    const ctx = setup();
    await act(async () => {
      ctx.result.current.resolveTerminalClarification({
        kind: "section_choice", intent: "select_section", optionKey: "learning_plan",
        action: {
          type: "section_choice", instruction: "reword the topic for week 5",
          message: "Which section?",
          options: [{ key: "learning_plan", label: "Learning Plan" }],
        },
      });
    });
    const payload = mocks.start.mock.calls[0][0];
    expect(payload.auto).toBe(false);
    expect(payload.mode).toBe("segment");
    expect(payload.includeKeys).toEqual(["learning_plan"]);
  });

  it("honors an explicit runOptions.auto override", async () => {
    mocks.start.mockResolvedValueOnce({ ok: false, error: "stop before poll" });
    const ctx = setup();
    await act(async () => { await ctx.result.current.runGenerate("text", { auto: false }); });
    expect(mocks.start.mock.calls[0][0].auto).toBe(false);
  });
});
