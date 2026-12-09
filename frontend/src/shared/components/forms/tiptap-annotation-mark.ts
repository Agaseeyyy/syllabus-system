import { Mark, mergeAttributes } from "@tiptap/core";

import { ANNOTATION_ATTRIBUTE, normalizeAnnotationKey, type AnnotationKey } from "@syllabus-system/shared";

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
          return key ? { [ANNOTATION_ATTRIBUTE]: key } : {};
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
