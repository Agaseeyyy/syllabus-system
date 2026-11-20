import { parseFragment, serialize, type DefaultTreeAdapterMap } from "parse5";
import type { AiUpdateProposal } from "@/modules/syllabus/types/ai";
import type { SyllabusContents } from "@/modules/syllabus/types/syllabus";

type Node = DefaultTreeAdapterMap["node"];

type OpsValue = {
  operationId?: string;
  /** Some producers address the target directly instead of via metadata.operations. */
  path?: number[];
  value?: unknown;
};

type OpsLocation = { before?: { path?: number[] } | null; after?: { path?: number[] } | null };
type OpsMeta = { location?: OpsLocation };

/**
 * Single review adapter for AI proposals (handoff §64).
 *
 * The document-operations path stores `group.changes = { values: [{ operationId,
 * value }] }` (one value per cell edit, or a whole-cell `{ text }`). The review
 * UI only understands the standard field-key preview: a section string or a
 * loop-row array. This module converts the stored operations shape into that
 * canonical preview WITHOUT touching the stored proposal — apply keeps reading
 * the DB row by proposalId/groupIds, so the adapter is presentation-only.
 *
 * Conversion is lossless: for cell edits, each `value` is written back at the
 * DOM path recorded in `metadata.operations[].location`, reproducing the whole
 * suggested section HTML. For whole-cell values (`{ text }`) the text is used
 * verbatim. Everything else passes through byte-for-byte.
 */

function isOpsChanges(changes: unknown): changes is { values: OpsValue[] } {
  return Boolean(
    changes &&
      typeof changes === "object" &&
      !Array.isArray(changes) &&
      Array.isArray((changes as { values?: unknown }).values),
  );
}

function valueText(value: unknown): string | null {
  if (typeof value === "string") return value;
  if (value && typeof value === "object" && typeof (value as { text?: unknown }).text === "string") {
    return (value as { text: string }).text;
  }
  return null;
}

function nodeAtPath(root: Node, path: number[]): Node | null {
  let node: Node | undefined = root;
  for (const index of path) {
    node = (node as DefaultTreeAdapterMap["element"])?.childNodes?.[index] as Node | undefined;
    if (!node) return null;
  }
  return node ?? null;
}

/** Replace the text of a text node or of an element's existing text children. */
function replaceNodeText(node: Node, text: string): void {
  if (node.nodeName === "#text") {
    (node as DefaultTreeAdapterMap["textNode"]).value = text;
    return;
  }
  const children = (node as DefaultTreeAdapterMap["element"]).childNodes;
  if (!children) return;
  const textChildren = children.filter(child => child.nodeName === "#text");
  if (textChildren.length > 0) {
    (textChildren[0] as DefaultTreeAdapterMap["textNode"]).value = text;
    for (const extra of textChildren.slice(1)) {
      children.splice(children.indexOf(extra), 1);
    }
    return;
  }
  children.unshift({ nodeName: "#text", value: text, parentNode: node } as DefaultTreeAdapterMap["textNode"]);
}

/** Apply one group's operations values to the current section HTML. */
export function applyOpsToSectionHtml(
  currentHtml: string,
  values: OpsValue[],
  operations: unknown[],
): string {
  const byId = new Map<string, OpsMeta>();
  for (const operation of operations) {
    const id = (operation as { id?: unknown } | null)?.id;
    if (typeof id === "string") byId.set(id, operation as OpsMeta);
  }

  let wholeCell: string | null = null;
  const root = parseFragment(currentHtml);
  for (const item of values) {
    const text = valueText(item.value);
    if (text === null) continue;
    // Canonical whole-cell value: the text is the finished cell, not a fragment.
    if (item.value && typeof item.value === "object" && typeof (item.value as { text?: unknown }).text === "string") {
      wholeCell = text;
      continue;
    }
    const op = item.operationId ? byId.get(item.operationId) : undefined;
    const path = item.path ?? op?.location?.before?.path ?? op?.location?.after?.path;
    if (!Array.isArray(path)) continue;
    const node = nodeAtPath(root, path);
    if (node) replaceNodeText(node, text);
  }
  return wholeCell ?? serialize(root);
}

/**
 * Convert a proposal into the canonical field-key review preview.
 * Ops-shaped groups become a section string; all standard shapes are copied
 * exactly as the legacy `deriveSuggestionPreviewFromProposal` did.
 */
export function toReviewChanges(
  proposal: AiUpdateProposal | null | undefined,
  currentContents?: Partial<SyllabusContents> | null,
): Partial<SyllabusContents> {
  const preview: Partial<SyllabusContents> = {};
  if (!proposal || !Array.isArray(proposal.groups)) return preview;

  // Several ops groups can address the same section (merged proposals). Apply
  // all of their values to ONE parse of the current HTML, in group order, so a
  // later group cannot silently replace an earlier group's edits.
  const opsBySection = new Map<string, { values: OpsValue[]; operations: unknown[] }>();

  for (const group of proposal.groups) {
    const section = group.targetSection;
    if (!section || group.changes === undefined) continue;
    const changes = group.changes as unknown;

    if (isOpsChanges(changes)) {
      const accumulated = opsBySection.get(section) ?? { values: [], operations: [] };
      accumulated.values.push(...changes.values);
      const operations = (group.metadata as { operations?: unknown } | undefined)?.operations;
      if (Array.isArray(operations)) accumulated.operations.push(...operations);
      opsBySection.set(section, accumulated);
      preview[section] = ""; // placeholder; filled after all groups are collected
      continue;
    }

    // Standard/legacy shapes — byte-identical pass-through.
    if (group.operation === "APPEND" &&
      changes && typeof changes === "object" && !Array.isArray(changes) &&
      "newRows" in (changes as Record<string, unknown>) &&
      Array.isArray((changes as { newRows: unknown }).newRows)) {
      preview[section] = (changes as { newRows: SyllabusContents[string] }).newRows;
    } else if (typeof changes === "string" || Array.isArray(changes) || (changes && typeof changes === "object")) {
      preview[section] = changes as SyllabusContents[string];
    }
  }

  for (const [section, { values, operations }] of opsBySection) {
    const current = typeof currentContents?.[section] === "string" ? currentContents[section] : "";
    preview[section] = applyOpsToSectionHtml(current as string, values, operations) as SyllabusContents[string];
  }
  return preview;
}
