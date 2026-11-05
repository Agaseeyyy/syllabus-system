"use strict";

const { parseFragment } = require("parse5");
const { extractCatalogLinkId } = require("../src/modules/ai/references/citation-matching");

function citationIds(value) {
  const text = String(value ?? "");
  const ids = new Set();
  for (const match of text.matchAll(/biblionumber=(\d+)|(?:https?:\/\/(?:dx\.)?doi\.org\/|DOI:\s*)([^\s<>"']+)/gi)) {
    const id = extractCatalogLinkId(match[0].replace(/[.,;)]*$/, ""));
    if (id) ids.add(id);
  }
  return [...ids];
}

function bibliographyIds(value) {
  const root = parseFragment(String(value ?? ""));
  const content = node => `${node.value ?? ""} ${(node.attrs ?? []).map(attr => attr.value).join(" ")} ${(node.childNodes ?? []).map(content).join(" ")}`;
  const hasHeading = (root.childNodes ?? []).some(node => /^h[1-6]$/.test(node.tagName ?? ""));
  let inReferences = !hasHeading;
  const ids = new Set();
  for (const node of root.childNodes ?? []) {
    if (/^h[1-6]$/.test(node.tagName ?? "")) inReferences = /^references$/i.test(content(node).trim());
    else if (inReferences) citationIds(content(node)).forEach(id => ids.add(id));
  }
  return ids;
}

function assessCitationCell(value, listedIds) {
  const text = String(value ?? "").trim();
  if (!text || /^(?:n\/?a|not applicable)\.?$/i.test(text)) return { applicable: false, ids: [], missing: [] };
  const ids = citationIds(text);
  return { applicable: true, ids, missing: ids.filter(id => !listedIds.has(id)) };
}

module.exports = { citationIds, bibliographyIds, assessCitationCell };
