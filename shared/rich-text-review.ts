import { parseFragment, serialize, type DefaultTreeAdapterMap } from "parse5";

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
  function read(node: Node): unknown {
    if (node.nodeName === "#text") return null;
    if (!("childNodes" in node)) return null;
    const children = node.childNodes.map(read).filter(value => value !== null);
    return "tagName" in node ? [node.tagName, node.attrs.filter(attr => ["rowspan", "colspan"].includes(attr.name)), children] : children;
  }
  return JSON.stringify(read(parseFragment(html)));
}

export function restoreRichTextReviewUnit(pending: string, current: string, key: string) {
  const target = richTextReviewUnits(pending).find(unit => unit.key === key);
  const source = richTextReviewUnits(current).find(unit => unit.key === key);
  if (!target || !source) return pending;
  return pending.slice(0, target.start) + current.slice(source.start, source.end) + pending.slice(target.end);
}
