import Paragraph from "@tiptap/extension-paragraph";

export interface IndentOptions {
  indentSize: number;
  maxIndent: number;
  minIndent: number;
}

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    paragraphIndent: {
      indent: () => ReturnType;
      outdent: () => ReturnType;
      /** Set paragraph alignment; null/“left” clears to the default. */
      setTextAlign: (alignment: string) => ReturnType;
    };
  }
}

function parseIndentLevel(element: HTMLElement, indentSize: number): number {
  const style = element.style?.paddingLeft || element.style?.marginLeft || "";
  const match = String(style).match(/^(\d+(?:\.\d+)?)px$/);
  if (match) {
    const pixels = Number.parseFloat(match[1]);
    return Math.round(pixels / indentSize);
  }
  return 0;
}

export const IndentParagraph = Paragraph.extend<IndentOptions>({
  name: "paragraph",

  addOptions() {
    return {
      ...this.parent?.(),
      indentSize: 20,
      maxIndent: 8,
      minIndent: 0,
    };
  },

  addAttributes() {
    return {
      ...this.parent?.(),
      indent: {
        default: 0,
        parseHTML: (element) => parseIndentLevel(element, this.options.indentSize),
        renderHTML: (attributes) => {
          const level = Number(attributes.indent) || 0;
          if (level <= 0) return {};
          return {
            style: `padding-left: ${level * this.options.indentSize}px;`,
          };
        },
      },
      // Paragraph text alignment ("left" | "center" | "right" | "justify").
      // Rendered as inline style so the backend's parseStyleTextAlign can
      // read it straight from the stored HTML.
      textAlign: {
        default: null,
        parseHTML: (element) => {
          const value = element.style?.textAlign || "";
          return ["left", "center", "right", "justify"].includes(value) ? value : null;
        },
        renderHTML: (attributes) => {
          if (!attributes.textAlign) return {};
          return { style: `text-align: ${attributes.textAlign};` };
        },
      },
    };
  },

  addCommands() {
    return {
      ...this.parent?.(),
      indent: () =>
        ({ state, dispatch, commands }) => {
          // If cursor is inside a list item, sink/nest the list item
          if (commands.sinkListItem && commands.sinkListItem("listItem")) {
            return true;
          }

          const { selection } = state;
          const { maxIndent } = this.options;
          const tr = state.tr;
          let changed = false;

          const applyIndent = (pos: number, node: typeof state.doc.children[number]) => {
            const current = Number(node.attrs.indent) || 0;
            const next = Math.min(current + 1, maxIndent);
            if (next !== current) {
              tr.setNodeMarkup(pos, undefined, { ...node.attrs, indent: next });
              changed = true;
            }
          };

          if (selection.empty) {
            const pos = selection.$from.before();
            const node = state.doc.nodeAt(pos);
            if (node && node.type.name === this.name) {
              applyIndent(pos, node);
            }
          } else {
            state.doc.nodesBetween(selection.from, selection.to, (node, pos) => {
              if (node.type.name !== this.name) return true;
              applyIndent(pos, node);
              return false;
            });
          }

          if (changed && dispatch) {
            dispatch(tr);
            return true;
          }
          return false;
        },
      outdent:
        () =>
        ({ state, dispatch, commands }) => {
          // If cursor is inside a nested list item, lift/outdent the list item
          if (commands.liftListItem && commands.liftListItem("listItem")) {
            return true;
          }

          const { selection } = state;
          const { minIndent } = this.options;
          const tr = state.tr;
          let changed = false;

          const applyOutdent = (pos: number, node: typeof state.doc.children[number]) => {
            const current = Number(node.attrs.indent) || 0;
            const next = Math.max(current - 1, minIndent);
            if (next !== current) {
              tr.setNodeMarkup(pos, undefined, { ...node.attrs, indent: next });
              changed = true;
            }
          };

          if (selection.empty) {
            const pos = selection.$from.before();
            const node = state.doc.nodeAt(pos);
            if (node && node.type.name === this.name) {
              applyOutdent(pos, node);
            }
          } else {
            state.doc.nodesBetween(selection.from, selection.to, (node, pos) => {
              if (node.type.name !== this.name) return true;
              applyOutdent(pos, node);
              return false;
            });
          }

          if (changed && dispatch) {
            dispatch(tr);
            return true;
          }
          return false;
        },
      setTextAlign:
        (alignment: "left" | "center" | "right" | "justify" | null | string) =>
        ({ state, dispatch, commands }) => {
          const { selection } = state;
          const tr = state.tr;
          let changed = false;

          const applyAlign = (pos: number, node: typeof state.doc.children[number]) => {
            if (node.type.name !== this.name) return;
            const value = String(alignment);
            const next =
              !value || value === "left" ? null : (value as "center" | "right" | "justify");
            if (node.attrs.textAlign !== next) {
              tr.setNodeMarkup(pos, undefined, { ...node.attrs, textAlign: next });
              changed = true;
            }
          };

          if (selection.empty) {
            const pos = selection.$from.before();
            const node = state.doc.nodeAt(pos);
            if (node) applyAlign(pos, node);
          } else {
            state.doc.nodesBetween(selection.from, selection.to, (node, pos) => {
              applyAlign(pos, node);
              return false;
            });
          }

          if (!changed) {
            // Fall back to tiptap's standard command when the custom attr
            // path did not change anything (e.g. selection inside lists).
            return commands.setTextAlign?.(alignment ?? "left") ?? true;
          }
          if (dispatch) dispatch(tr);
          return true;
        },
    };
  },

  addKeyboardShortcuts() {
    return {
      ...this.parent?.(),
      Tab: () => this.editor.commands.indent(),
      "Shift-Tab": () => this.editor.commands.outdent(),
    };
  },
});
