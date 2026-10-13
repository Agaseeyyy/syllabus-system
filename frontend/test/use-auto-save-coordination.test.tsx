// @vitest-environment node
// Runs under the node environment with a manual jsdom global (see jsdom-env.ts):
// this sandbox cannot boot a jsdom Vitest worker inside the hardcoded 60s start window.
import "./jsdom-env";

import { act, renderHook } from "@testing-library/react";
import { useForm } from "react-hook-form";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  update: vi.fn(),
  updateField: vi.fn(),
}));

vi.mock("@/modules/syllabus/actions/update-syllabus.action", () => ({
  updateSyllabus: (...a: unknown[]) => mocks.update(...a),
  updateSyllabusField: (...a: unknown[]) => mocks.updateField(...a),
}));

import { useAutoSave } from "@/modules/syllabus/hooks/use-auto-save";
import type {
  SyllabusContents,
  SyllabusDraftFormValues,
} from "@/modules/syllabus/types/syllabus";

const identity = (c: SyllabusContents) => c;

function setup(opts?: {
  disabled?: boolean;
  activeFieldKey?: string | null;
  expectedUpdatedAt?: string | null;
  pausedRef?: { current: boolean };
  contents?: Record<string, unknown>;
}) {
  const onSaveSuccess = vi.fn();
  const expectedUpdatedAt =
    opts?.expectedUpdatedAt === null ? undefined : "2026-10-11T00:00:00.000Z";
  let formRef: ReturnType<typeof useForm<SyllabusDraftFormValues>> | null = null;

  const initialContents = (opts?.contents ?? { notes: "clean" }) as SyllabusDraftFormValues["contents"];

  const { result, rerender } = renderHook(
    ({ activeFieldKey }: { activeFieldKey?: string | null }) => {
      const form = useForm<SyllabusDraftFormValues>({
        defaultValues: { contents: initialContents },
      });
      // react-hook-form formState is proxy-backed; subscribe so out-of-render reads stay fresh.
      void form.formState.isDirty;
      formRef = form;
      return useAutoSave(
        form,
        "syl-1",
        identity,
        opts?.disabled ?? false,
        activeFieldKey ?? opts?.activeFieldKey ?? null,
        {
          expectedUpdatedAt,
          standardsRevision: "rev-1",
          onSaveSuccess,
          pausedRef: opts?.pausedRef,
        },
      );
    },
    { initialProps: { activeFieldKey: undefined as string | null | undefined } },
  );

  return { result, rerender, formRef: () => formRef!, onSaveSuccess };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("useAutoSave — save coordination", () => {
  it("persists a forced whole-draft save even when authored fields are clean", async () => {
    const ctx = setup();
    mocks.update.mockResolvedValue({ ok: true, contents: { notes: "clean" }, updatedAt: "2026-10-11T06:00:00.000Z" });
    await act(async () => { await ctx.result.current.flushSave(null, undefined, true); });
    expect(mocks.update).toHaveBeenCalledWith("syl-1", { notes: "clean" }, expect.objectContaining({ expectedUpdatedAt: "2026-10-11T00:00:00.000Z" }));
    expect(ctx.onSaveSuccess).toHaveBeenCalledWith(expect.objectContaining({ updatedAt: "2026-10-11T06:00:00.000Z" }));
  });

  it("flushes a version-checked whole-draft save and resets to canonical contents", async () => {
    const ctx = setup();
    act(() => {
      ctx.formRef().register("contents.notes");
      ctx.formRef().setValue("contents.notes", "edited", { shouldDirty: true });
    });
    mocks.update.mockResolvedValue({
      ok: true,
      contents: { notes: "canonical" },
      updatedAt: "2026-10-11T06:00:00.000Z",
    });

    await act(async () => {
      await ctx.result.current.flushSave(null);
    });

    // version-checked against the current canonical version + standards revision
    const [id, contents, opts] = mocks.update.mock.calls[0] as [
      string,
      SyllabusContents,
      { expectedUpdatedAt?: string; standardsRevision?: string },
    ];
    expect(id).toBe("syl-1");
    expect(contents).toEqual({ notes: "edited" });
    expect(opts.expectedUpdatedAt).toBe("2026-10-11T00:00:00.000Z");
    expect(opts.standardsRevision).toBe("rev-1");

    // canonical response flows back through onSaveSuccess (drives editor version)
    expect(ctx.onSaveSuccess).toHaveBeenCalledWith({
      updatedAt: "2026-10-11T06:00:00.000Z",
      contents: { notes: "canonical" },
    });

    // dirty state cleared after a successful save
    expect(ctx.formRef().formState.isDirty).toBe(false);
    expect(ctx.formRef().getValues("contents")).toEqual({ notes: "canonical" });
    expect(await ctx.result.current.drainInflightSaves()).toBe("2026-10-11T06:00:00.000Z");
    act(() => {
      ctx.formRef().setValue("contents.notes", "next-edit", { shouldDirty: true });
    });
    mocks.update.mockResolvedValue({ ok: true, contents: { notes: "next-edit" }, updatedAt: "2026-10-11T07:00:00.000Z" });
    await act(async () => { await ctx.result.current.flushSave(null); });
    expect(mocks.update.mock.lastCall?.[2].expectedUpdatedAt).toBe("2026-10-11T06:00:00.000Z");
  });

  it("does not flush when autosave is disabled", async () => {
    const ctx = setup({ disabled: true });
    act(() => {
      ctx.formRef().register("contents.notes");
      ctx.formRef().setValue("contents.notes", "edited", { shouldDirty: true });
    });

    let out: unknown;
    await act(async () => {
      out = await ctx.result.current.flushSave(null);
    });

    expect(out).toBeNull();
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("does not flush a clean form", async () => {
    const ctx = setup();
    let out: unknown;
    await act(async () => {
      out = await ctx.result.current.flushSave(null);
    });
    expect(out).toBeNull();
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("refuses to write without a trusted baseline (fallback draft)", async () => {
    const ctx = setup({ expectedUpdatedAt: null });
    act(() => {
      ctx.formRef().register("contents.notes");
      ctx.formRef().setValue("contents.notes", "edited", { shouldDirty: true });
    });

    let out: unknown;
    await act(async () => {
      out = await ctx.result.current.flushSave(null);
    });

    expect(out).toBeNull();
    expect(mocks.update).not.toHaveBeenCalled();
    expect(mocks.updateField).not.toHaveBeenCalled();
  });

  it("does not flush while paused unless forced", async () => {
    const pausedRef = { current: true };
    const ctx = setup({ pausedRef });
    act(() => {
      ctx.formRef().register("contents.notes");
      ctx.formRef().setValue("contents.notes", "edited", { shouldDirty: true });
    });
    mocks.update.mockResolvedValue({ ok: true, contents: { notes: "canonical" }, updatedAt: "x" });

    let out: unknown;
    await act(async () => {
      out = await ctx.result.current.flushSave(null);
    });
    expect(out).toBeNull();
    expect(mocks.update).not.toHaveBeenCalled();

    // A forced save (AI flush) bypasses the pause gate but honours single-flight.
    await act(async () => {
      out = await ctx.result.current.flushSave(null, undefined, true);
    });
    expect(mocks.update).toHaveBeenCalledTimes(1);
    expect(out).toMatchObject({ ok: true });
  });

  it("routes a field-scoped flush through updateSyllabusField with version options", async () => {
    const ctx = setup();
    act(() => {
      ctx.formRef().register("contents.notes");
      ctx.formRef().setValue("contents.notes", "edited", { shouldDirty: true });
    });
    mocks.updateField.mockResolvedValue({
      ok: true,
      fieldKey: "notes",
      value: "canonical-field",
      updatedAt: "2026-10-11T06:00:00.000Z",
    });

    await act(async () => {
      await ctx.result.current.flushSave("notes");
    });

    expect(mocks.updateField).toHaveBeenCalledWith(
      "syl-1",
      "notes",
      "edited",
      { expectedUpdatedAt: "2026-10-11T00:00:00.000Z", standardsRevision: "rev-1" },
    );
    expect(mocks.update).not.toHaveBeenCalled();
    expect(ctx.onSaveSuccess).toHaveBeenCalledWith({ updatedAt: "2026-10-11T06:00:00.000Z" });
    expect(ctx.formRef().formState.isDirty).toBe(false);
  });

  it("field save preserves unsaved sibling edits (only the saved field clears dirty)", async () => {
    const ctx = setup({ contents: { notes: "clean", objectives: "clean-obj" } });
    act(() => {
      ctx.formRef().register("contents.notes");
      ctx.formRef().register("contents.objectives");
      ctx.formRef().setValue("contents.notes", "saved-note", { shouldDirty: true });
      ctx.formRef().setValue("contents.objectives", "sibling-edit", { shouldDirty: true });
    });
    mocks.updateField.mockResolvedValue({
      ok: true,
      fieldKey: "notes",
      value: "saved-note",
      updatedAt: "2026-10-11T06:00:00.000Z",
    });

    await act(async () => {
      await ctx.result.current.flushSave("notes");
    });

    const form = ctx.formRef();
    // saved field is clean now…
    expect(form.getFieldState("contents.notes").isDirty).toBe(false);
    // …but the sibling that was never sent stays dirty with its local value.
    expect(form.getFieldState("contents.objectives").isDirty).toBe(true);
    expect(form.getValues("contents.objectives")).toBe("sibling-edit");
    expect(form.formState.isDirty).toBe(true);
  });

  it("field edited while the save is in flight keeps the newer value dirty", async () => {
    const ctx = setup();
    act(() => {
      ctx.formRef().register("contents.notes");
      ctx.formRef().setValue("contents.notes", "typed-v1", { shouldDirty: true });
    });

    let releaseSave!: (v: unknown) => void;
    mocks.updateField.mockReturnValue(
      new Promise((resolve) => {
        releaseSave = resolve;
      }),
    );

    let savePromise!: Promise<unknown>;
    await act(async () => {
      savePromise = ctx.result.current.flushSave("notes")!;
      // Let updateSyllabusField capture the submitted value, then type more.
      await Promise.resolve();
      act(() => {
        ctx.formRef().setValue("contents.notes", "typed-v2-later", { shouldDirty: true });
      });
      releaseSave({
        ok: true,
        fieldKey: "notes",
        value: "typed-v1",
        updatedAt: "2026-10-11T06:00:00.000Z",
      });
      await savePromise;
    });

    const form = ctx.formRef();
    // The post-capture edit must survive the canonical reset and stay pending.
    expect(form.getValues("contents.notes")).toBe("typed-v2-later");
    expect(form.getFieldState("contents.notes").isDirty).toBe(true);
    act(() => {
      form.setValue("contents.notes", "typed-v1", { shouldDirty: true });
    });
    expect(form.getFieldState("contents.notes").isDirty).toBe(false);
  });

  it("whole save re-applies only sections changed after capture and keeps them dirty", async () => {
    const ctx = setup({ contents: { notes: "clean", objectives: "clean-obj" } });
    act(() => {
      ctx.formRef().register("contents.notes");
      ctx.formRef().register("contents.objectives");
      ctx.formRef().setValue("contents.notes", "submitted-note", { shouldDirty: true });
      ctx.formRef().setValue("contents.objectives", "submitted-obj", { shouldDirty: true });
    });

    let releaseSave!: (v: unknown) => void;
    mocks.update.mockReturnValue(
      new Promise((resolve) => {
        releaseSave = resolve;
      }),
    );

    let savePromise!: Promise<unknown>;
    await act(async () => {
      savePromise = ctx.result.current.flushSave(null)!;
      // Snapshot was captured (both sections = submitted-*). Type into notes only.
      await Promise.resolve();
      act(() => {
        ctx.formRef().setValue("contents.notes", "edited-after-capture", { shouldDirty: true });
      });
      releaseSave({
        ok: true,
        contents: { notes: "canonical-note", objectives: "canonical-obj" },
        updatedAt: "2026-10-11T06:00:00.000Z",
      });
      await savePromise;
    });

    const form = ctx.formRef();
    // objectives matched the snapshot → canonical value, clean.
    expect(form.getValues("contents.objectives")).toBe("canonical-obj");
    expect(form.getFieldState("contents.objectives").isDirty).toBe(false);
    // notes diverged after capture → local value kept, dirty.
    expect(form.getValues("contents.notes")).toBe("edited-after-capture");
    expect(form.getFieldState("contents.notes").isDirty).toBe(true);
    expect(form.formState.isDirty).toBe(true);
  });

  it("drain waits for an in-flight save to settle before returning", async () => {
    const ctx = setup();
    act(() => {
      ctx.formRef().register("contents.notes");
      ctx.formRef().setValue("contents.notes", "edited", { shouldDirty: true });
    });

    let releaseSave!: (v: unknown) => void;
    mocks.update.mockReturnValue(
      new Promise((resolve) => {
        releaseSave = resolve;
      }),
    );

    let drained = false;
    let drainPromise!: Promise<void>;
    await act(async () => {
      const save = ctx.result.current.flushSave(null);
      drainPromise = ctx.result.current.drainInflightSaves().then(() => {
        drained = true;
      });
      // flush while the save is still in flight must not let drain resolve yet
      await Promise.resolve();
      expect(drained).toBe(false);
      releaseSave({ ok: true, contents: { notes: "canonical" }, updatedAt: "x" });
      await save;
      await drainPromise;
    });

    expect(drained).toBe(true);
  });
});
