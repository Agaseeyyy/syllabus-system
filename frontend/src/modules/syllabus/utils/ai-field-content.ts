import { parseFragment, type DefaultTreeAdapterMap } from "parse5";
import { cleanHtmlForDisplay } from "@/shared/utils/rich-text";

/** Ignore HTML serialization and typography when reviewing content changes. */
export function comparableAiFieldContent(value: string, includeFormatting = false): string {
  function read(node: DefaultTreeAdapterMap["node"]): string {
    if (node.nodeName === "#text") return (node as DefaultTreeAdapterMap["textNode"]).value;
    if (!("childNodes" in node)) return "";
    const children = node.childNodes.map(read).join("");
    if (!("tagName" in node)) return children;
    const tag = node.tagName;
    if (includeFormatting && ["strong", "b", "em", "i", "u", "s", "strike"].includes(tag)) {
      const mark = ({ b: "strong", i: "em", strike: "s" } as Record<string, string>)[tag] ?? tag;
      return `<${mark}>${children}</${mark}>`;
    }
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

/** Annotation marks are content: a span-only difference is a real change. */
function annotationSignature(value: string): string {
  const signatures: string[] = [];
  function textOf(node: DefaultTreeAdapterMap["node"]): string {
    if (node.nodeName === "#text") return (node as DefaultTreeAdapterMap["textNode"]).value;
    if (!("childNodes" in node)) return "";
    return node.childNodes.map(textOf).join("");
  }
  function visit(node: DefaultTreeAdapterMap["node"]): void {
    if (node.nodeName === "span" && "attrs" in node) {
      const attr = node.attrs.find(entry => entry.name === "data-annotation");
      if (attr) signatures.push(`${attr.value.toLowerCase()}:${textOf(node)}`);
    }
    if ("childNodes" in node) node.childNodes.forEach(visit);
  }
  visit(parseFragment(String(value)));
  return signatures.join("\n");
}

function fieldChanged(before: string, after: string, includeFormatting: boolean): boolean {
  return comparableAiFieldContent(before, includeFormatting) !== comparableAiFieldContent(after, includeFormatting)
    || annotationSignature(before) !== annotationSignature(after);
}

/** Compare only the fields shown in review, using the same rules as cell diffs. */
export function hasAiContentChanges(current: unknown, suggested: unknown, fields?: readonly string[], includeFormatting = true): boolean {
  if (suggested === undefined) return false;
  if (typeof suggested === "string") return fieldChanged(typeof current === "string" ? current : "", suggested, includeFormatting);
  if (!Array.isArray(suggested)) return true;
  const before = Array.isArray(current) ? current : [];
  if (before.length !== suggested.length) return true;
  return suggested.some((row, index) => {
    const names = fields ?? Object.keys(row).filter(name => !name.startsWith("_"));
    return names.some(name => Object.hasOwn(row, name) &&
      fieldChanged(String(before[index]?.[name] ?? ""), String(row[name] ?? ""), includeFormatting));
  });
}
