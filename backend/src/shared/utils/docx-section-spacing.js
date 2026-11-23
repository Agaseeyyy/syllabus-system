const AdmZip = require("adm-zip");
const { splitTopLevel, distinctFragments } = require("./xml-fragment");

/**
 * Section spacing is authored, not generated: every template stores a different
 * number of blank paragraphs between a table and the next heading (one template
 * has one, another has seven). The fill pipeline keeps those paragraphs, so two
 * syllabi from the same template can still show different gaps whenever generated
 * content changes what precedes them.
 *
 * This pass gives every section boundary the same gap: one blank paragraph with
 * fixed spacing. Only top-level body paragraphs are touched, so cover layouts,
 * table-cell padding, and signatory blocks keep their authored shape.
 */

// A paragraph carrying any of these is structure, not padding. Removing it would
// drop a page break, an image, a section break, or a numbered list item.
const STRUCTURAL_MARKUP =
  /<w:(?:br|drawing|pict|object|sectPr|numPr|fldSimple|instrText|bookmarkStart|commentRangeStart|commentReference|footnoteReference|endnoteReference|framePr)\b/;
// A blank paragraph can still draw a rule, a shaded band, or a highlight.
const VISIBLE_DECORATION =
  /<w:(?:top|left|bottom|right|between|bar)\b[^>]*w:val="(?!none\b|nil\b|0\b)[^"]*"|<w:shd\b[^>]*w:fill="(?!auto\b|FFFFFF\b|ffffff\b)[^"]*"|<w:highlight\b[^>]*w:val="(?!none\b)[^"]*"/;

const NORMALIZED_BLANK_SPACING =
  '<w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/>';
// CT_PPr orders spacing before these siblings. Inserting ahead of them keeps the
// document schema-valid instead of relying on the renderer to repair it.
const SPACING_SUCCESSORS =
  /<w:(?:ind|contextualSpacing|mirrorIndents|suppressOverlap|jc|textDirection|textAlignment|textboxTightWrap|outlineLvl|divId|cnfStyle|rPr|sectPr|pPrChange)\b/;

// "IX. COURSE ASSESSMENT MEASURES", "III . COURSE OUTLINE", "2. GRADING SYSTEM".
const NUMBERED_HEADING = /^(?:[IVXLC]+|\d+(?:\.\d+)*)(?:\s*[.)]|\s{2,})\s*\S/;
// "COURSE RESOURCES", "COMPUTATION FOR FINAL MIDTERM GRADE". Initials and
// signature labels carry a period or colon and therefore stay out.
const ALL_CAPS_HEADING = /^[A-Z0-9][A-Z0-9 &/(),'’-]*$/;

function decodeEntities(text) {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, value) => String.fromCodePoint(Number(value)))
    .replace(/&#x([0-9a-f]+);/gi, (_, value) => String.fromCodePoint(parseInt(value, 16)));
}

function paragraphText(xml) {
  let text = "";
  const pattern = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g;
  let match;
  while ((match = pattern.exec(xml)) !== null) text += match[1];
  return decodeEntities(text).replace(/\s+/g, " ").trim();
}

function isBlankParagraph(xml) {
  return !STRUCTURAL_MARKUP.test(xml) && !VISIBLE_DECORATION.test(xml) && paragraphText(xml) === "";
}

/**
 * A numbered heading is unambiguous. An unnumbered all-caps line is only treated
 * as a heading when it follows a table: that keeps the cover title ("SYLLABUS")
 * and signatory names (initials carry periods) untouched.
 */
function isSectionHeading(text, previousKind) {
  if (NUMBERED_HEADING.test(text)) return true;
  if (!text || text.length > 100 || text.split(" ").length < 2) return false;
  if (!ALL_CAPS_HEADING.test(text) || !/[A-Z]/.test(text)) return false;
  return previousKind === "tbl";
}

function withNormalizedSpacing(xml) {
  const spacing = /<w:spacing\b[^>]*\/>|<w:spacing\b[^>]*>[\s\S]*?<\/w:spacing>/;
  if (spacing.test(xml)) return xml.replace(spacing, NORMALIZED_BLANK_SPACING);

  if (/<w:pPr\s*\/>/.test(xml)) {
    return xml.replace(/<w:pPr\s*\/>/, `<w:pPr>${NORMALIZED_BLANK_SPACING}</w:pPr>`);
  }
  const properties = /<w:pPr(?:\s[^>]*)?>([\s\S]*?)<\/w:pPr>/.exec(xml);
  if (properties) {
    const content = properties[1];
    const successor = SPACING_SUCCESSORS.exec(content);
    const at = properties.index + properties[0].indexOf(">") + 1 +
      (successor ? successor.index : content.length);
    return xml.slice(0, at) + NORMALIZED_BLANK_SPACING + xml.slice(at);
  }
  const paragraph = /<w:p(?:\s[^>]*)?>/.exec(xml);
  const at = paragraph.index + paragraph[0].length;
  return xml.slice(0, at) + `<w:pPr>${NORMALIZED_BLANK_SPACING}</w:pPr>` + xml.slice(at);
}

