import { parseFragment, serialize, type DefaultTreeAdapterMap } from "parse5";

// Two presentational wrappers reach topic text: the SDG focus marker and the
// manual annotation span. Neither may change the citation contract, so both are
// neutralised by the same normalizer every snapshot, hash and comparison uses.
const MARKER_ATTRIBUTES = ["data-sdg-focus", "data-annotation"];

function hasAttribute(node: DefaultTreeAdapterMap["node"], names: string[]): boolean {
  return "attrs" in node && node.attrs.some(attribute => names.includes(attribute.name));
}

export function hasMarkedSdgAnnotation(value: string): boolean {
  const visit = (node: DefaultTreeAdapterMap["node"]): boolean =>
    hasAttribute(node, MARKER_ATTRIBUTES) || ("childNodes" in node && node.childNodes.some(visit));
  return visit(parseFragment(value));
}

function isSdgAnnotationSpan(node: DefaultTreeAdapterMap["node"]): boolean {
  if (!("attrs" in node)) return false;
  const value = node.attrs.find(attribute => attribute.name === "data-annotation")?.value;
  return value !== undefined && value.trim().toLowerCase() === "sdg";
}

function hasSdgMarker(value: string): boolean {
  const visit = (node: DefaultTreeAdapterMap["node"]): boolean =>
    hasAttribute(node, ["data-sdg-focus"]) || isSdgAnnotationSpan(node) ||
    ("childNodes" in node && node.childNodes.some(visit));
  return visit(parseFragment(value));
}

export function removeMarkedSdgAnnotation(value: string): string {
  if (!hasMarkedSdgAnnotation(value)) return value;
  const root = parseFragment(value);
  function visit(node: DefaultTreeAdapterMap["parentNode"]) {
    const next: DefaultTreeAdapterMap["parentNode"]["childNodes"] = [];
    for (const child of node.childNodes) {
      // A focus marker is an empty placeholder: drop it.
      if (hasAttribute(child, ["data-sdg-focus"])) continue;
      if ("childNodes" in child) visit(child);
      // An annotation span is a wrapper around real words: unwrap it. This is
      // the comparison normalizer (snapshots, hashes, citation guard), so it
      // neutralises EVERY dimension's wrapper identically on both sides.
      if (hasAttribute(child, ["data-annotation"]) && "childNodes" in child) {
        next.push(...(child.childNodes as DefaultTreeAdapterMap["parentNode"]["childNodes"]));
        continue;
      }
      next.push(child);
    }
    node.childNodes = next;
  }
  visit(root);
  return serialize(root);
}

/**
 * Narrow sibling for REBUILDING a topic's SDG footer: drop the focus marker
 * and unwrap only data-annotation="sdg" spans. GAD/AI (and any other
 * dimension) highlights belong to the cell and must survive an SDG re-map;
 * comparison callers use removeMarkedSdgAnnotation above instead.
 */
export function removeSdgMarkers(value: string): string {
  if (!hasSdgMarker(value)) return value;
  const root = parseFragment(value);
  function visit(node: DefaultTreeAdapterMap["parentNode"]) {
    const next: DefaultTreeAdapterMap["parentNode"]["childNodes"] = [];
    for (const child of node.childNodes) {
      // A focus marker is an empty placeholder: drop it.
      if (hasAttribute(child, ["data-sdg-focus"])) continue;
      if ("childNodes" in child) visit(child);
      if (isSdgAnnotationSpan(child) && "childNodes" in child) {
        next.push(...(child.childNodes as DefaultTreeAdapterMap["parentNode"]["childNodes"]));
        continue;
      }
      next.push(child);
    }
    node.childNodes = next;
  }
  visit(root);
  return serialize(root);
}

/**
 * Unwrap the manual annotation spans, keeping the words they highlight and every
 * other node as it is. A stored mapping is a snapshot of text, never a second
 * copy of the markup: the SDG focus block stays, highlight wrappers go.
 */
export function stripAnnotationMarkup(value: string): string {
  if (!/data-annotation/i.test(value)) return value;
  const root = parseFragment(value);
  function visit(node: DefaultTreeAdapterMap["parentNode"]) {
    const next: DefaultTreeAdapterMap["parentNode"]["childNodes"] = [];
    for (const child of node.childNodes) {
      if ("childNodes" in child) visit(child as DefaultTreeAdapterMap["parentNode"]);
      if (hasAttribute(child, ["data-annotation"]) && "childNodes" in child) {
        next.push(...(child.childNodes as DefaultTreeAdapterMap["parentNode"]["childNodes"]));
        continue;
      }
      next.push(child);
    }
    node.childNodes = next;
  }
  visit(root);
  return serialize(root);
}

/**
 * A stored mapping stays current while it describes the same text. Annotation
 * wrappers are presentation: they must never make a mapping look stale and send
 * it back through interpretation.
 */
export function sameSdgMappingContent(saved: string, value: string): boolean {
  return saved === value || stripAnnotationMarkup(saved) === stripAnnotationMarkup(value);
}

export function readSdgMapping(value: unknown): { content: string; ids: string[]; status: "mapped" | "none" | "review"; reason?: string } | null {
  try {
    const record = typeof value === "string" ? JSON.parse(value) : value;
    return record?.version === 1 && typeof record.content === "string" &&
      ["mapped", "none", "review"].includes(record.status) && Array.isArray(record.ids) &&
      record.ids.every((id: unknown) => typeof id === "string") ? record : null;
  } catch { return null; }
}
