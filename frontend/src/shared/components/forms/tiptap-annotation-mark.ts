import { Mark, mergeAttributes } from "@tiptap/core";

import {
  ANNOTATION_ATTRIBUTE,
  annotationColorClass,
  annotationDimensionColor,
  getAnnotationDimension,
  normalizeAnnotationMarkKey,
  type AnnotationDimensionLike,
} from "@syllabus-system/shared";
import { ANNOTATION_SHORTCUTS, applyAnnotationShortcut } from "@/shared/utils/annotation-shortcuts";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    annotation: {
      setAnnotation: (attributes: { key: string }) => ReturnType;
      toggleAnnotation: (attributes: { key: string }) => ReturnType;
      unsetAnnotation: () => ReturnType;
    };
  }
}

/**
 * Manual highlight. The stored payload is the dimension key only — colours
 * are resolved from the configured dimensions at render and export time, so
 * content never carries a colour name.
 *
 * A mark type excludes itself, so applying a second dimension over a marked
 * range replaces the first instead of nesting two keys on one run.
 *
 * Any stored key of slug shape is accepted, not just the three built-ins: a
 * PC-configured dimension can produce spans, and the editor must not delete
 * them on the next save. The rendered span carries the palette class of its
 * configured dimension (globals.css); a custom key with no configured
 * dimension falls back to the neutral tint.
 */
export const AnnotationMark = Mark.create({
  name: "annotation",

  addOptions() {
    return {
      // Configured dimensions for the program being edited; their palette
      // class colours the rendered mark. Undefined = built-in defaults.
      annotationDimensions: undefined as readonly AnnotationDimensionLike[] | undefined,
    };
  },
  // Typing at the edge of a marked range must not inherit the highlight: the
  // instructor marks a statement, not everything typed after it.
  inclusive: false,

  addAttributes() {
    return {
      key: {
        default: null,
        // Same rule as the DOCX parser and the coverage reader: the value is
        // trimmed and lowercased before it is validated.
        parseHTML: (element: HTMLElement) => normalizeAnnotationMarkKey(element.getAttribute(ANNOTATION_ATTRIBUTE)),
        renderHTML: (attributes: Record<string, unknown>) => {
          const key = normalizeAnnotationMarkKey(attributes.key);
          if (!key) return {};
          // Non-visual signal, no extra DOM: a screen reader hears the dimension
          // behind the tint, and the title gives it to any pointer user.
          // The configured dimension (when the editor was given the program's
          // settings) supplies both the colour and the long name; built-ins
          // fall back to their static record, and an unconfigured custom key
          // is humanised.
          // Only the title: an aria-label on the span would be announced on
          // top of the marked text and read the phrase twice.
          const configured = this.options.annotationDimensions?.find(
            (dimension: AnnotationDimensionLike) => normalizeAnnotationMarkKey(dimension.key) === key,
          );
          const record = configured ?? getAnnotationDimension(key);
          const name = record?.name
            ?? key.replace(/[_-]+/g, " ").replace(/^./, character => character.toUpperCase());
          const colorClass = record ? annotationColorClass(annotationDimensionColor(record)) : undefined;
          return {
            [ANNOTATION_ATTRIBUTE]: key,
            title: `${name} highlight`,
            ...(colorClass ? { class: colorClass } : {}),
          };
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
          normalizeAnnotationMarkKey((element as HTMLElement).getAttribute(ANNOTATION_ATTRIBUTE)) ? null : false,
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
