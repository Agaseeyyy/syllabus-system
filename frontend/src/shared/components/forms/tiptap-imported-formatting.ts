import { Extension, Mark } from "@tiptap/core";

export const ImportedListSpacing = Extension.create({
  name: "importedListSpacing",
  addGlobalAttributes() {
    return [{
      types: ["orderedList", "bulletList"],
      attributes: {
        ...Object.fromEntries(["indent", "hanging", "origin"].map((name) => [
        `importedList${name}`,
        {
          default: null,
          parseHTML: (element: HTMLElement) => {
            const value = element.getAttribute(`data-list-${name}`);
            return value !== null && /^-?\d+(?:\.\d+)?$/.test(value) && Math.abs(Number(value)) <= 2000 && (name !== "hanging" || Number(value) >= 0) ? Number(value) : null;
          },
          renderHTML: (attributes: Record<string, unknown>) => {
            const value = attributes[`importedList${name}`];
            return typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= 2000 && (name !== "hanging" || value >= 0)
              ? { [`data-list-${name}`]: value, style: `--list-${name}:${value}pt` } : {};
          },
        },
        ])),
        outlineTrailingDot: {
          default: null,
          parseHTML: (element: HTMLElement) => element.getAttribute("data-list-trailing-dot") === "false" ? false : null,
          renderHTML: (attributes: Record<string, unknown>) => attributes.outlineTrailingDot === false ? { "data-list-trailing-dot": "false" } : {},
        },
      },
    }];
  },
});

export const ImportedTextStyle = Mark.create({
  name: "importedTextStyle",
  addAttributes() {
    return {
      fontSize: {
        default: null,
        parseHTML: (element) => element.style.fontSize || null,
        renderHTML: (attributes) => attributes.fontSize ? { style: `font-size:${attributes.fontSize}` } : {},
      },
      fontFamily: {
        default: null,
        parseHTML: (element) => element.style.fontFamily || null,
        renderHTML: (attributes) => attributes.fontFamily ? { style: `font-family:${attributes.fontFamily}` } : {},
      },
      color: {
        default: null,
        parseHTML: (element) => element.style.color || null,
        renderHTML: (attributes) => attributes.color ? { style: `color:${attributes.color}` } : {},
      },
    };
  },
  parseHTML() { return [{ tag: "span[style]" }]; },
  renderHTML({ HTMLAttributes }) { return ["span", HTMLAttributes, 0]; },
});

export const ImportedParagraphSpacing = Extension.create({
  name: "importedParagraphSpacing",
  addGlobalAttributes() {
    return [{
      types: ["paragraph"],
      attributes: {
        fontSize: {
          default: null,
          parseHTML: (element) => element.style.fontSize || null,
          renderHTML: (attributes) => attributes.fontSize ? { style: `font-size:${attributes.fontSize}` } : {},
        },
        marginTop: {
          default: null,
          parseHTML: (element) => element.style.marginTop || null,
          renderHTML: (attributes) => attributes.marginTop ? { style: `margin-top:${attributes.marginTop}` } : {},
        },
        marginBottom: {
          default: null,
          parseHTML: (element) => element.style.marginBottom || null,
          renderHTML: (attributes) => attributes.marginBottom ? { style: `margin-bottom:${attributes.marginBottom}` } : {},
        },
        lineHeight: {
          default: null,
          parseHTML: (element) => element.style.lineHeight || null,
          renderHTML: (attributes) => attributes.lineHeight ? { style: `line-height:${attributes.lineHeight}` } : {},
        },
      },
    }];
  },
});
