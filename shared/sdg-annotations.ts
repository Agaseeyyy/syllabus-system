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

export function removeMarkedSdgAnnotation(value: string): string {
  if (!hasMarkedSdgAnnotation(value)) return value;
  const root = parseFragment(value);
  function visit(node: DefaultTreeAdapterMap["parentNode"]) {
    const next: DefaultTreeAdapterMap["parentNode"]["childNodes"] = [];
    for (const child of node.childNodes) {
      // A focus marker is an empty placeholder: drop it.
      if (hasAttribute(child, ["data-sdg-focus"])) continue;
      if ("childNodes" in child) visit(child);
      // An annotation span is a wrapper around real words: unwrap it.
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

export function readSdgMapping(value: unknown): { content: string; ids: string[]; status: "mapped" | "none" | "review"; reason?: string } | null {
  try {
    const record = typeof value === "string" ? JSON.parse(value) : value;
    return record?.version === 1 && typeof record.content === "string" &&
      ["mapped", "none", "review"].includes(record.status) && Array.isArray(record.ids) &&
      record.ids.every((id: unknown) => typeof id === "string") ? record : null;
  } catch { return null; }
}
