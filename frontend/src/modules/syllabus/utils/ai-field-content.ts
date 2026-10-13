import { parseFragment, type DefaultTreeAdapterMap } from "parse5";
import { cleanHtmlForDisplay } from "@/shared/utils/rich-text";

/** Ignore HTML serialization and typography when reviewing content changes. */
export function comparableAiFieldContent(value: string): string {
  function read(node: DefaultTreeAdapterMap["node"]): string {
    if (node.nodeName === "#text") return (node as DefaultTreeAdapterMap["textNode"]).value;
    if (!("childNodes" in node)) return "";
    const children = node.childNodes.map(read).join("");
    if (!("tagName" in node)) return children;
    const tag = node.tagName;
    // Keep row/cell/list boundaries: equal text does not imply equal structure.
    if (["table", "tr", "td", "th", "ul", "ol", "li"].includes(tag)) {
      const spans = node.attrs.filter(({ name }) => ["rowspan", "colspan", "start"].includes(name))
        .sort((a, b) => a.name.localeCompare(b.name))
        .map(({ name, value: attribute }) => `${name}=${attribute}`).join(";");
      return `<${tag}:${spans}>${children}</${tag}>`;
    }
    return ["p", "div", "section", "h1", "h2", "h3", "h4", "h5", "h6", "br"].includes(tag)
      ? `${children}\n` : children;
  }
  return read(parseFragment(cleanHtmlForDisplay(value))).normalize("NFC").replace(/\s+/gu, " ").trim();
}
