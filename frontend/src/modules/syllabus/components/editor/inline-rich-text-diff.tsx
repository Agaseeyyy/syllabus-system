import type { ReactNode } from "react";
import {
  parseFragment,
  serialize,
  serializeOuter,
  type DefaultTreeAdapterMap,
} from "parse5";
import { cleanHtmlForDisplay, isHtml } from "@/shared/utils/rich-text";
import { comparableAiFieldContent } from "@/modules/syllabus/utils/ai-field-content";

type Node = DefaultTreeAdapterMap["node"];
type Element = DefaultTreeAdapterMap["element"];

type Tone = "added" | "removed" | "unchanged";

// The line diff must render at the exact same size and paragraph/list spacing
// as normal field text (FieldText in section-ai-diff-parts.tsx). Without a
// shared wrapper, block units and list items inherit the larger review-card
// font, so added lines look bigger than the surrounding text.
export const RICH_TEXT_TYPOGRAPHY_CLASS =
  "rich-text-content text-xs [&_p]:m-0 [&_p]:leading-relaxed keep-empty-line [&_ul]:list-disc [&_ul]:ml-4 [&_ol]:list-decimal [&_ol]:ml-4 [&_u]:underline overflow-x-auto max-w-full [&_table]:w-full [&_table]:border-collapse [&_table]:my-1.5 [&_th]:border [&_th]:border-current [&_th]:px-2.5 [&_th]:py-1.5 [&_th]:font-semibold [&_th]:bg-current/5 [&_td]:border [&_td]:border-current [&_td]:px-2.5 [&_td]:py-1.5";

// Display-only tones. `line-through` is kept verbatim so removed lines read as
// struck through, the same convention as the legacy whole-cell diff.
const TONE_CLASS: Record<Tone, string> = {
  unchanged: "",
  added: "rounded border border-success/25 bg-success/10 px-1.5 py-0.5 text-foreground",
  removed: "rounded border border-destructive/20 bg-destructive/10 px-1.5 py-0.5 text-destructive/90 line-through decoration-destructive/40",
};

const LIST_TAGS = new Set(["ul", "ol"]);
const INLINE_MARKS = new Set([
  "strong", "b", "em", "i", "u", "s", "strike", "span", "a", "code", "sup", "sub", "br",
]);
const BLOCK_TAGS = new Set([
  "p", "div", "section", "article", "blockquote", "pre", "hr",
  "h1", "h2", "h3", "h4", "h5", "h6",
]);

interface Item {
  node: Element;
  signature: string;
}

interface Unit {
  kind: "list" | "block" | "inline" | "plain";
  tag?: string;
  html: string;
  text?: string;
  signature: string;
  attrs?: string;
  items?: Item[];
}

interface Entry<T> {
  before?: T;
  after?: T;
}

function isElement(node: Node): node is Element {
  return "tagName" in node;
}

function serializeNode(node: Node): string {
  if (isElement(node)) return serializeOuter(node);
  if (node.nodeName === "#text") return escapeText((node as DefaultTreeAdapterMap["textNode"]).value);
  return serialize(node as DefaultTreeAdapterMap["documentFragment"]);
}

