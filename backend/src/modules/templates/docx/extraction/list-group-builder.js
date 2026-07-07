"use strict";

/**
 * Group consecutive paragraphs that share the same list reference
 * (`numId:level`) into reusable list blocks.
 *
 * Singletons (paragraphs that look like list items but have no
 * neighbours with the same key) are filtered out so the resulting
 * `listGroups` only contains true repeating lists.
 */

function buildListGroups(sections) {
  const groups = [];
  let current = null;

  for (const section of sections) {
    if (section.type !== "paragraph" || !section.list) {
      if (current) {
        groups.push(current);
        current = null;
      }
      continue;
    }

    const key = `${section.list.numId}:${section.list.level}`;
    if (!current || current.key !== key) {
      if (current) groups.push(current);
      current = {
        id: `list_${groups.length + 1}`,
        key,
        numId: section.list.numId,
        level: section.list.level,
        startBlockId: section.blockId,
        endBlockId: section.blockId,
        itemCount: 0,
        items: [],
      };
    }

    current.endBlockId = section.blockId;
    current.itemCount += 1;
    current.items.push({
      blockId: section.blockId,
      text: section.text,
      fullText: section.fullText,
    });
  }

  if (current) groups.push(current);

  return groups.filter((group) => group.itemCount > 1);
}

module.exports = {
  buildListGroups,
};
