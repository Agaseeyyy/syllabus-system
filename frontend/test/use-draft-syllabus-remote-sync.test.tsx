// @vitest-environment node
// Runs under the node environment with a manual jsdom global (see jsdom-env.ts):
// this sandbox cannot boot a jsdom Vitest worker inside the hardcoded 60s start window.
import "./jsdom-env";

import { act, renderHook } from "@testing-library/react";
import { useForm } from "react-hook-form";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useDraftSyllabusRemoteSync } from "@/modules/syllabus/hooks/use-draft-syllabus-remote-sync";
import type {
  SyllabusContents,
  SyllabusDraftFormValues,
} from "@/modules/syllabus/types/syllabus";

function setup(contents: Record<string, unknown>) {
  const onVersionChange = vi.fn();
  let formRef: ReturnType<typeof useForm<SyllabusDraftFormValues>> | null = null;

  const { result } = renderHook(() => {
    const form = useForm<SyllabusDraftFormValues>({
      defaultValues: { contents: contents as SyllabusDraftFormValues["contents"] },
    });
    void form.formState.isDirty;
    formRef = form;
    return useDraftSyllabusRemoteSync({ form, onVersionChange });
  });

  return { result, formRef: () => formRef!, onVersionChange };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("useDraftSyllabusRemoteSync — remote collaborative saves", () => {
  it("adopts a remote full save while preserving locally-dirty sections and advancing the baseline", () => {
    const ctx = setup({ notes: "server-old", objectives: "server-old-obj" });
    act(() => {
      ctx.formRef().register("contents.notes");
      ctx.formRef().register("contents.objectives");
      // User is mid-edit on notes; objectives stays clean.
      ctx.formRef().setValue("contents.notes", "my-unsaved-edit", { shouldDirty: true });
    });

    act(() => {
      ctx.result.current.onRemoteUpdate(
        { notes: "remote-new", objectives: "remote-new-obj" },
        "Other",
        "2026-10-11T07:00:00.000Z",
      );
    });

    const form = ctx.formRef();
    // Clean section adopts the remote value…
    expect(form.getValues("contents.objectives")).toBe("remote-new-obj");
    expect(form.getFieldState("contents.objectives").isDirty).toBe(false);
    // …dirty section survives the remote reset and stays pending.
    expect(form.getValues("contents.notes")).toBe("my-unsaved-edit");
    expect(form.getFieldState("contents.notes").isDirty).toBe(true);
    expect(form.formState.isDirty).toBe(true);
    // Remote version becomes the new concurrency baseline.
    expect(ctx.onVersionChange).toHaveBeenCalledWith("2026-10-11T07:00:00.000Z");
  });

  it("does not clobber an actively-edited field on a remote field save", () => {
    const ctx = setup({ notes: "server-old" });
    act(() => {
      ctx.formRef().register("contents.notes");
      ctx.formRef().setValue("contents.notes", "typing-now", { shouldDirty: true });
    });

    act(() => {
      ctx.result.current.onRemoteFieldUpdate(
        "notes",
        "remote-value",
        "Other",
        "2026-10-11T07:30:00.000Z",
      );
    });

    // Local edit kept; still dirty; baseline advanced.
    expect(ctx.formRef().getValues("contents.notes")).toBe("typing-now");
    expect(ctx.formRef().getFieldState("contents.notes").isDirty).toBe(true);
    expect(ctx.onVersionChange).toHaveBeenCalledWith("2026-10-11T07:30:00.000Z");
  });

  it("adopts a remote field value when the field is clean", () => {
    const ctx = setup({ notes: "server-old" });
    act(() => {
      ctx.formRef().register("contents.notes");
    });

    act(() => {
      ctx.result.current.onRemoteFieldUpdate("notes", "remote-value", "Other");
    });

    expect(ctx.formRef().getValues("contents.notes")).toBe("remote-value");
    expect(ctx.formRef().getFieldState("contents.notes").isDirty).toBe(false);
    // No remote version on the event → baseline unchanged.
    expect(ctx.onVersionChange).not.toHaveBeenCalled();
  });

  it("advances the baseline to a server-loaded canonical version carried through the loaded draft", () => {
    // Mirrors the editor wiring: the loaded draft's updatedAt seeds the baseline,
    // and a remote save replaces it rather than resetting to empty.
    const ctx = setup({ notes: "loaded" });
    act(() => {
      ctx.result.current.onRemoteUpdate({ notes: "remote" }, "Other", "2026-10-11T08:00:00.000Z");
    });
    expect(ctx.onVersionChange).toHaveBeenCalledWith("2026-10-11T08:00:00.000Z");
  });
});
