"use strict";

const parse5 = require("parse5");
const {
  appendBooksToReferences,
  isFormattedReferencesCell,
} = require("../references/reference-html");
const { pruneEmptyAnnotationSpans } = require("./richtext-edit");

/**
 * Richtext adapters edit HTML by exact parse5 source offsets spliced into the
 * original byte string. Untouched bytes are never re-serialized. Ambiguous or
 * unsupported structures reject instead of guessing; generated content is
 * escaped before insertion.
 */

function escapeText(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function parseHtmlFragmentWithLocations(html) {
  if (typeof html !== "string") return null;
  return parse5.parseFragment(html, { sourceCodeLocationInfo: true });
}

function findNodes(node, predicate, acc = []) {
  if (!node) return acc;
  if (predicate(node)) acc.push(node);
  if (Array.isArray(node.childNodes)) {
    for (const child of node.childNodes) {
      findNodes(child, predicate, acc);
    }
  }
  return acc;
}

function getElementText(node) {
  if (!node) return "";
  if (node.nodeName === "#text") return node.value || "";
  let text = "";
  if (Array.isArray(node.childNodes)) {
    for (const child of node.childNodes) {
      text += getElementText(child);
    }
  }
  return text;
}

const UNSAFE_TAG_RE = /^(script|style|iframe|object|embed|link|meta|base|form)$/i;
const UNSAFE_ATTR_RE = /^on[a-z]+$/i;

function assertGeneratedHtmlSafe(fragment) {
  const unsafe = findNodes(
    fragment,
    (n) =>
      UNSAFE_TAG_RE.test(n.nodeName ?? "") ||
      (n.attrs ?? []).some((a) => UNSAFE_ATTR_RE.test(a.name) ||
        (/^(?:href|src)$/i.test(a.name) && /^\s*javascript:/i.test(a.value ?? ""))),
  );
  if (unsafe.length > 0) {
    throw new Error("Generated content contains unsupported or unsafe HTML.");
  }
}

/**
 * Splices `inserted` at `offset` and verifies every original byte outside the
 * insertion point survives untouched.
 */
function spliceAt(html, offset, inserted) {
  const out = html.slice(0, offset) + inserted + html.slice(offset);
  if (!out.startsWith(html.slice(0, offset)) || !out.endsWith(html.slice(offset))) {
    throw new Error("Internal splice integrity check failed.");
  }
  return out;
}

function requiresLocation(node, what) {
  const loc = node?.sourceCodeLocation;
  if (!loc || typeof loc.startOffset !== "number" || typeof loc.endOffset !== "number") {
    throw new Error(`Unsupported structure: ${what} has no verified source location.`);
  }
  return loc;
}

/**
 * Appends a block element, preserving all original bytes. Plain text is
 * escaped and wrapped; pre-formed HTML is validated (never rewritten).
 */
function appendHtmlBlock(originalHtml, newBlock) {
  if (originalHtml === undefined || originalHtml === null || String(originalHtml).trim() === "") {
    const raw = typeof newBlock === "string" ? newBlock : String(newBlock ?? "");
    if (/^\s*<[a-z0-9]+[\s>]/i.test(raw)) {
      assertGeneratedHtmlSafe(parseHtmlFragmentWithLocations(raw));
      return raw;
    }
    return `<p>${escapeText(raw)}</p>`;
  }
  if (typeof originalHtml !== "string") {
    throw new Error("Unsupported structure: cannot append to non-text section.");
  }

  const raw = typeof newBlock === "string" ? newBlock : String(newBlock ?? "");
  let formattedBlock;
  if (/^\s*<[a-z0-9]+[\s>]/i.test(raw)) {
    assertGeneratedHtmlSafe(parseHtmlFragmentWithLocations(raw));
    formattedBlock = raw;
  } else {
    formattedBlock = `<p>${escapeText(raw)}</p>`;
  }

  const trimmed = originalHtml.trimEnd();
  const trailingWhitespace = originalHtml.slice(trimmed.length);
  return spliceAt(trimmed, trimmed.length, formattedBlock) + trailingWhitespace;
}

function collectTextNodeRanges(fragment) {
  return findNodes(fragment, (n) => n.nodeName === "#text")
    .filter((n) => n.sourceCodeLocation)
    .map((n) => [n.sourceCodeLocation.startOffset, n.sourceCodeLocation.endOffset]);
}

/**
 * Replaces exactly one occurrence of findText, which must lie fully inside a
 * single text node. Multiple occurrences are ambiguous without an explicit
 * index; text spanning markup is unsupported.
 */
function refineHtmlText(originalHtml, findText, replaceText, options = {}) {
  if (typeof originalHtml !== "string") return originalHtml;
  const needle = String(findText);
  if (!needle) throw new Error("REFINE requires a non-empty target text.");

  const occurrences = [];
  for (let i = originalHtml.indexOf(needle); i !== -1; i = originalHtml.indexOf(needle, i + 1)) {
    occurrences.push(i);
  }
  if (occurrences.length === 0) {
    throw new Error(`Target text "${findText}" not found in HTML section.`);
  }
  if (occurrences.length > 1 && options.occurrenceIndex === undefined) {
    throw new Error(
      `Ambiguous REFINE target: "${findText}" occurs ${occurrences.length} times. Specify which occurrence to change.`,
    );
  }
  const pos = options.occurrenceIndex !== undefined ? occurrences[options.occurrenceIndex] : occurrences[0];
  if (pos === undefined) throw new Error("REFINE occurrence index is out of range.");

  const fragment = parseHtmlFragmentWithLocations(originalHtml);
  if (!fragment) throw new Error("Failed to parse HTML section for REFINE.");
  const ranges = collectTextNodeRanges(fragment);
  const insideOneText = ranges.some(([start, end]) => pos >= start && pos + needle.length <= end);
  if (!insideOneText) {
    throw new Error(
      `Unsupported REFINE: target text "${findText}" spans markup boundaries; only text inside a single element may be refined.`,
    );
  }

  const escapedReplacement = options.rawReplacement === true
    ? String(replaceText)
    : escapeText(replaceText);
  return pruneEmptyAnnotationSpans(originalHtml.slice(0, pos) + escapedReplacement + originalHtml.slice(pos + needle.length));
}

function getTableOrThrow(fragment) {
  const tables = findNodes(fragment, (n) => n.nodeName === "table");
  if (tables.length === 0) throw new Error("No table found in rubric HTML.");
  if (tables.length > 1) {
    throw new Error("Ambiguous rubric: multiple tables found; a rubric section must contain exactly one.");
  }
  const extraLists = findNodes(fragment, (n) => n.nodeName === "ul" || n.nodeName === "ol");
  if (extraLists.length > 0) {
    throw new Error("Unsupported rubric structure: table and list markup mixed.");
  }
  return tables[0];
}

function getHeaderCellsOrThrow(table) {
  const headerCells = findNodes(table, (n) => n.nodeName === "th");
  if (headerCells.length === 0) {
    throw new Error("Unsupported rubric: table has no header row derived from actual <th> cells.");
  }
  const headerRow = ancestorRow(headerCells[0], table);
  const rowCells = directCells(headerRow);
  return { headers: rowCells.map((c) => getElementText(c).trim()), headerRow };
}

function ancestorRow(node, root) {
  let current = node;
  while (current && current !== root) {
    if (current.nodeName === "tr") return current;
    current = current.parentNode;
  }
  return null;
}

function directCells(row) {
  if (!row) return [];
  return (row.childNodes ?? []).filter((n) => n.nodeName === "td" || n.nodeName === "th");
}

function dataRowsOf(table, headerRow) {
  const rows = findNodes(table, (n) => n.nodeName === "tr").filter((r) => r !== headerRow);
  if (rows.length === 0) throw new Error("Rubric table has no criterion rows.");
  for (const row of rows) {
    const cells = directCells(row);
    if (cells.length === 0) {
      throw new Error("Unsupported rubric structure: a row has no addressable cells.");
    }
  }
  return rows;
}

function lookupDescriptor(descriptors, header) {
  if (!descriptors || typeof descriptors !== "object") return undefined;
  if (Object.prototype.hasOwnProperty.call(descriptors, header)) return descriptors[header];
  const lower = String(header).toLowerCase();
  if (Object.prototype.hasOwnProperty.call(descriptors, lower)) return descriptors[lower];
  const matchKey = Object.keys(descriptors).find((k) => k.toLowerCase() === lower);
  return matchKey === undefined ? undefined : descriptors[matchKey];
}

/**
 * Appends one criterion row. Header/column set is derived from the actual
 * header cells; every level column needs a non-empty descriptor. Inserted via
 * the last criterion row's exact end offset — no reserialization, no regex.
 */
function appendRubricCriterion(originalHtml, criterionName, descriptors = {}) {
  if (typeof originalHtml !== "string") {
    throw new Error("Unsupported rubric section: content is not HTML text.");
  }
  if (!String(criterionName ?? "").trim()) throw new Error("Criterion name is required.");

  const fragment = parseHtmlFragmentWithLocations(originalHtml);
  if (!fragment) throw new Error("Failed to parse rubric HTML.");
  const table = getTableOrThrow(fragment);
  const { headers: derivedHeaders, headerRow } = getHeaderCellsOrThrow(table);

  const levelHeaders = derivedHeaders.slice(1);
  if (levelHeaders.length === 0) {
    throw new Error("Unsupported rubric: header row has only a criteria column; no level columns to fill.");
  }

  const cells = [`<td>${escapeText(criterionName)}</td>`];
  for (const header of levelHeaders) {
    const descriptor = lookupDescriptor(descriptors, header);
    if (descriptor === undefined || String(descriptor).trim() === "") {
      throw new Error(`Missing descriptor for column "${header}". Every rubric level must receive a descriptor.`);
    }
    const value = String(descriptor);
    if (/^\s*<[a-z0-9]+[\s>]/i.test(value)) {
      throw new Error(`Unsupported descriptor for column "${header}": descriptors must be plain text.`);
    }
    cells.push(`<td>${escapeText(value)}</td>`);
  }
  const rowHtml = `<tr>${cells.join("")}</tr>`;

  const rows = dataRowsOf(table, headerRow);
  const lastRow = rows[rows.length - 1];
  const loc = requiresLocation(lastRow, "last rubric criterion row");
  return spliceAt(originalHtml, loc.endOffset, rowHtml);
}

/**
 * Adds one level (column) to every row. Descriptors are validated per actual
 * criterion name derived from each row's first cell; header gets the level
 * name. All splices use original offsets applied in reverse order.
 */
function addRubricLevel(originalHtml, levelName, levelDescriptors = {}) {
  if (typeof originalHtml !== "string") {
    throw new Error("Unsupported rubric section: content is not HTML text.");
  }
  if (!String(levelName ?? "").trim()) throw new Error("Level name is required.");

  const fragment = parseHtmlFragmentWithLocations(originalHtml);
  if (!fragment) throw new Error("Failed to parse rubric HTML.");
  const table = getTableOrThrow(fragment);
  const { headers, headerRow } = getHeaderCellsOrThrow(table);
  const rows = [headerRow, ...dataRowsOf(table, headerRow)];

  for (const row of rows) {
    if (directCells(row).length !== headers.length) {
      throw new Error(
        "Unsupported rubric structure: row cell counts differ from the header row; refusing to misalign the table.",
      );
    }
  }

  const splices = [];
  for (const row of rows) {
    const loc = requiresLocation(row, "rubric row");
    const cells = directCells(row);
    let content;
    if (row === headerRow) {
      content = `<th>${escapeText(levelName)}</th>`;
    } else {
      const criterion = getElementText(cells[0]).trim();
      const descriptor = lookupDescriptor(levelDescriptors, criterion);
      if (descriptor === undefined || String(descriptor).trim() === "") {
        throw new Error(
          `Missing descriptor for level "${levelName}" at criterion "${criterion}".`,
        );
      }
      content = `<td>${escapeText(String(descriptor))}</td>`;
    }
    const endTag = loc.endTag;
    if (!endTag || typeof endTag.startOffset !== "number") {
      throw new Error("Unsupported rubric structure: row has no explicit closing tag to address.");
    }
    splices.push({ pos: endTag.startOffset, content });
  }

  let modifiedHtml = originalHtml;
  for (const splice of splices.sort((a, b) => b.pos - a.pos)) {
    modifiedHtml = spliceAt(modifiedHtml, splice.pos, splice.content);
  }
  return modifiedHtml;
}

/**
 * Appends citations. Plain-text sections keep their separator style and are
 * never converted to HTML. HTML sections: exactly one list, or multiple lists
 * disambiguated by an actual preceding "References" label; the insertion uses
 * the target list's own end-tag offset.
 */
function appendReferences(originalContent, newReferences) {
  if (!originalContent) {
    // Empty cell: the canonical wrapper is the baseline shape. F0 escapes the
    // citations and emits the Books heading + one <ul> of book items.
    const values = Array.isArray(newReferences) ? newReferences : [newReferences];
    return appendBooksToReferences("", values);
  }
  if (typeof originalContent !== "string") {
    throw new Error("Unsupported references section: content is not text.");
  }

  const items = Array.isArray(newReferences) ? newReferences : [newReferences];
  if (items.length === 0) return originalContent;

  // FIX A (F3/RC3): a canonical Books cell has several category <ul>s. Route
  // it through the single server-owned writer so new citations land as
  // canonical <li><p><span> items in the BOOKS list (not the last list) and no
  // other byte changes. Non-canonical cells keep the legacy adapter contract
  // (bare <li>, separator style) — see the RF01/HA03/HA05 fixtures.
  if (isFormattedReferencesCell(originalContent)) {
    return appendBooksToReferences(originalContent, items);
  }

  const isHtml = /<[a-z0-9]+[\s>]/i.test(originalContent);
  if (!isHtml) {
    const delimiter = originalContent.includes("\r\n") ? "\r\n" : "\n";
    const rendered = items.map((r) => escapeText(typeof r === "string" ? r : JSON.stringify(r))).join(delimiter);
    return `${originalContent}${delimiter}${rendered}`;
  }

  const fragment = parseHtmlFragmentWithLocations(originalContent);
  if (!fragment) throw new Error("Failed to parse references HTML.");

  const topChildLists = (fragment.childNodes ?? []).filter(
    (n) => n.nodeName === "ul" || n.nodeName === "ol",
  );
  const anyLists = findNodes(fragment, (n) => n.nodeName === "ul" || n.nodeName === "ol");
  if (anyLists.length !== topChildLists.length) {
    throw new Error("Unsupported references structure: nested lists cannot be addressed safely.");
  }

  let targetList;
  if (topChildLists.length === 1) {
    targetList = topChildLists[0];
  } else if (topChildLists.length === 0) {
    return appendHtmlBlock(
      originalContent,
      items.map((r) => `<p>${escapeText(typeof r === "string" ? r : JSON.stringify(r))}</p>`).join(""),
    );
  } else {
    const children = fragment.childNodes ?? [];
    const labeled = topChildLists.filter((list) => {
      const idx = children.indexOf(list);
      for (let i = idx - 1; i >= 0; i--) {
        const prev = children[i];
        const text = getElementText(prev).trim();
        if (!text) continue;
        return /\breferences?\b/i.test(text);
      }
      return false;
    });
    if (labeled.length !== 1) {
      throw new Error(
        "Ambiguous references target: multiple lists and no single preceding References label identifies which list receives the citations.",
      );
    }
    targetList = labeled[0];
  }

  const loc = requiresLocation(targetList, "references list");
  const endTag = loc.endTag;
  if (!endTag || typeof endTag.startOffset !== "number") {
    throw new Error("Unsupported references structure: list has no explicit closing tag to address.");
  }
  const listItemsHtml = items
    .map((r) => `<li>${escapeText(typeof r === "string" ? r : JSON.stringify(r))}</li>`)
    .join("");
  return spliceAt(originalContent, endTag.startOffset, listItemsHtml);
}

/**
 * The rubric's ACTUAL shape: level columns read from the real <th> cells and
 * criterion names from each data row's first cell. Authorization freezes this
 * before generation so the model can only fill columns the template has, and
 * an unsupported structure answers with the reason instead of a guess.
 */
function inspectRubric(html) {
  if (typeof html !== "string" || html.trim() === "") {
    return { supported: false, reason: "The rubric section holds no table to extend." };
  }
  try {
    const fragment = parseHtmlFragmentWithLocations(html);
    if (!fragment) return { supported: false, reason: "The rubric section could not be parsed." };
    const table = getTableOrThrow(fragment);
    const { headers, headerRow } = getHeaderCellsOrThrow(table);
    const levelNames = headers.slice(1).filter(Boolean);
    if (levelNames.length === 0) {
      return {
        supported: false,
        reason: `The rubric table has only its "${headers[0] ?? "first"}" column, so there is no level column to describe.`,
      };
    }
    const criterionNames = dataRowsOf(table, headerRow)
      .map((row) => getElementText(directCells(row)[0]).trim())
      .filter(Boolean);
    if (criterionNames.length === 0) {
      return { supported: false, reason: "The rubric table has no criterion rows." };
    }
    return { supported: true, criteriaHeader: headers[0], levelNames, criterionNames };
  } catch (err) {
    return { supported: false, reason: err?.message ?? "Unsupported rubric structure." };
  }
}

function referencesTargetList(fragment) {
  const topChildLists = (fragment.childNodes ?? []).filter(
    (n) => n.nodeName === "ul" || n.nodeName === "ol",
  );
  const anyLists = findNodes(fragment, (n) => n.nodeName === "ul" || n.nodeName === "ol");
  if (anyLists.length !== topChildLists.length) {
    throw new Error("Unsupported references structure: nested lists cannot be addressed safely.");
  }
  if (topChildLists.length === 1) return topChildLists[0];
  if (topChildLists.length === 0) {
    throw new Error("The references section has no list to add entries to.");
  }
  const children = fragment.childNodes ?? [];
  const labeled = topChildLists.filter((list) => {
    const idx = children.indexOf(list);
    for (let i = idx - 1; i >= 0; i--) {
      const text = getElementText(children[i]).trim();
      if (!text) continue;
      return /\breferences?\b/i.test(text);
    }
    return false;
  });
  if (labeled.length !== 1) {
    throw new Error(
      "Ambiguous references target: multiple lists and no single preceding References label identifies which list receives the citations.",
    );
  }
  return labeled[0];
}

/**
 * The references section's actual entries, read the same way appendReferences
 * addresses them — so a duplicate is detected against the items that really
 * exist rather than against a re-serialization of the whole section.
 */
function inspectReferences(content) {
  if (typeof content !== "string" || content.trim() === "") {
    return { supported: false, reason: "The references section is empty." };
  }
  if (!/<[a-z0-9]+[\s>]/i.test(content)) {
    const delimiter = content.includes("\r\n") ? "\r\n" : "\n";
    return {
      supported: true,
      isHtml: false,
      items: content.split(delimiter).map((line) => line.trim()).filter(Boolean),
    };
  }
  try {
    const fragment = parseHtmlFragmentWithLocations(content);
    if (!fragment) return { supported: false, reason: "The references section could not be parsed." };
    const list = referencesTargetList(fragment);
    const items = (list.childNodes ?? [])
      .filter((n) => n.nodeName === "li")
      .map((n) => getElementText(n).trim())
      .filter(Boolean);
    return { supported: true, isHtml: true, items };
  } catch (err) {
    return { supported: false, reason: err?.message ?? "Unsupported references structure." };
  }
}

module.exports = {
  escapeText,
  parseHtmlFragmentWithLocations,
  appendHtmlBlock,
  refineHtmlText,
  appendRubricCriterion,
  addRubricLevel,
  appendReferences,
  inspectRubric,
  inspectReferences,
  getElementText,
};
