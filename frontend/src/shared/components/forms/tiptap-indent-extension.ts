import { findParentNodeClosestToPos } from "@tiptap/core";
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
    };
  },

  addCommands() {
    return {
      ...this.parent?.(),
      indent: () =>
        ({ state, dispatch, commands }) => {
          const sourceList = findParentNodeClosestToPos(state.selection.$from, (node) => node.type.name === "orderedList");
          const itemIndex = sourceList ? state.selection.$from.index(sourceList.depth) : 0;
          const existingChild = itemIndex > 0 ? sourceList?.node.child(itemIndex - 1).lastChild : null;
          const createsNumericOutline = sourceList && ["decimal", "outline"].includes(sourceList.node.attrs.listStyle)
            && existingChild?.type.name !== "orderedList";
          if (commands.sinkListItem && commands.sinkListItem("listItem")) {
            const { $from } = state.selection;
            const list = findParentNodeClosestToPos($from, (node) => node.type.name === "orderedList");
            if (list && (createsNumericOutline || list.node.attrs.listStyle === "outline")) {
              for (let depth = list.depth; depth > 0; depth -= 1) {
                const ancestor = $from.node(depth);
                if (ancestor.type.name === "bulletList") break;
                if (ancestor.type.name !== "orderedList") continue;
                if (!["decimal", "outline"].includes(ancestor.attrs.listStyle)) break;
                if (ancestor.attrs.listStyle === "decimal" && dispatch) {
                  state.tr.setNodeMarkup($from.before(depth), undefined, { ...ancestor.attrs, listStyle: "outline" });
                }
              }
            }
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
            if (findParentNodeClosestToPos(selection.$from, (node) => node.type.name === "listItem")) return false;
            const pos = selection.$from.before();
            const node = state.doc.nodeAt(pos);
            if (node && node.type.name === this.name) {
              applyIndent(pos, node);
            }
          } else {
            state.doc.nodesBetween(selection.from, selection.to, (node, pos) => {
              if (node.type.name === "listItem") return false;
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
            if (findParentNodeClosestToPos(selection.$from, (node) => node.type.name === "listItem")) return false;
            const pos = selection.$from.before();
            const node = state.doc.nodeAt(pos);
            if (node && node.type.name === this.name) {
              applyOutdent(pos, node);
            }
          } else {
            state.doc.nodesBetween(selection.from, selection.to, (node, pos) => {
              if (node.type.name === "listItem") return false;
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