function escapeText(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function normalizeSignature(value: string): string {
  // comparableAiFieldContent appends "\n" after block tags; a collapsed space
  // before a closing tag is whitespace, not a content difference.
  return value.normalize("NFC").replace(/\s+/gu, " ").replace(/ +<\//g, "</").trim();
}

function signatureOf(tagKind: string, html: string, reviewFormatting: boolean): string {
  return `${tagKind}\u0000${normalizeSignature(comparableAiFieldContent(html, reviewFormatting))}`;
}

function escapeAttr(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function attrsString(element: Element): string {
  return element.attrs.filter(({ name }) => name !== "class")
    .map(({ name, value }) => ` ${name}="${escapeAttr(value)}"`).join("");
}

/**
 * Tables and ambiguous nesting are deliberately left to the legacy two-block
 * diff: a table row/cell diff is not a line diff and must not be guessed at.
 */
function hasUnsupportedStructure(root: DefaultTreeAdapterMap["documentFragment"]): boolean {
  let unsupported = false;
  function walk(node: Node) {
    if (!isElement(node)) return;
    if (node.tagName === "table") {
      unsupported = true;
      return;
    }
    if (INLINE_MARKS.has(node.tagName) && node.childNodes.some(child =>
      isElement(child) && (BLOCK_TAGS.has(child.tagName) || LIST_TAGS.has(child.tagName) || child.tagName === "li"))) {
      unsupported = true;
    }
    if (node.tagName === "li" && node.childNodes.some(child => isElement(child) && LIST_TAGS.has(child.tagName))) {
      unsupported = true;
    }
    node.childNodes.forEach(walk);
  }
  root.childNodes.forEach(walk);
  return unsupported;
}

function extractUnits(value: string, reviewFormatting: boolean): Unit[] | null {
  if (!value) return [];

  // Plain text: one unit per line. No HTML parsing, no normalization surprise.
  if (!isHtml(value)) {
    return value.split("\n").map(line => ({
      kind: "plain" as const,
      html: line,
      text: line,
      signature: `plain\u0000${normalizeSignature(line)}`,
    }));
  }

  const root = parseFragment(cleanHtmlForDisplay(value));
  if (hasUnsupportedStructure(root)) return null;

  const units: Unit[] = [];
  let inline: Node[] = [];
  const flushInline = () => {
    if (!inline.length) return;
    const html = inline.map(serializeNode).join("");
    units.push({ kind: "inline", html, signature: signatureOf("inline", html, reviewFormatting) });
    inline = [];
  };

  for (const node of root.childNodes) {
    if (node.nodeName === "#text") {
      if ((node as DefaultTreeAdapterMap["textNode"]).value.trim()) inline.push(node);
      continue;
    }
    if (!isElement(node)) {
      inline.push(node);
      continue;
    }
    if (LIST_TAGS.has(node.tagName)) {
      flushInline();
      const children = node.childNodes.filter(isElement);
      // Only a flat list of <li> is safe to align item-by-item.
      if (children.some(child => child.tagName !== "li")) return null;
      const items: Item[] = children.map(li => ({
        node: li,
        signature: signatureOf("li", serializeOuter(li), reviewFormatting),
      }));
      units.push({
        kind: "list",
        tag: node.tagName,
        html: serializeOuter(node),
        signature: `list:${node.tagName}`,
        attrs: attrsString(node),
        items,
      });
      continue;
    }
    if (BLOCK_TAGS.has(node.tagName)) {
      flushInline();
      const html = serializeOuter(node);
      units.push({
        kind: "block",
        tag: node.tagName,
        html,
        signature: signatureOf(node.tagName, html, reviewFormatting),
      });
      continue;
    }
    inline.push(node);
  }
  flushInline();
  return units;
}

/**
 * LCS alignment. Lists pair by tag (their item signature changes when an item
 * is added/removed, but the wrapper must still be diffed in place); every other
 * unit pairs by its normalized signature so unchanged lines never duplicate.
 */
function align<T extends { signature: string }>(
  before: T[],
  after: T[],
  listTag?: (item: T) => string | undefined,
): Entry<T>[] {
  const n = before.length;
  const m = after.length;
  const lengths = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  const equal = (a: T, b: T) => {
    if (listTag) {
      const aTag = listTag(a);
      const bTag = listTag(b);
      if (aTag || bTag) return Boolean(aTag && bTag && aTag === bTag);
    }
    return a.signature === b.signature;
  };
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) {
    lengths[i][j] = equal(before[i], after[j])
      ? lengths[i + 1][j + 1] + 1
      : Math.max(lengths[i + 1][j], lengths[i][j + 1]);
  }
  const entries: Entry<T>[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (equal(before[i], after[j])) {
      entries.push({ before: before[i], after: after[j] });
      i++;
      j++;
    } else if (lengths[i + 1][j] >= lengths[i][j + 1]) {
      entries.push({ before: before[i++] });
    } else {
      entries.push({ after: after[j++] });
    }
  }
  while (i < n) entries.push({ before: before[i++] });
  while (j < m) entries.push({ after: after[j++] });
  return entries;
}

function serializeWithTone(element: Element, tone: Tone): string {
  const attrs = element.attrs.map(attribute => ({ ...attribute }));
  if (tone !== "unchanged") {
    const existing = attrs.find(attribute => attribute.name === "class");
    const value = `${existing?.value ?? ""} ${TONE_CLASS[tone]}`.trim();
    if (existing) existing.value = value;
    else attrs.push({ name: "class", value });
    const marker = attrs.find(attribute => attribute.name === "data-diff-line");
    if (marker) marker.value = tone;
    else attrs.push({ name: "data-diff-line", value: tone });
  }
  return serializeOuter({ ...element, attrs });
}

function renderUnit(unit: Unit, tone: Tone, key: string): ReactNode {
  if (unit.kind === "plain") {
    return <div key={key} data-diff-line={tone} className={`whitespace-pre-wrap ${TONE_CLASS[tone]}`}>{unit.text ?? ""}</div>;
  }
  return (
    <div key={key} data-diff-line={tone} className={TONE_CLASS[tone] || undefined}
      dangerouslySetInnerHTML={{ __html: unit.html }} />
  );
}

function renderList(list: Unit, items: Entry<Item>[], key: string): ReactNode {
  const tag = list.tag ?? "ul";
  const inner = items.map(entry => {
    if (entry.before && entry.after) return serializeWithTone(entry.after.node, "unchanged");
    if (entry.before) return serializeWithTone(entry.before.node, "removed");
    return serializeWithTone(entry.after!.node, "added");
  }).join("");
  return (
    <div key={key} data-diff-line="list"
      className="[&_ul]:list-disc [&_ul]:ml-4 [&_ol]:list-decimal [&_ol]:ml-4"
      dangerouslySetInnerHTML={{ __html: `<${tag}${list.attrs ?? ""}>${inner}</${tag}>` }} />
  );
}

/**
 * Render a single unified, line-level diff for a field. Returns `null` when the
 * structure is unsupported (tables / ambiguous nesting) so the caller can fall
 * back to the legacy two-block diff.
 */
export function renderInlineRichTextDiff(
  current: string,
  suggested: string,
  reviewFormatting = false,
): ReactNode | null {
  const before = extractUnits(current, reviewFormatting);
  const after = extractUnits(suggested, reviewFormatting);
  if (!before || !after) return null;

  const entries = align(before, after, unit => unit.kind === "list" ? unit.tag : undefined);
  return (
    <div className={RICH_TEXT_TYPOGRAPHY_CLASS}>
      {entries.map((entry, index) => {
        if (entry.before && entry.after) {
          if (entry.before.kind === "list" && entry.after.kind === "list") {
            return renderList(entry.after, align(entry.before.items ?? [], entry.after.items ?? []), `m-${index}`);
          }
          return renderUnit(entry.after, "unchanged", `m-${index}`);
        }
        if (entry.before) {
          if (entry.before.kind === "list") {
            return renderList(entry.before, (entry.before.items ?? []).map(item => ({ before: item })), `r-${index}`);
          }
          return renderUnit(entry.before, "removed", `r-${index}`);
        }
        const added = entry.after!;
        if (added.kind === "list") {
          return renderList(added, (added.items ?? []).map(item => ({ after: item })), `a-${index}`);
        }
        return renderUnit(added, "added", `a-${index}`);
      })}
    </div>
  );
}
