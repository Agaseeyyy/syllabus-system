import type { Editor } from "@tiptap/react";

import { ANNOTATION_KEYS, type AnnotationKey } from "@syllabus-system/shared";

/**
 * Keyboard shortcuts for the manual highlight layer.
 *
 * Deliberately NOT Alt+1/2/3: on Windows and Linux Chrome/Edge reserve
 * Alt+1..8 for switching browser tabs, and Alt+digit is also a menu accelerator
 * on some Linux desktops. Alt+Shift+digit is unbound in Chrome, Firefox and
 * Safari, and no existing Tiptap binding in this app uses it.
 */
export const ANNOTATION_SHORTCUTS: Record<string, AnnotationKey> = {
  "Alt-Shift-1": "sdg",
  "Alt-Shift-2": "gad",
  "Alt-Shift-3": "ai",
};

/** Human-readable form for tooltips: "Alt+Shift+1". Custom keys have none. */
export function annotationShortcutLabel(key: string): string {
  const entry = Object.entries(ANNOTATION_SHORTCUTS).find(([, value]) => value === key);
  return (entry?.[0] ?? "").replace(/-/g, "+");
}

// The shortcut fires inside the editor extension, outside React. The ribbon's
// live region subscribes here so the change is still announced.
type ShortcutListener = (key: string) => void;
const listeners = new Set<ShortcutListener>();

export function subscribeAnnotationShortcuts(listener: ShortcutListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * The one place a shortcut applies a mark, so it can be unit-tested without a
 * DOM. Kept free of editor internals beyond the chainable command surface.
 */
export function applyAnnotationShortcut(
  editor: Pick<Editor, "chain">,
  key: string,
): boolean {
  if (!ANNOTATION_KEYS.includes(key as AnnotationKey)) return false;
  editor.chain().focus().toggleAnnotation({ key }).run();
  for (const listener of listeners) listener(key);
  return true;
}

/** Live-region text for a shortcut press (announced, never focus-stealing). */
export function describeAnnotationShortcut(key: string): string {
  return `${key.toUpperCase()} highlight toggled`;
}
