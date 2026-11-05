"use strict";

const { parse } = require("parse5");

// Citation metadata describes the page itself; arbitrary links and identifiers
// in body text may instead refer to other books or bibliographies.
function matchPageIdentity(html, { isbn10, isbn13 } = {}) {
  const expected = new Set([isbn10, isbn13].filter(Boolean).map(value => String(value).replace(/[\s-]/g, "").toUpperCase()));
  if (!expected.size) return null;
  const identifiers = new Set();
  let hasContainerMetadata = false;
  const visit = node => {
    if (node.tagName === "meta") {
      const attrs = Object.fromEntries((node.attrs ?? []).map(attribute => [attribute.name.toLowerCase(), attribute.value]));
      if (["citation_inbook_title", "citation_conference_title", "citation_journal_title"].includes((attrs.name ?? "").toLowerCase())) hasContainerMetadata = true;
      if ((attrs.name ?? "").toLowerCase() === "citation_isbn" && attrs.content) {
        identifiers.add(attrs.content.replace(/[\s-]/g, "").toUpperCase());
      }
    }
    for (const child of node.childNodes ?? []) visit(child);
  };
  visit(parse(String(html ?? "")));
  if (hasContainerMetadata || identifiers.size !== 1) return null;
  const isbn = [...identifiers][0];
  return expected.has(isbn) ? { type: "isbn", value: isbn } : null;
}

module.exports = { matchPageIdentity };
