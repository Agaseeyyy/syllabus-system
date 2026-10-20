"use strict";

const parse5 = require("parse5");

function textOf(node) {
  if (node.nodeName === "#text") return node.value;
  return (node.childNodes ?? []).map(textOf).join("");
}

function isBlankParagraph(node) {
  if (node.nodeName !== "p") return false;
  if (textOf(node).replace(/\u00a0/g, " ").trim()) return false;
  return !(node.childNodes ?? []).some(child =>
    child.nodeName !== "#text" && ["img", "table", "video", "audio"].includes(child.nodeName));
}

// Rich-text tables need one empty paragraph after them so a following heading,
// paragraph, or table does not sit flush against the table in DOCX exports.
function ensureTableSeparation(html) {
  const value = String(html ?? "");
  if (!/<\/table>/i.test(value)) return value;

  const fragment = parse5.parseFragment(value);
  const children = fragment.childNodes;
  let changed = false;

  for (let index = 0; index < children.length; index += 1) {
    if (children[index].nodeName !== "table") continue;

    let nextIndex = index + 1;
    while (nextIndex < children.length &&
      children[nextIndex].nodeName === "#text" &&
      !String(children[nextIndex].value ?? "").trim()) {
      nextIndex += 1;
    }
    if (children[nextIndex] && isBlankParagraph(children[nextIndex])) continue;

    const blank = parse5.parseFragment("<p></p>").childNodes[0];
    blank.parentNode = fragment;
    children.splice(nextIndex, 0, blank);
    changed = true;
    index = nextIndex;
  }

  return changed ? parse5.serialize(fragment) : value;
}

function ensureTableSeparationInContents(contents, structure) {
  if (!contents || typeof contents !== "object") return contents;
  let next = contents;
  for (const variable of structure?.variables ?? []) {
    const value = contents[variable.name];
    if (typeof value !== "string" || !/<\/table>/i.test(value)) continue;
    const separated = ensureTableSeparation(value);
    if (separated === value) continue;
    if (next === contents) next = { ...contents };
    next[variable.name] = separated;
  }
  return next;
}

module.exports = { ensureTableSeparation, ensureTableSeparationInContents };
