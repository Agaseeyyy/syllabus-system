import { Mark, mergeAttributes } from "@tiptap/core";

import {
  ANNOTATION_ATTRIBUTE,
  getAnnotationDimension,
  normalizeAnnotationKey,
  type AnnotationKey,
} from "@syllabus-system/shared";
import { ANNOTATION_SHORTCUTS, applyAnnotationShortcut } from "@/shared/utils/annotation-shortcuts";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    annotation: {
      setAnnotation: (attributes: { key: AnnotationKey }) => ReturnType;
      toggleAnnotation: (attributes: { key: AnnotationKey }) => ReturnType;
      unsetAnnotation: () => ReturnType;
    };
  }
}

/**
 * Manual SDG / GAD / AI highlight. The stored payload is the dimension key
 * only — colours are resolved from ANNOTATION_DIMENSIONS at render and export
 * time, so content never carries a colour name.
 *
 * A mark type excludes itself, so applying a second dimension over a marked
 * range replaces the first instead of nesting two keys on one run.
 */
export const AnnotationMark = Mark.create({
  name: "annotation",
  // Typing at the edge of a marked range must not inherit the highlight: the
  // instructor marks a statement, not everything typed after it.
  inclusive: false,

  addAttributes() {
    return {
      key: {
        default: null,
        // Same rule as the DOCX parser and the coverage reader: the value is
        // trimmed and lowercased before it is validated.
        parseHTML: (element: HTMLElement) => normalizeAnnotationKey(element.getAttribute(ANNOTATION_ATTRIBUTE)),
        renderHTML: (attributes: Record<string, unknown>) => {
          const key = normalizeAnnotationKey(attributes.key);
          if (!key) return {};
          // Non-visual signal, no extra DOM: a screen reader hears the dimension
          // behind the tint, and the title gives it to any pointer user.
          const name = getAnnotationDimension(key)?.name ?? key.toUpperCase();
          // Only the title: an aria-label on the span would be announced on
          // top of the marked text and read the phrase twice.
          return { [ANNOTATION_ATTRIBUTE]: key, title: `${name} highlight` };
        },
      },
    };
  },

  parseHTML() {
    return [
      {
        tag: `span[${ANNOTATION_ATTRIBUTE}]`,
        // An unknown dimension is not an annotation: drop the mark rather than
        // carrying an unstyled span through the document.
        getAttrs: (element) =>
          normalizeAnnotationKey((element as HTMLElement).getAttribute(ANNOTATION_ATTRIBUTE)) ? null : false,
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    return ["span", mergeAttributes(HTMLAttributes), 0];
  },

  // Alt+Shift+1/2/3 toggle the three dimensions without leaving the editor
  // (Alt+digit alone is the browser's tab switcher on Windows/Linux).
  addKeyboardShortcuts() {
    return Object.fromEntries(
      Object.entries(ANNOTATION_SHORTCUTS).map(([shortcut, key]) => [
        shortcut,
        () => applyAnnotationShortcut(this.editor, key),
      ]),
    );
  },

  addCommands() {
    return {
      setAnnotation:
        (attributes) =>
        ({ commands }) =>
          commands.setMark(this.name, attributes),
      toggleAnnotation:
        (attributes) =>
        ({ commands }) =>
          commands.toggleMark(this.name, attributes),
      unsetAnnotation:
        () =>
        ({ commands }) =>
          commands.unsetMark(this.name),
    };
  },
});
