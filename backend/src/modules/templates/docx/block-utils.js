const { scanDocxBody } = require("./semantic-extractor");

function replaceBlock(xml, blockId, replacer) {
  const blocks = scanDocxBody(xml, { includeXml: true }).sections;
  const block = blocks.find((item) => item.blockId === blockId);
  if (!block?.xml) return xml;

  return replaceNth(xml, block.xml, replacer(block.xml));
}

function removeBlocks(xml, blockIds) {
  let result = xml;
  const ids = new Set((blockIds ?? []).filter(Boolean));
  if (ids.size === 0) return result;

  const blocks = scanDocxBody(result, { includeXml: true }).sections;
  for (const block of blocks) {
    if (!ids.has(block.blockId) || !block.xml) continue;
    result = replaceNth(result, block.xml, "");
  }

  return result;
}

function replaceNth(source, search, replacement) {
  const index = source.indexOf(search);
  if (index === -1) return source;
  return `${source.slice(0, index)}${replacement}${source.slice(index + search.length)}`;
}

module.exports = {
  removeBlocks,
  replaceBlock,
  replaceNth,
};
