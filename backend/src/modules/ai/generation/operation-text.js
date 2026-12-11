"use strict";

const { parse, render, textOf, descendants, escape } = require("./operation-document");
const { rawTextOffset } = require("./richtext-edit");
const { isFormattedReferencesCell, appendBooksToReferences, appendReferenceGroups } = require("../references/reference-html");
const { z } = require("zod");

const TextMarksSchema = z.array(z.object({
  findText: z.string().min(1),
  mark: z.enum(["bold", "italic", "underline", "strike"]),
}).strict()).max(100);

const ReferenceGroupSchema = z.object({
  label: z.string().min(1),
  entries: z.array(z.string().min(1)).min(1).max(10),
}).strict();

const ReferenceGroupsSchema = z.array(ReferenceGroupSchema).min(1).max(10);

const ReplacementTextSchema = z.union([z.string(), z.object({
  text: z.string(),
  marks: TextMarksSchema.optional().default([]),
  // Structured payload for learning-content cells: the executor writes these
  // IDs to the row's private _sdgIds metadata; the topic text stays unchanged
  // and the server renders the SDG footer. Plain strings remain fully valid.
  sdgIds: z.array(z.string().min(1)).max(17).optional(),
}).strict(), z.object({
  groups: ReferenceGroupsSchema,
  marks: TextMarksSchema.optional().default([]),
}).strict()]);

function setChildren(node, html) {
  node.childNodes = parse(html).childNodes;
  for (const child of node.childNodes) child.parentNode = node;
  delete node._replacement;
  delete node._innerHtml;
}

