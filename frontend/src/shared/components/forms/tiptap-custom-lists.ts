import BulletList from "@tiptap/extension-bullet-list";
import OrderedList from "@tiptap/extension-ordered-list";

export type BulletListStyle = "disc" | "circle" | "square" | "dash" | "check";
export type OrderedListStyle = "outline" | "decimal" | "alpha-lower" | "alpha-upper" | "roman-lower" | "roman-upper";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    customLists: {
      setBulletListStyle: (style: BulletListStyle) => ReturnType;
      setOrderedListStyle: (style: OrderedListStyle) => ReturnType;
    };
  }
}

export const CustomBulletList = BulletList.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      listStyle: {
        default: "disc",
        parseHTML: (element) => element.getAttribute("data-list-style") || "disc",
        renderHTML: (attributes) => {
          return {
            "data-list-style": attributes.listStyle || "disc",
            class: `list-style-${attributes.listStyle || "disc"}`,
          };
        },
      },
    };
  },

  addCommands() {
    return {
      ...this.parent?.(),
      setBulletListStyle:
        (style: BulletListStyle) =>
        ({ commands }) => {
          return commands.updateAttributes(this.name, { listStyle: style });
        },
    };
  },
});

export const CustomOrderedList = OrderedList.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      listStyle: {
        default: "outline",
        parseHTML: (element) => element.getAttribute("data-list-style") || "outline",
        renderHTML: (attributes) => {
          return {
            "data-list-style": attributes.listStyle || "outline",
            class: `list-style-${attributes.listStyle || "outline"}`,
          };
        },
      },
    };
  },

  addCommands() {
    return {
      ...this.parent?.(),
      setOrderedListStyle:
        (style: OrderedListStyle) =>
        ({ commands }) => {
          return commands.updateAttributes(this.name, { listStyle: style });
        },
    };
  },
});
