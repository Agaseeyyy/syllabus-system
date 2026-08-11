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

  // Apply bottom-up so earlier string positions stay valid.
  for (const { block, index } of targets.reverse()) {
    result = replaceScannedBlock(result, blocks, index, "");
  }

  return result;
}

function replaceNth(source, search, replacement) {
  const index = source.indexOf(search);
  if (index === -1) return source;
  return `${source.slice(0, index)}${replacement}${source.slice(index + search.length)}`;
}

module.exports = {
  nthIndexOf,
  removeBlocks,
  replaceBlock,
  replaceNth,
  replaceScannedBlock,
};
