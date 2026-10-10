import { Extension, Mark } from "@tiptap/core";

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