function topLevelBlocks(body) {
  const spans = distinctFragments([
    ...splitTopLevel(body, "w:p"),
    ...splitTopLevel(body, "w:tbl"),
  ]).sort((left, right) => left.start - right.start);

  return spans.map((span) => {
    const kind = span.xml.startsWith("<w:tbl") ? "tbl" : "p";
    return {
      ...span,
      kind,
      blank: kind === "p" && isBlankParagraph(span.xml),
      text: kind === "p" ? paragraphText(span.xml) : "",
    };
  });
}

/**
 * A filled content control can itself end with the blank paragraph the rich
 * editor added after its last table. That blank is inside the SDT, so the
 * top-level run before the next heading is only part of the visual gap. Read it
 * without moving the slot: removing a slot paragraph reflows anchored blocks.
 */
function precedingContentControl(body, beforeStart) {
  const control = splitTopLevel(body, "w:sdt")
    .filter((span) => span.end <= beforeStart && body.slice(span.end, beforeStart).trim() === "")
    .sort((left, right) => right.end - left.end)[0];
  if (!control) return null;

  const content = splitTopLevel(control.xml, "w:sdtContent")[0];
  if (!content) return null;
  const contentXml = content.xml.slice(
    content.xml.indexOf(">") + 1,
    content.xml.lastIndexOf("</w:sdtContent>"),
  );
  const blocks = topLevelBlocks(contentXml);

  let trailingBlanks = 0;
  for (let index = blocks.length - 1; index >= 0 && blocks[index].blank; index -= 1) {
    trailingBlanks += 1;
  }
  const lastContent = blocks[blocks.length - 1 - trailingBlanks];
  return { trailingBlanks, lastKind: lastContent ? lastContent.kind : null };
}

/**
 * Plans the smallest edit set: at most one paragraph survives each qualifying
 * blank run, and it receives fixed spacing. A second pass plans no change.
 */
function planSectionSpacing(body) {
  const blocks = topLevelBlocks(body);
  const edits = [];

  for (let index = 0; index < blocks.length; index += 1) {
    if (!blocks[index].blank) continue;

    let end = index + 1;
    while (
      end < blocks.length &&
      blocks[end].blank &&
      body.slice(blocks[end - 1].end, blocks[end].start).trim() === ""
    ) {
      end += 1;
    }

    const next = blocks[end];
    const adjacent = next && body.slice(blocks[end - 1].end, next.start).trim() === "";
    const control = precedingContentControl(body, blocks[index].start);
    const previousKind = control?.lastKind ?? (index > 0 ? blocks[index - 1].kind : null);
    if (adjacent && next.kind === "p" && isSectionHeading(next.text, previousKind)) {
      const keep = control?.trailingBlanks ? 0 : 1;
      for (let blankIndex = index + keep; blankIndex < end; blankIndex += 1) {
        edits.push({ start: blocks[blankIndex].start, end: blocks[blankIndex].end, xml: "" });
      }
      if (keep) {
        edits.push({
          start: blocks[index].start,
          end: blocks[index].end,
          xml: withNormalizedSpacing(blocks[index].xml),
        });
      }
    }
    index = end - 1;
  }

  return edits;
}

function normalizeDocumentBody(body) {
  const edits = planSectionSpacing(body);
  if (!edits.length) return body;

  let output = body;
  for (const edit of edits.sort((left, right) => right.start - left.start)) {
    output = output.slice(0, edit.start) + edit.xml + output.slice(edit.end);
  }
  return output;
}

/**
 * Collapses authored blank-paragraph runs before section headings to one uniform
 * blank line. Everything else in the document is left byte-for-byte intact.
 */
function normalizeDocxSectionSpacing(buffer) {
  try {
    const zip = new AdmZip(buffer);
    const entry = zip.getEntry("word/document.xml");
    if (!entry) return buffer;

    const xml = entry.getData().toString("utf8");
    const bodyStart = xml.indexOf("<w:body>");
    const bodyEnd = xml.lastIndexOf("</w:body>");
    if (bodyStart === -1 || bodyEnd === -1) return buffer;

    const head = xml.slice(0, bodyStart + 8);
    const body = xml.slice(bodyStart + 8, bodyEnd);
    const tail = xml.slice(bodyEnd);
    const normalized = normalizeDocumentBody(body);
    if (normalized === body) return buffer;

    zip.updateFile("word/document.xml", Buffer.from(head + normalized + tail, "utf8"));
    return zip.toBuffer();
  } catch (err) {
    console.error("[docx-section-spacing] normalization failed:", err?.message);
    return buffer;
  }
}

module.exports = { normalizeDocxSectionSpacing };
