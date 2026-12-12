"use strict";

const parse5 = require("parse5");

// Addresses belong to the saved proposal baseline, not to template wording.
// No IDs or other markup are inserted into the user's document.
function richtextNodes(html, { plainText = false } = {}) {
  if (plainText) return [{ id: "text_0", text: html, location: { startOffset: 0, endOffset: html.length } }];
  const root = parse5.parseFragment(html, { sourceCodeLocationInfo: true });
  const nodes = [];
  let tableIndex = 0;
  let listIndex = 0;
  function visit(node, address = {}) {
    let context = address;
    if (node.nodeName === "table") context = { table: tableIndex++, row: null, cell: null };
    if (["ul", "ol"].includes(node.nodeName)) context = { ...context, list: listIndex++ };
    if (node.nodeName === "tr") {
      const rows = node.parentNode.childNodes.filter(child => child.nodeName === "tr");
      context = { ...context, row: rows.indexOf(node) };
    }
    if (node.nodeName === "td" || node.nodeName === "th") {
      const cells = node.parentNode.childNodes.filter(child => child.nodeName === "td" || child.nodeName === "th");
      context = { ...context, cell: cells.indexOf(node) };
    }
    if (node.nodeName === "#text" && node.sourceCodeLocation && node.value.trim()) {
      nodes.push({ id: `text_${nodes.length}`, text: node.value, ...context, location: node.sourceCodeLocation });
    }
    for (const child of node.childNodes ?? []) visit(child, context);
  }
  visit(root);
  if (!nodes.length) {
    const elements = [];
    function leaves(node) {
      if (node.sourceCodeLocation?.endTag) elements.push(node);
      for (const child of node.childNodes ?? []) leaves(child);
    }
    leaves(root);
    const offset = elements.at(-1)?.sourceCodeLocation.endTag.startOffset ?? 0;
    nodes.push({ id: "text_0", text: "", location: { startOffset: offset, endOffset: offset } });
  }
  return nodes;
}

function escapeText(text) {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

// A raw-offset splice can replace the whole text of an annotation span and
// leave its tags behind with nothing inside. Drop only spans that are
// provably empty (whitespace-only inner content, no nested markup); repeat
// so nested empties collapse in the same pass.
const EMPTY_ANNOTATION_SPAN = /<span\b[^>]*\bdata-annotation\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)[^>]*>\s*<\/span\s*>/gi;
function pruneEmptyAnnotationSpans(html) {
  let result = String(html ?? "");
  let previous;
  do {
    previous = result;
    result = result.replace(EMPTY_ANNOTATION_SPAN, "");
  } while (result !== previous);
  return result;
}

// Translate decoded text positions to original HTML positions. Entity spelling
// outside the edited range stays unchanged, including numeric entities.
function rawTextOffset(raw, decodedOffset) {
  let decoded = 0;
  for (let rawIndex = 0; rawIndex < raw.length;) {
    if (decoded === decodedOffset) return rawIndex;
    const entity = raw[rawIndex] === "&" ? /^&(?:#[xX][0-9a-fA-F]+|#\d+|[a-zA-Z][a-zA-Z0-9]+);/.exec(raw.slice(rawIndex))?.[0] : null;
    const token = entity ?? (raw[rawIndex] === "\r" && raw[rawIndex + 1] === "\n" ? "\r\n" : raw[rawIndex]);
    const value = entity ? parse5.parseFragment(token).childNodes[0]?.value ?? token : token[0] === "\r" ? "\n" : token;
    decoded += value.length;
    rawIndex += token.length;
    if (decoded > decodedOffset) throw new Error("The requested range splits an HTML entity.");
  }
  if (decoded === decodedOffset) return raw.length;
  throw new Error("The requested text range has no original HTML position.");
}

function resolveRanges(html, ranges, plainText = false) {
  const nodes = new Map(richtextNodes(html, { plainText }).map(node => [node.id, node]));
  const resolved = ranges.map(range => {
    const node = nodes.get(range.nodeId);
    if (!node || typeof range.findText !== "string" || (!range.findText && node.text)) throw new Error("The requested rich-text target does not exist in the saved section.");
    const index = node.text.indexOf(range.findText);
    if (index < 0 || (range.findText && node.text.indexOf(range.findText, index + 1) !== -1)) {
      throw new Error(`Target text in ${range.nodeId} must match exactly once. Select a longer range in that node.`);
    }
    const raw = html.slice(node.location.startOffset, node.location.endOffset);
    const start = node.location.startOffset + (plainText ? index : rawTextOffset(raw, index));
    const end = node.location.startOffset + (plainText ? index + range.findText.length : rawTextOffset(raw, index + range.findText.length));
    if (!plainText && parse5.parseFragment(html.slice(start, end)).childNodes.map(child => child.value ?? "").join("") !== range.findText) throw new Error("The requested range does not match the original HTML text.");
    return {
      ...range,
      start, end,
    };
  }).sort((a, b) => a.start - b.start);
  for (let index = 1; index < resolved.length; index++) {
    if (resolved[index].start < resolved[index - 1].end) throw new Error("Requested rich-text ranges overlap.");
  }
  return resolved;
}

function applyRichtextEdits(html, authorization, changes) {
  if (!Array.isArray(changes?.edits) || changes.edits.length !== authorization.ranges.length) {
    throw new Error("Return exactly the authorized rich-text edits.");
  }
  const ranges = authorization.ranges.map((range, index) => {
    const edit = changes.edits[index];
    if (edit.nodeId !== range.nodeId || edit.findText !== range.findText || typeof edit.replaceText !== "string") {
      throw new Error("A rich-text edit moved outside its authorized range.");
    }
    return { ...range, replaceText: edit.replaceText };
  });
  let result = html;
  for (const range of resolveRanges(html, ranges, authorization.plainText).reverse()) {
    result = result.slice(0, range.start) + (authorization.plainText ? range.replaceText : escapeText(range.replaceText)) + result.slice(range.end);
  }
  return pruneEmptyAnnotationSpans(result);
}

function appendListItemsAtNode(html, textNodeId, items) {
  const target = richtextNodes(html).find(node => node.id === textNodeId);
  if (!target) throw new Error("The selected insertion anchor does not exist.");
  const root = parse5.parseFragment(html, { sourceCodeLocationInfo: true });
  let anchor;
  function visit(node) {
    if (node.nodeName === "#text" && node.sourceCodeLocation?.startOffset === target.location.startOffset) anchor = node;
    for (const child of node.childNodes ?? []) visit(child);
  }
  visit(root);
  let list = anchor?.parentNode;
  while (list && !["ul", "ol"].includes(list.nodeName)) list = list.parentNode;
  const offset = list?.sourceCodeLocation?.endTag?.startOffset;
  if (offset === undefined) throw new Error("Select an insertion anchor inside the intended list.");
  const inserted = items.map(item => `<li>${escapeText(String(item))}</li>`).join("");
  return html.slice(0, offset) + inserted + html.slice(offset);
}

module.exports = { richtextNodes, applyRichtextEdits, appendListItemsAtNode, rawTextOffset, pruneEmptyAnnotationSpans };
