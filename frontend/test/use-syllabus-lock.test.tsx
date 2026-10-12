// @vitest-environment node
// Runs under the node environment with a manual jsdom global (see jsdom-env.ts):
// this sandbox cannot boot a jsdom Vitest worker inside the hardcoded 60s start window.
import "./jsdom-env";

import { describe, expect, it, vi, beforeEach } from "vitest";
import { act, renderHook } from "@testing-library/react";

const mocks = vi.hoisted(() => ({
  session: { user: { id: "u1", name: "Me" } },
  toast: {
    info: vi.fn(),
    message: vi.fn(),
    success: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock("@/shared/lib/auth/auth-client", () => ({
  authClient: {
    useSession: () => ({ data: mocks.session }),
  },
}));

vi.mock("sonner", () => ({ toast: mocks.toast }));

class FakeEventSource {
  static instances: FakeEventSource[] = [];
  onmessage: ((event: { data: string }) => void) | null = null;
  closed = false;

  constructor(public url: string) {
    FakeEventSource.instances.push(this);
  }

  close() {
    this.closed = true;
  }

  emit(payload: unknown) {
    this.onmessage?.({ data: JSON.stringify(payload) });
  }

  static latest() {
    return FakeEventSource.instances[FakeEventSource.instances.length - 1];
  }
}

vi.stubGlobal("EventSource", FakeEventSource);
vi.stubGlobal(
  "fetch",
  vi.fn(async () => ({ ok: false, json: async () => ({}) })),
);

import { useSyllabusLock } from "@/modules/syllabus/hooks/use-syllabus-lock";

function setup(
  onRemoteFieldUpdate?: (
    fieldKey: string,
    value: unknown,
    updatedBy?: string,
    updatedAt?: string,
  ) => void,
) {
  return renderHook(
    (p: { onRemoteFieldUpdate?: typeof onRemoteFieldUpdate }) =>
      useSyllabusLock({
        syllabusId: "s1",
        onRemoteFieldUpdate: p.onRemoteFieldUpdate,
      }),
    { initialProps: { onRemoteFieldUpdate } },
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  FakeEventSource.instances = [];
});

describe("useSyllabusLock", () => {
  it("connects one EventSource to the syllabus events endpoint", () => {
    setup();
    expect(FakeEventSource.instances).toHaveLength(1);
    expect(FakeEventSource.instances[0].url).toBe("/api/v1/syllabus/s1/events");
  });

  it("applies foreign field locks from INITIAL_FIELD_LOCKS but drops own locks", () => {
    const { result } = setup();
    act(() =>
      FakeEventSource.latest().emit({
        type: "INITIAL_FIELD_LOCKS",
        locks: {
          mine: { userId: "u1", userName: "Me", expiresAt: 1 },
          theirs: { userId: "u2", userName: "Other", expiresAt: 2 },
        },
      }),
    );
    expect(result.current.isFieldLockedByOther("mine")).toBe(false);
    expect(result.current.isFieldLockedByOther("theirs")).toBe(true);
    expect(result.current.getFieldLockedByName("theirs")).toBe("Other");
  });

  it("removes a lock when FIELD_LOCK_CHANGED reports it locked by self", () => {
    const { result } = setup();
    act(() =>
      FakeEventSource.latest().emit({
        type: "FIELD_LOCK_CHANGED",
        fieldKey: "f1",
        isLocked: true,
        lockedBy: { userId: "u2", userName: "Other", expiresAt: 1 },
      }),
    );
    expect(result.current.isFieldLockedByOther("f1")).toBe(true);

    act(() =>
      FakeEventSource.latest().emit({
        type: "FIELD_LOCK_CHANGED",
        fieldKey: "f1",
        isLocked: true,
        lockedBy: { userId: "u1", userName: "Me", expiresAt: 2 },
      }),
    );
    expect(result.current.isFieldLockedByOther("f1")).toBe(false);
  });

  it("invokes the latest onRemoteFieldUpdate for FIELD_SAVED from another user", () => {
    const cb1 = vi.fn();
    const { rerender } = setup(cb1);
    act(() =>
      FakeEventSource.latest().emit({
        type: "FIELD_SAVED",
        fieldKey: "course_title",
        value: "A",
        updatedBy: "Other",
        updatedAt: "2026-10-11T01:00:00.000Z",
      }),
    );
    expect(cb1).toHaveBeenCalledTimes(1);
    expect(cb1).toHaveBeenCalledWith("course_title", "A", "Other", "2026-10-11T01:00:00.000Z");

    const cb2 = vi.fn();
    rerender({ onRemoteFieldUpdate: cb2 });
    act(() =>
      FakeEventSource.latest().emit({
        type: "FIELD_SAVED",
        fieldKey: "course_title",
        value: "B",
        updatedBy: "Other",
      }),
    );
    expect(cb2).toHaveBeenCalledTimes(1);
    expect(cb2).toHaveBeenCalledWith("course_title", "B", "Other", undefined);
    expect(cb1).toHaveBeenCalledTimes(1);
  });

  it("ignores FIELD_SAVED attributed to the current user name", () => {
    const cb = vi.fn();
    setup(cb);
    act(() =>
      FakeEventSource.latest().emit({
        type: "FIELD_SAVED",
        fieldKey: "f",
        value: "v",
        updatedBy: "Me",
      }),
    );
    expect(cb).not.toHaveBeenCalled();
  });

  it("invokes onRemoteUpdate for SYLLABUS_SAVED from another user, forwarding the remote version", () => {
    const onRemoteUpdate = vi.fn();
    const { rerender } = renderHook(
      (p: { onRemoteUpdate: typeof onRemoteUpdate }) =>
        useSyllabusLock({ syllabusId: "s1", onRemoteUpdate: p.onRemoteUpdate }),
      { initialProps: { onRemoteUpdate } },
    );
    act(() =>
      FakeEventSource.latest().emit({
        type: "SYLLABUS_SAVED",
        contents: { references: "x" },
        updatedBy: "Other",
        updatedAt: "2026-10-11T02:00:00.000Z",
      }),
    );
    expect(onRemoteUpdate).toHaveBeenCalledWith(
      { references: "x" },
      "Other",
      "2026-10-11T02:00:00.000Z",
    );

    const onRemoteUpdate2 = vi.fn();
    rerender({ onRemoteUpdate: onRemoteUpdate2 });
    act(() =>
      FakeEventSource.latest().emit({
        type: "SYLLABUS_SAVED",
        contents: { references: "y" },
        updatedBy: "Other",
      }),
    );
    expect(onRemoteUpdate2).toHaveBeenCalledWith({ references: "y" }, "Other", undefined);
  });
});
