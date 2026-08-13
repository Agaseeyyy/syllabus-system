const { scanDocxBody } = require("./semantic-extractor");

/**
 * Replaces the block at `blockIndex` (index into a scan of `xml`) with
 * `replacement`, resolving duplicate content by counting how many identical
 * blocks appear before it. Plain indexOf-based replacement would hit the
 * first copy of a duplicated block (e.g. a list that repeats verbatim on
 * another page), tagging or removing the wrong one.
 *
 * Callers applying several replacements should pass the ORIGINAL scan and
 * apply them in reverse document order so earlier string positions stay
 * stable.
 */
function replaceScannedBlock(xml, blocks, blockIndex, replacement) {
  const blockXml = blocks[blockIndex]?.xml;
  if (!blockXml) return xml;

  let occurrence = 1;
  for (let i = 0; i < blockIndex; i += 1) {
    if (blocks[i]?.xml === blockXml) occurrence += 1;
  }

  const start = nthIndexOf(xml, blockXml, occurrence);
  if (start === -1) return xml;
  return `${xml.slice(0, start)}${replacement}${xml.slice(start + blockXml.length)}`;
}

/**
 * Reduces a paragraph to an empty shell instead of removing it. Keeping the
 * block preserves block ids of later content so they stay valid no matter how
 * many blocks were blanked before them.
 *
 * Loop/list body rows in the source carry real Word list numbering (numPr).
 * That numbering must survive the compile: a loop template row repeats via
 * EasyTemplateX and each repeated instance auto-numbers its filled item in
 * Word/LibreOffice, so the source numPr is what makes "add text, get an
 * ordered/unordered item" work. We therefore keep numPr unless the paragraph
 * ends up completely empty (no visible text at all) — an empty paragraph with
 * numPr would render a stray number with no text.
 */
function hasVisibleText(blockXml) {
  const text = (blockXml ?? "").replace(/<[^>]+>/g, "");
  return text.trim().length > 0;
}

function blankParagraph(blockXml) {
  let result = String(blockXml ?? "")
    .replace(/<w:r\b[\s\S]*?<\/w:r>/g, "")
    .replace(/<w:bookmarkStart\b[^>]*\/>/g, "")
    .replace(/<w:bookmarkEnd\b[^>]*\/>/g, "")
    .replace(/<w:proofErr\b[^>]*\/>/g, "");

  if (!hasVisibleText(result)) {
    result = result.replace(/<w:numPr>[\s\S]*?<\/w:numPr>/g, "");
  }
  return result;
}

/**
 * Reduces a table to an empty shell (grid and properties, no rows) instead
 * of removing it, so table ids of later content stay valid.
 */
function blankTable(tblXml) {
  return String(tblXml ?? "").replace(/<w:tr\b[\s\S]*?<\/w:tr>/g, "");
}

/**
 * Applies a set of block edits against one scan of `xml`. Edits are applied
 * in reverse document order so earlier string positions stay stable while
 * later blocks are replaced or removed.
 */
function applyBlockEdits(xml, blocks, edits) {
  let next = xml;
  const ordered = [...edits].sort((a, b) => b.index - a.index);
  for (const edit of ordered) {
    next = replaceScannedBlock(next, blocks, edit.index, edit.replacement);
  }
  return next;
}

function nthIndexOf(source, search, n) {
  let index = -1;
  for (let i = 0; i < n; i += 1) {
    index = source.indexOf(search, index + 1);
    if (index === -1) return -1;
  }
  return index;
}

function replaceBlock(xml, blockId, replacer) {
  const blocks = scanDocxBody(xml, { includeXml: true }).sections;
  const blockIndex = blocks.findIndex((item) => item.blockId === blockId);
  if (blockIndex === -1 || !blocks[blockIndex]?.xml) return xml;

  return replaceScannedBlock(xml, blocks, blockIndex, replacer(blocks[blockIndex].xml));
}

function removeBlocks(xml, blockIds) {
  let result = xml;
  const ids = new Set((blockIds ?? []).filter(Boolean));
  if (ids.size === 0) return result;

  const blocks = scanDocxBody(result, { includeXml: true }).sections;
  const targets = blocks
    .map((block, index) => ({ block, index }))
    .filter(({ block }) => ids.has(block.blockId) && block.xml);

  // Apply bottom-up so earlier string positions stay valid. Blocks are
  // blanked, not deleted, so paragraph numbering (and later block ids)
  // remains stable.
  for (const { block, index } of targets.reverse()) {
    result = replaceScannedBlock(result, blocks, index, blankParagraph(block.xml));
  }

  return result;
}

function replaceNth(source, search, replacement) {
  const index = source.indexOf(search);
  if (index === -1) return source;
  return `${source.slice(0, index)}${replacement}${source.slice(index + search.length)}`;
}

module.exports = {
  applyBlockEdits,
  blankParagraph,
  blankTable,
  nthIndexOf,
  removeBlocks,
  replaceBlock,
  replaceNth,
  replaceScannedBlock,
};