// Visible text with block boundaries as spaces — the same reading a reviewer
// gives the cell. Used to detect cosmetic whole-cell re-emissions (SDG-only
// edits) before any markup is touched.
function visibleText(value) {
  return String(value ?? "")
    .replace(/<\/(?:p|div|li|ul|ol|h[1-6]|tr|td|th)\b[^>]*>/gi, " ")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// Whitespace-insensitive view of visible text: drops every whitespace run so a
// missing/extra space at an HTML block boundary is seen as the same text. Only
// whitespace is ignored — a genuine reword, insertion or deletion changes a
// non-whitespace character and still compares unequal. Used as a fallback to
// the verbatim equivalence check so a value model that echoes the topic but
// drops a `</p>` boundary space is treated as "unchanged" and never triggers a
// whole-cell rewrite (SDG-only edits).
function normalizedVisibleText(value) {
  return visibleText(value).replace(/\s+/g, "");
}

// Swap the cell's text while keeping every wrapper (p style, span style,
// strong/em, ...) in place. The first text run absorbs the replacement; the
// others are emptied. render() reads _replacement for text nodes, while value
// keeps textOf() consistent for later operations on the same owner.
function setTextKeepingWrappers(node, text) {
  const leaves = descendants(node, "#text");
  if (!leaves.length) {
    setChildren(node, escape(text).replaceAll("\n", "<br>"));
    return;
  }
  leaves[0].value = text;
  leaves[0]._replacement = escape(text).replaceAll("\n", "<br>");
  for (const leaf of leaves.slice(1)) {
    leaf.value = "";
    leaf._replacement = "";
  }
}

function applyTextOperation(target, operation, value, selected = [], { preserveFormatting = false, hasMarks = false, isReferenceTarget = false } = {}) {
  const node = target.node ?? target.root;
  if (!node) throw new Error("The selected text target is unavailable.");
  if (node._operationTextChanged) setChildren(node, (node.childNodes ?? []).map(render).join(""));
  node._operationTextChanged = true;
  const tags = { bold: "strong", italic: "em", underline: "u", strike: "s" };
  if (operation.kind === "set_list") {
    if (selected.length) {
      const blocks = selected.map(target => target.node);
      const parent = blocks[0]?.parentNode;
      if (!parent || blocks.some(block => !block || block.parentNode !== parent || !parent.childNodes.includes(block) || !["p", "div", "h1", "h2", "h3", "h4", "h5", "h6", "ul", "ol"].includes(block.nodeName) || descendants(block, "table").length)) throw new Error("Select sibling text blocks to convert to a list.");
      blocks.sort((a, b) => parent.childNodes.indexOf(a) - parent.childNodes.indexOf(b));
      const between = parent.childNodes.slice(parent.childNodes.indexOf(blocks[0]), parent.childNodes.indexOf(blocks.at(-1)) + 1);
      if (between.some(block => !blocks.includes(block) && (block.nodeName !== "#text" || block.value.trim()))) throw new Error("Select consecutive blocks for a single list.");
      const html = blocks.map(block => ["ul", "ol"].includes(block.nodeName)
        ? block.childNodes.filter(child => child.nodeName === "li").map(render).join("")
        : `<li>${block.childNodes.map(render).join("")}</li>`).join("");
      blocks[0]._tagNameOverride = operation.listType === "ordered" ? "ol" : "ul";
      setChildren(blocks[0], html);
      for (const block of blocks.slice(1)) parent.childNodes.splice(parent.childNodes.indexOf(block), 1);
      return;
    }
    if (descendants(node, "table").length) throw new Error("Select the text block or cell to convert to a list; tables must retain their structure.");
    const tag = operation.listType === "ordered" ? "ol" : "ul";
    const isList = ["ul", "ol"].includes(node.nodeName);
    const lists = isList ? [node] : (node.childNodes ?? []).filter(child => ["ul", "ol"].includes(child.nodeName));
    let items;
    if (isList || lists.length === 1 && node.childNodes.every(child => child === lists[0] || child.nodeName === "#text" && !child.value.trim())) {
      items = lists[0].childNodes.filter(child => child.nodeName === "li").map(child => (child.childNodes ?? []).map(render).join(""));
    } else {
      const blocks = node.childNodes?.filter(child => child.nodeName !== "#text" || child.value.trim()) ?? [];
      items = blocks.length && blocks.every(child => child.nodeName === "p")
        ? blocks.map(child => (child.childNodes ?? []).map(render).join(""))
        : textOf(node).split("\n").filter(line => line.trim()).map(line => escape(line.replace(/^\s*\d+[.)]\s+/u, "")));
    }
    if (!items.length) throw new Error("The selected content has no list items.");
    const html = items.map(item => `<li>${item}</li>`).join("");
    if (isList || node.nodeName === "p") {
      node._tagNameOverride = tag;
      setChildren(node, html);
    } else setChildren(node, `<${tag}>${html}</${tag}>`);
    return;
  }
  if (operation.kind === "delete_text" && operation.findText === null && ["block", "list_item"].includes(target.kind)) {
    const parent = node.parentNode;
    parent.childNodes.splice(parent.childNodes.indexOf(node), 1);
    return;
  }
  const currentText = textOf(node);
  const find = operation.findText ?? (operation.kind === "insert_text" ? "" : currentText);
  if (find && (currentText.indexOf(find) < 0 || currentText.indexOf(find) !== currentText.lastIndexOf(find))) throw new Error("The selected text range is missing or repeated within its target. Select a smaller unique target.");
  if (operation.kind === "insert_text" && !find) {
    const owner = target.owner ?? target;
    const ownerKey = String(owner.key ?? target.key ?? "");
    const ownerField = String(owner.field ?? target.field ?? "");
    const ownerRoot = owner.root ?? node;
    if (value && typeof value === "object" && Array.isArray(value.groups)) {
      if (!isReferenceTarget && !/reference/i.test(ownerKey) && !/reference/i.test(ownerField)) {
        throw new Error("Structured reference groups can only be inserted into a references or bibliography field.");
      }
      const ownerHtml = render(ownerRoot);
      setChildren(ownerRoot, appendReferenceGroups(ownerHtml, value.groups));
      const addedEntries = value.groups.flatMap(group => group.entries ?? []);
      const addedItem = descendants(ownerRoot, "li").filter(item => addedEntries.some(entry => textOf(item).includes(entry))).at(-1);
      return addedItem ?? ownerRoot;
    }
    if (typeof value !== "string" || !value.trim()) throw new Error("Inserted text must not be empty.");
    // §60: the bounded path now stores a WHOLE canonical reference cell in the
    // payload (existing content + additions merged by the shared normalizer).
    // Write it verbatim as the field cell — never escape/append it as plain
    // text, which produced the mixed cell behind the apply-time 409. Plain
    // legacy payloads (no canonical envelope) keep the behavior below, so
    // pre-§58 stored proposals still apply unchanged.
    if (/reference/i.test(ownerKey) && typeof value === "string" && isFormattedReferencesCell(value)) {
      setChildren(ownerRoot, value);
      return descendants(ownerRoot, "li").at(-1) ?? ownerRoot;
    }
    // FIX A (F3/RC2): a plain citation inserted into an already-formatted
    // references cell is SERVER-RENDERED, never handed to the model's markup
    // path. appendBooksToReferences splices canonical <li><p><span> bytes into
    // the Books list and leaves every other byte (including category groups)
    // untouched. Other fields keep the generic insertion behavior below.
    if (/reference/i.test(ownerKey) && typeof value === "string" && !/<[a-z]/i.test(value)) {
      const ownerHtml = render(ownerRoot);
      if (isFormattedReferencesCell(ownerHtml)) {
        const citations = value.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
        if (citations.length) {
          setChildren(ownerRoot, appendBooksToReferences(ownerHtml, citations));
          const addedItem = descendants(ownerRoot, "li").filter(item => citations.some(citation => textOf(item).includes(citation))).at(-1);
          return addedItem ?? ownerRoot;
        }
      }
    }

    const paragraphs = value.split(/\n\s*\n/u).map(paragraph => `<p>${escape(paragraph).replaceAll("\n", "<br>")}</p>`).join("");
    if (target.kind === "block" || target.kind === "list_item") {
      const parent = node.parentNode;
      const added = parse(target.kind === "list_item" ? value.split(/\n\s*\n/u).map(item => `<li>${escape(item).replaceAll("\n", "<br>")}</li>`).join("") : paragraphs).childNodes;
      for (const child of added) child.parentNode = parent;
      parent.childNodes.splice(parent.childNodes.indexOf(node) + (operation.position === "before" ? 0 : 1), 0, ...added);
      return added[0];
    }
    const isRich = (node.childNodes ?? []).some(child => child.tagName);
    const added = isRich ? paragraphs : escape(value);
    const old = (node.childNodes ?? []).map(render).join("");
    const separator = old && !isRich ? "\n\n" : "";
    setChildren(node, operation.position === "before" ? added + separator + old : old + separator + added);
    return;
  }
  let start = find ? currentText.indexOf(find) : 0;
  let end = start + find.length;
  if (operation.kind === "insert_text") start = end = operation.position === "before" ? start : end;
  let replacement = operation.kind === "delete_text" ? "" : value;
  if (operation.kind !== "format_text" && typeof replacement !== "string") throw new Error("Return plain replacement text for the selected operation.");
  // §60 canonical whole-cell references blobs are server-rendered HTML the
  // executor writes verbatim — for whole-cell replace as for insert (§60's
  // normalization rewrites bounded references payloads into this blob before
  // validation, whatever the operation kind).
  if (operation.kind === "replace_text" && operation.findText === null && isReferenceTarget
    && typeof replacement === "string" && isFormattedReferencesCell(replacement)) {
    const owner = target.owner ?? target;
    const ownerRoot = owner.root ?? node;
    setChildren(ownerRoot, replacement);
    return descendants(ownerRoot, "li").at(-1) ?? ownerRoot;
  }
  if (operation.kind !== "format_text" && parse(String(replacement)).childNodes.some(child => child.tagName)) throw new Error("Text operations cannot introduce markup. Use a formatting or list operation.");
  // A complete block replacement starts from unformatted text; requested marks
  // are applied afterward. Embedded cells and list items retain their inline
  // styling because their surrounding cell/list semantics own that formatting.
  const preserveInlineFormatting = ["embedded_cell", "list_item"].includes(target.kind);
  if (operation.kind === "replace_text" && operation.findText === null
    && (!preserveInlineFormatting || ["ul", "ol"].includes(node.nodeName))) {
    // A re-emitted cell with the same visible text is not an edit. Skipping it
    // avoids flattening DOCX inline markup into a cosmetic "topic changed" diff.
    // Verbatim fast path first; the normalized fallback only treats a
    // whitespace-only echo (e.g. a dropped `</p>` boundary space) as equivalent,
    // and is gated off when marks must be anchored to the exact replacement text.
    if (preserveFormatting) {
      const currentVisible = visibleText(render(node));
      const proposedVisible = visibleText(replacement);
      if (currentVisible === proposedVisible) return;
      if (!hasMarks && normalizedVisibleText(currentVisible) === normalizedVisibleText(proposedVisible)) return;
    }
    const hasBlocks = node.childNodes?.some(child => ["p", "div", "ul", "ol", "table"].includes(child.nodeName));
    const paragraphs = replacement.split(/\n\s*\n/u);
    if (["ul", "ol"].includes(node.nodeName)) {
      const items = node.childNodes.filter(child => child.nodeName === "li");
      if (items.length !== paragraphs.length || items.some(item => item.childNodes.some(child => ["ul", "ol", "table"].includes(child.nodeName)))) throw new Error("Whole-list text replacement must preserve its item count and nested structure. Edit individual list items instead.");
      items.forEach((item, index) => setChildren(item, escape(paragraphs[index]).replaceAll("\n", "<br>")));
      return;
    }
    // A genuine reword keeps the cell's own markup where it can be mapped:
    // one replacement line per existing block keeps each block's style and
    // inline runs; otherwise the whole cell's wrappers are retained.
    if (preserveFormatting && !hasMarks) {
      const blockNames = ["p", "div", "h1", "h2", "h3", "h4", "h5", "h6"];
      const childBlocks = (node.childNodes ?? []).filter(child => blockNames.includes(child.nodeName));
      const lines = replacement.split(/\n/);
      if (childBlocks.length && childBlocks.length === lines.length) {
        childBlocks.forEach((block, index) => setTextKeepingWrappers(block, lines[index]));
        return;
      }
      if (!descendants(node, "ul").length && !descendants(node, "ol").length && !descendants(node, "table").length) {
        setTextKeepingWrappers(node, replacement);
        return;
      }
    }
    setChildren(node, (hasBlocks || paragraphs.length > 1) && !["p", "h1", "h2", "h3", "h4", "h5", "h6"].includes(node.nodeName)
      ? paragraphs.map(paragraph => `<p>${escape(paragraph).replaceAll("\n", "<br>")}</p>`).join("")
      : escape(replacement).replaceAll("\n", "<br>"));
    return;
  }
  if (operation.kind === "replace_text" && operation.findText !== null) {
    // Keep unchanged inline runs in place instead of deleting their text and
    // recreating it inside a different run (which leaves empty mark wrappers).
    let prefix = 0;
    while (prefix < find.length && prefix < replacement.length && find[prefix] === replacement[prefix]) prefix++;
    let suffix = 0;
    while (suffix < find.length - prefix && suffix < replacement.length - prefix && find[find.length - suffix - 1] === replacement[replacement.length - suffix - 1]) suffix++;
    start += prefix;
    end -= suffix;
    replacement = replacement.slice(prefix, replacement.length - suffix);
    if (start === end && !replacement) return;
  }
  const leaves = descendants(node, "#text");
  let offset = 0;
  let inserted = false;
  for (const leaf of leaves) {
    const original = textOf(leaf);
    const leafStart = offset;
    const leafEnd = offset + original.length;
    offset = leafEnd;
    if (end < leafStart || start > leafEnd || start !== end && (end === leafStart || start === leafEnd)) continue;
    const from = Math.max(0, start - leafStart);
    const to = Math.min(original.length, end - leafStart);
    if (operation.kind === "format_text") {
      const tag = tags[operation.mark];
      if (!tag) throw new Error("Select a supported text mark.");
      const equivalentTags = { bold: ["strong", "b"], italic: ["em", "i"], underline: ["u"], strike: ["s", "strike", "del"] };
      let alreadyMarked = false;
      for (let ancestor = leaf.parentNode; ancestor; ancestor = ancestor.parentNode) {
        if (equivalentTags[operation.mark].includes(ancestor.nodeName)) { alreadyMarked = true; break; }
      }
      if (alreadyMarked) { inserted = true; continue; }
      const raw = render(leaf);
      const rawStart = rawTextOffset(raw, from);
      const rawEnd = rawTextOffset(raw, to);
      leaf._replacement = raw.slice(0, rawStart) + `<${tag}>${raw.slice(rawStart, rawEnd)}</${tag}>` + raw.slice(rawEnd);
    } else {
      const raw = render(leaf);
      leaf._replacement = raw.slice(0, rawTextOffset(raw, from)) + (inserted ? "" : escape(replacement)) + raw.slice(rawTextOffset(raw, to));
      // Keep the logical text current for a subsequent operation on this owner.
      leaf.value = original.slice(0, from) + (inserted ? "" : replacement) + original.slice(to);
    }
    inserted = true;
    if (start === end) break;
  }
  if (!inserted) {
    if (operation.kind === "format_text") throw new Error("The selected text range is empty.");
    setChildren(node, escape(replacement));
  }
}

module.exports = {
  applyTextOperation,
  setChildren,
  visibleText,
  normalizedVisibleText,
  ReplacementTextSchema,
  ReferenceGroupSchema,
  ReferenceGroupsSchema,
  TextMarksSchema,
};
