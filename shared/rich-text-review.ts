import { parseFragment, serialize, serializeOuter, type DefaultTreeAdapterMap } from "parse5";

type Node = DefaultTreeAdapterMap["node"];
export function richTextReviewUnits(html: string) {
  const root = parseFragment(html, { sourceCodeLocationInfo: true });
  const units: { key: string; html: string; nodeIds: string[]; start: number; end: number }[] = [];
  let textIndex = 0;
  const containsTable = (node: Node): boolean => node.nodeName === "table" ||
    ("childNodes" in node && node.childNodes.some(containsTable));
  function visit(node: Node, path: number[], owner?: (typeof units)[number]) {
    if (node.nodeName === "#text") {
      const text = node as DefaultTreeAdapterMap["textNode"];
      if (text.sourceCodeLocation && text.value.trim()) {
        owner?.nodeIds.push(`node_section_text_text_${textIndex}`);
        textIndex++;
      }
      return;
    }
    let unit = owner;
    if ("tagName" in node && (node.tagName === "td" || node.tagName === "th" ||
      !owner && !["table", "thead", "tbody", "tfoot", "tr", "colgroup", "col"].includes(node.tagName) && !containsTable(node))) {
      const location = node.sourceCodeLocation;
      if (location) {
        unit = { key: JSON.stringify(path), html: serialize(node), nodeIds: [], start: location.startOffset, end: location.endOffset };
        units.push(unit);
      }
    }
    if ("childNodes" in node) node.childNodes.forEach((child, index) => visit(child, [...path, index], unit));
  }
  root.childNodes.forEach((node, index) => visit(node, [index]));
  return units;
}

// Preserve layout and spans; typography and serialization differences alone
// are not table structure changes. Paths address parsed nodes, not headings.
export function richTextReviewShape(html: string): string {
  function read(node: Node): unknown[] {
    if (!("childNodes" in node)) return [];
    const children = node.childNodes.flatMap(read);
    if (!("tagName" in node) || ["strong", "b", "em", "i", "u", "s", "strike", "span", "a", "code", "sup", "sub"].includes(node.tagName)) return children;
    return [[node.tagName, node.attrs.filter(attr => ["rowspan", "colspan"].includes(attr.name)), children]];
  }
  return JSON.stringify(read(parseFragment(html)));
}

// Both the review UI and apply service must avoid restoring a cell from a
// different row when regeneration reordered otherwise unchanged rows.
export function hasShiftedRichTextRows(current: string, suggested: string): boolean {
  const text = (node: Node): string => node.nodeName === "#text"
    ? (node as DefaultTreeAdapterMap["textNode"]).value
    : "childNodes" in node ? node.childNodes.map(text).join("") : "";
  function rows(node: Node): string[] {
    if (node.nodeName === "tr") {
      const html = serializeOuter(node);
      return [JSON.stringify([richTextReviewShape(html), richTextReviewUnits(html)
        .map(unit => text(parseFragment(unit.html)).normalize("NFC").replace(/\s+/gu, " ").trim())])];
    }
    return "childNodes" in node ? node.childNodes.flatMap(rows) : [];
  }
  const before = rows(parseFragment(current));
  const after = rows(parseFragment(suggested));
  return before.some((key, index) => before.indexOf(key) === before.lastIndexOf(key) &&
    after.indexOf(key) === after.lastIndexOf(key) && after.includes(key) && after.indexOf(key) !== index);
}

export function restoreRichTextReviewUnit(pending: string, current: string, key: string) {
  const target = richTextReviewUnits(pending).find(unit => unit.key === key);
  const source = richTextReviewUnits(current).find(unit => unit.key === key);
  if (!target || !source) return pending;
  return pending.slice(0, target.start) + current.slice(source.start, source.end) + pending.slice(target.end);
}
