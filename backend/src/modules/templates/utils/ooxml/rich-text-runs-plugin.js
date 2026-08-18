const {
  TemplatePlugin,
  TagPlacement,
  officeMarkup,
  xml,
} = require("easy-template-x");

const { RICH_TEXT_RUNS_CONTENT_TYPE } = require("../constants");

function isParagraphNode(node) {
  return node?.nodeName === "w:p";
}

function isTableNode(node) {
  return node?.nodeName === "w:tbl";
}

function isBlockNode(node) {
  return isParagraphNode(node) || isTableNode(node);
}

function getParagraphProperties(paragraphNode) {
  for (const child of paragraphNode?.childNodes ?? []) {
    if (child.nodeName === "w:pPr") {
      return child;
    }
  }
  return null;
}

function getRunProperties(runNode) {
  for (const child of runNode?.childNodes ?? []) {
    if (child.nodeName === "w:rPr") {
      return child;
    }
  }
  return null;
}

const EXPLICIT_FORMATTING_TAGS = new Set([
  "w:b",
  "w:bCs",
  "w:i",
  "w:iCs",
  "w:u",
  "w:strike",
  "w:dstrike",
  "w:highlight",
  "w:vertAlign",
]);

function filterAmbientRunProperties(rPr) {
  if (!rPr) return null;
  const filtered = xml.create.cloneNode(rPr, true);
  for (const child of [...(filtered.childNodes ?? [])]) {
    if (EXPLICIT_FORMATTING_TAGS.has(child.nodeName)) {
      xml.modify.remove(child);
    }
  }
  return filtered;
}

function mergeRunProperties(baseRPr, overlayRPr) {
  const ambientBase = filterAmbientRunProperties(baseRPr);
  if (!ambientBase) return overlayRPr;
  if (!overlayRPr) return ambientBase;

  const merged = xml.create.cloneNode(ambientBase, true);

  for (const child of overlayRPr.childNodes ?? []) {
    const existing = (merged.childNodes ?? []).find(
      (c) => c.nodeName === child.nodeName,
    );
    if (existing) {
      xml.modify.remove(existing);
    }
    xml.modify.appendChild(merged, xml.create.cloneNode(child, true));
  }

  return merged;
}

function filterAmbientParagraphProperties(pPr) {
  if (!pPr) return null;
  const filtered = xml.create.cloneNode(pPr, true);
  for (const child of [...(filtered.childNodes ?? [])]) {
    if (child.nodeName === "w:rPr") {
      const filteredRPr = filterAmbientRunProperties(child);
      xml.modify.remove(child);
      if (filteredRPr && (filteredRPr.childNodes?.length ?? 0) > 0) {
        xml.modify.appendChild(filtered, filteredRPr);
      }
    }
  }
  return filtered;
}

function mergeParagraphProperties(basePPr, overlayPPr) {
  const ambientBase = filterAmbientParagraphProperties(basePPr);
  if (!ambientBase) return overlayPPr;
  if (!overlayPPr) return ambientBase;

  const merged = xml.create.cloneNode(ambientBase, true);
  const existingNames = new Set(
    (merged.childNodes ?? []).map((child) => child.nodeName),
  );

  for (const child of overlayPPr.childNodes ?? []) {
    if (!existingNames.has(child.nodeName)) {
      xml.modify.appendChild(merged, xml.create.cloneNode(child, true));
    }
  }

  return merged;
}

function insertRunPropertiesAtStart(runNode, rPrNode) {
  const firstChild = runNode.childNodes?.[0];
  if (firstChild) {
    xml.modify.insertBefore(rPrNode, firstChild);
  } else {
    xml.modify.appendChild(runNode, rPrNode);
  }
}

function applyBaseRunPropertiesToRuns(paragraphNode, baseRPr) {
  if (!baseRPr || !paragraphNode) return;

  for (const child of paragraphNode.childNodes ?? []) {
    if (child.nodeName !== "w:r") continue;

    const existingRPr = getRunProperties(child);
    const merged = mergeRunProperties(baseRPr, existingRPr);

    if (existingRPr) {
      xml.modify.remove(existingRPr);
    }
    insertRunPropertiesAtStart(child, merged);
  }
}

/**
 * Custom easy-template-x plugin for rich-text content.
 *
 * - If the raw XML is a sequence of <w:r> runs (inline / single paragraph),
 *   it replaces the containing <w:r> run. This keeps the host paragraph's
 *   <w:pPr> (alignment, numbering, indentation, table-cell context) and avoids
 *   the nested runs produced by the built-in RawXmlPlugin.
 *
 * - If the raw XML contains <w:p> paragraphs (multi-block HTML), it replaces
 *   the containing <w:p> paragraph and copies the original paragraph's <w:pPr>
 *   to each generated paragraph, preserving alignment and spacing.
 */
class RichTextRunsPlugin extends TemplatePlugin {
  contentType = RICH_TEXT_RUNS_CONTENT_TYPE;

  simpleTagReplacements(tag, data) {
    if (tag.placement !== TagPlacement.TextNode) {
      throw new Error(
        `Rich text runs tag "${tag.rawText}" must be placed in a text node.`,
      );
    }

    const value = data.getScopeData();
    if (!value?.xml) return;

    const xmlContent = Array.isArray(value.xml) ? value.xml.join("") : value.xml;
    const wrappedXml = `<root>${xmlContent}</root>`;
    const parsedRoot = xml.parser.parse(wrappedXml);
    const children = [...(parsedRoot.childNodes || [])];
    if (children.length === 0) return;

    const isMultiBlock = children.every(isBlockNode);

    const runNode = officeMarkup.query.containingRunNode(tag.xmlTextNode);
    const baseRPr = runNode ? getRunProperties(runNode) : null;

    if (isMultiBlock) {
      const paragraphNode = officeMarkup.query.containingParagraphNode(tag.xmlTextNode);
      if (!paragraphNode) return;

      const pPr = getParagraphProperties(paragraphNode);
      for (const child of children) {
        if (!isParagraphNode(child)) continue;

        if (pPr) {
          const existingPPr = getParagraphProperties(child);
          const merged = mergeParagraphProperties(pPr, existingPPr);
          if (existingPPr) {
            xml.modify.remove(existingPPr);
          }
          const firstChild = child.childNodes?.[0];
          if (firstChild) {
            xml.modify.insertBefore(merged, firstChild);
          } else {
            xml.modify.appendChild(child, merged);
          }
        }
        applyBaseRunPropertiesToRuns(child, baseRPr);
      }

      for (const child of children) {
        xml.modify.insertBefore(child, paragraphNode);
      }
      xml.modify.remove(paragraphNode);
      return;
    }

    if (!runNode) return;

    for (const child of children) {
      if (child.nodeName === "w:r" && baseRPr) {
        const existingRPr = getRunProperties(child);
        const merged = mergeRunProperties(baseRPr, existingRPr);
        if (existingRPr) {
          xml.modify.remove(existingRPr);
        }
        insertRunPropertiesAtStart(child, merged);
      }
      xml.modify.insertBefore(child, runNode);
    }
    xml.modify.remove(runNode);
  }
}

module.exports = {
  RichTextRunsPlugin,
  RICH_TEXT_RUNS_CONTENT_TYPE,
};
