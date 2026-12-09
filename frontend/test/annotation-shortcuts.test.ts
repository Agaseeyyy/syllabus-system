import { describe, expect, it, vi } from "vitest";

import {
  ANNOTATION_SHORTCUTS,
  annotationShortcutLabel,
  applyAnnotationShortcut,
  describeAnnotationShortcut,
  subscribeAnnotationShortcuts,
} from "@/shared/utils/annotation-shortcuts";

type ShortcutEditor = Parameters<typeof applyAnnotationShortcut>[0];

function fakeEditor() {
  const toggleAnnotation = vi.fn(() => chain);
  const run = vi.fn(() => true);
  const focus = vi.fn(() => chain);
  const chain = { focus, toggleAnnotation, run };
  // Only the chainable surface the helper touches is mocked; the cast keeps the
  // test free of a full Tiptap editor.
  const editor = { chain: vi.fn(() => chain) } as unknown as ShortcutEditor;
  return { editor, chain, toggleAnnotation, run, focus };
}

describe("annotation keyboard shortcuts", () => {
  it("binds one shortcut per dimension and none of the browser tab digits", () => {
    expect(ANNOTATION_SHORTCUTS).toEqual({ "Alt-Shift-1": "sdg", "Alt-Shift-2": "gad", "Alt-Shift-3": "ai" });
    for (const shortcut of Object.keys(ANNOTATION_SHORTCUTS)) {
      // Alt+digit alone switches browser tabs on Windows/Linux.
      expect(shortcut.startsWith("Alt-Shift-")).toBe(true);
    }
  });

  it("applies the mark for the bound dimension", () => {
    const { editor, focus, toggleAnnotation, run } = fakeEditor();
    expect(applyAnnotationShortcut(editor, "gad")).toBe(true);
    expect(focus).toHaveBeenCalled();
    expect(toggleAnnotation).toHaveBeenCalledWith({ key: "gad" });
    expect(run).toHaveBeenCalled();
  });

  it("refuses a key that is not a dimension", () => {
    const { editor, chain } = fakeEditor();
    expect(applyAnnotationShortcut(editor, "red" as never)).toBe(false);
    expect(chain.toggleAnnotation).not.toHaveBeenCalled();
  });

  it("announces the shortcut to subscribers and stops after unsubscribe", () => {
    const seen: string[] = [];
    const unsubscribe = subscribeAnnotationShortcuts((key) => seen.push(key));
    const { editor } = fakeEditor();
    applyAnnotationShortcut(editor, "ai");
    unsubscribe();
    applyAnnotationShortcut(editor, "sdg");
    expect(seen).toEqual(["ai"]);
  });

  it("labels tooltips and announcements", () => {
    expect(annotationShortcutLabel("sdg")).toBe("Alt+Shift+1");
    expect(describeAnnotationShortcut("ai")).toBe("AI highlight toggled");
  });
});
