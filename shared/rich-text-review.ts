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
        // §57: `serialize(node)` emits only a node's CHILDREN, so a stored
        // `<p style="text-align:center"><strong>TITLE</strong></p>` would be
        // reduced to `<strong>TITLE</strong>` and its centering lost in the
        // preview (same class of bug as §56's cell re-emission). For that one
        // narrow shape, keep the wrapper with serializeOuter. Every other unit
        // stays byte-identical; comparableAiFieldContent ignores style attrs
        // so review/apply keys and change detection are unaffected.
        const style = "tagName" in node
          ? node.attrs.find(attr => attr.name === "style")?.value ?? "" : "";
        const centeredBoldTitle = "tagName" in node && node.tagName === "p" &&
          /\btext-align\s*:\s*center\b/i.test(style) &&
          (node.childNodes ?? []).some(child => "tagName" in child && (child.tagName === "strong" || child.tagName === "b"));
        // §58: a canonical reference list `<ul data-list-style="disc" …>` has
        // the same problem — children-only serialization drops the stored list
        // envelope (and its data-list-style) from the suggestion preview. Keep
        // the wrapper for list units too; nothing else changes.
        const listUnit = "tagName" in node && (node.tagName === "ul" || node.tagName === "ol");
        const html = centeredBoldTitle || listUnit ? serializeOuter(node) : serialize(node);
        unit = { key: JSON.stringify(path), html, nodeIds: [], start: location.startOffset, end: location.endOffset };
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

// Match within each container so a heading or inserted row cannot shift every
// cell. Unmatched content stays explicit instead of borrowing an unrelated value.
export function alignRichTextReviewUnits(current: string, suggested: string) {
  const before = richTextReviewUnits(current);
  const after = richTextReviewUnits(suggested);
  type Unit = (typeof before)[number];
  type Entry = { current?: Unit; suggested?: Unit };
  type Item = { node: Node; path: number[] };
  const entries: Entry[] = [];
  const text = (node: Node): string => node.nodeName === "#text"
    ? (node as DefaultTreeAdapterMap["textNode"]).value
    : "childNodes" in node ? node.childNodes.map(text).join("") : "";
  const children = ({ node, path }: Item, units: Unit[]): Item[] => "childNodes" in node
    ? node.childNodes.flatMap((child, index) => {
      const item = { node: child, path: [...path, index] };
      // Editor wrappers and pretty-printed whitespace are not content identity.
      if (child.nodeName === "#text" && !text(child).trim()) return [];
      return child.nodeName === "div" && !units.some(unit => unit.key === JSON.stringify(item.path)) ? children(item, units) : [item];
    }) : [];
  const unitOf = (item: Item, units: Unit[]) => units.find(unit => unit.key === JSON.stringify(item.path));
  const kind = (item: Item, units: Unit[]) => ["td", "th"].includes(item.node.nodeName)
    ? "cell" : unitOf(item, units) ? "block" : item.node.nodeName;
  const signature = (item: Item, units: Unit[]) => JSON.stringify([
    kind(item, units), text(item.node).normalize("NFC").replace(/\s+/gu, " ").trim(),
  ]);
  function match(oldItem?: Item, newItem?: Item) {
    const oldUnit = oldItem && unitOf(oldItem, before);
    const newUnit = newItem && unitOf(newItem, after);
    if (oldUnit || newUnit) {
      if (oldUnit && newUnit) entries.push({ current: oldUnit, suggested: newUnit });
      else {
        if (oldUnit) entries.push({ current: oldUnit });
        else if (oldItem) align(children(oldItem, before), []);
        if (newUnit) entries.push({ suggested: newUnit });
        else if (newItem) align([], children(newItem, after));
      }
    } else align(oldItem ? children(oldItem, before) : [], newItem ? children(newItem, after) : []);
  }
  function align(oldItems: Item[], newItems: Item[]) {
    const rowAnchor = (item: Item, units: Unit[]) => item.node.nodeName === "tr"
      ? text(children(item, units)[0]?.node ?? item.node).normalize("NFC").replace(/\s+/gu, " ").trim() : null;
    const oldAnchors = oldItems.map(item => rowAnchor(item, before));
    const newAnchors = newItems.map(item => rowAnchor(item, after));
    const key = (item: Item, units: Unit[], anchor: string | null) => anchor &&
      oldAnchors.filter(value => value === anchor).length === 1 && newAnchors.filter(value => value === anchor).length === 1
      ? JSON.stringify(["tr", anchor]) : signature(item, units);
    const oldKeys = oldItems.map((item, index) => key(item, before, oldAnchors[index]));
    const newKeys = newItems.map((item, index) => key(item, after, newAnchors[index]));
    const lengths = Array.from({ length: oldItems.length + 1 }, () => new Uint32Array(newItems.length + 1));
    for (let i = oldItems.length - 1; i >= 0; i--) for (let j = newItems.length - 1; j >= 0; j--) {
      lengths[i][j] = oldKeys[i] === newKeys[j] ? lengths[i + 1][j + 1] + 1 : Math.max(lengths[i + 1][j], lengths[i][j + 1]);
    }
    let i = 0;
    let j = 0;
    function gap(oldEnd: number, newEnd: number) {
      const ambiguous = new Set(oldItems.slice(i, oldEnd).map(item => kind(item, before)).filter(value =>
        oldItems.slice(i, oldEnd).filter(item => kind(item, before) === value).length !==
        newItems.slice(j, newEnd).filter(item => kind(item, after) === value).length));
      while (i < oldEnd && j < newEnd) {
        const oldKind = kind(oldItems[i], before);
        const newKind = kind(newItems[j], after);
        const oldCount = oldItems.slice(i, oldEnd).filter(item => kind(item, before) === oldKind).length;
        const newCount = newItems.slice(j, newEnd).filter(item => kind(item, after) === oldKind).length;
        if (oldKind === newKind && !ambiguous.has(oldKind)) match(oldItems[i++], newItems[j++]);
        else if (ambiguous.has(oldKind) || !newCount || oldCount > newCount) match(oldItems[i++]);
        else match(undefined, newItems[j++]);
      }
      while (i < oldEnd) match(oldItems[i++]);
      while (j < newEnd) match(undefined, newItems[j++]);
    }
    while (i < oldItems.length && j < newItems.length) {
      if (!lengths[i][j]) break;
      let oldEnd = i;
      let newEnd = j;
      while (oldEnd < oldItems.length && newEnd < newItems.length && oldKeys[oldEnd] !== newKeys[newEnd]) {
        if (lengths[oldEnd + 1][newEnd] > lengths[oldEnd][newEnd + 1]) oldEnd++;
        else newEnd++;
      }
      gap(oldEnd, newEnd);
      if (i < oldItems.length && j < newItems.length) match(oldItems[i++], newItems[j++]);
    }
    gap(oldItems.length, newItems.length);
  }
  align(children({ node: parseFragment(current), path: [] }, before), children({ node: parseFragment(suggested), path: [] }, after));
  return entries;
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
