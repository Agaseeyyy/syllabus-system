import { parseFragment, serialize, type DefaultTreeAdapterMap } from "parse5";

export function hasMarkedSdgAnnotation(value: string): boolean {
  const visit = (node: DefaultTreeAdapterMap["node"]): boolean =>
    "attrs" in node && node.attrs.some(attribute => attribute.name === "data-sdg-focus") ||
    "childNodes" in node && node.childNodes.some(visit);
  return visit(parseFragment(value));
}

export function removeMarkedSdgAnnotation(value: string): string {
  if (!hasMarkedSdgAnnotation(value)) return value;
  const root = parseFragment(value);
  function visit(node: DefaultTreeAdapterMap["parentNode"]) {
    node.childNodes = node.childNodes.filter(child =>
      !("attrs" in child && child.attrs.some(attribute => attribute.name === "data-sdg-focus")));
    for (const child of node.childNodes) if ("childNodes" in child) visit(child);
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
