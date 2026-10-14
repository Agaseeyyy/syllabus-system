"use strict";

const { parse, render, textOf, descendants, escape } = require("./operation-document");
const { rawTextOffset } = require("./richtext-edit");

function setChildren(node, html) {
  node.childNodes = parse(html).childNodes;
  for (const child of node.childNodes) child.parentNode = node;
  delete node._replacement;
  delete node._innerHtml;
}

function applyTextOperation(target, operation, value) {
  const node = target.node ?? target.root;
  if (!node) throw new Error("The selected text target is unavailable.");
  if (node._operationTextChanged) setChildren(node, (node.childNodes ?? []).map(render).join(""));
  node._operationTextChanged = true;
  const tags = { bold: "strong", italic: "em", underline: "u", strike: "s" };
  if (operation.kind === "set_list") {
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
  if (operation.kind === "delete_text" && operation.findText === null && target.kind === "block") {
    const parent = node.parentNode;
    parent.childNodes.splice(parent.childNodes.indexOf(node), 1);
    return;
  }
  if (operation.kind === "format_text" && !(node.childNodes ?? []).some(child => child.tagName)) {
    setChildren(node, `<p>${escape(textOf(node)).replaceAll("\n", "<br>")}</p>`);
  }
  const currentText = textOf(node);
  const find = operation.findText ?? (operation.kind === "insert_text" ? "" : currentText);
  if (find && (currentText.indexOf(find) < 0 || currentText.indexOf(find) !== currentText.lastIndexOf(find))) throw new Error("The selected text range is missing or repeated within its target. Select a smaller unique target.");
  if (operation.kind === "insert_text" && !find) {
    if (typeof value !== "string" || !value.trim()) throw new Error("Inserted text must not be empty.");
    const isRich = (node.childNodes ?? []).some(child => child.tagName);
    const added = isRich ? `<p>${escape(value).replaceAll("\n", "<br>")}</p>` : escape(value);
    const old = (node.childNodes ?? []).map(render).join("");
    const separator = old && !isRich ? "\n" : "";
    setChildren(node, operation.position === "before" ? added + separator + old : old + separator + added);
    return;
  }
  let start = find ? currentText.indexOf(find) : 0;
  let end = start + find.length;
  if (operation.kind === "insert_text") start = end = operation.position === "before" ? start : end;
  const replacement = operation.kind === "delete_text" ? "" : value;
  if (operation.kind !== "format_text" && typeof replacement !== "string") throw new Error("Return plain replacement text for the selected operation.");
  if (operation.kind !== "format_text" && parse(String(replacement)).childNodes.some(child => child.tagName)) throw new Error("Text operations cannot introduce markup. Use a formatting or list operation.");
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

module.exports = { applyTextOperation, setChildren };
