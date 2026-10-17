/**
 * Balanced-tag scanning for OOXML document.xml fragments. Ownerless string
 * primitives: no domain meaning, used by docx-pagination (shared) and the
 * templates docx geometry extractor. Both copies were previously inline and
 * had drifted (one carried a dead nested-table branch).
 */

/**
 * Find the top-level occurrences of <tag>...</tag> inside a fragment.
 * Handles nesting: a start only counts at a real tag boundary (<w:tr> vs
 * <w:trPr>), and depth tracking keeps inner elements inside their parent.
 * @param {string} fragment - XML text to scan
 * @param {string} tag - element name without brackets (e.g. "w:tr")
 * @returns {Array<{start: number, end: number, xml: string}>} positions in fragment order
 */
function splitTopLevel(fragment, tag) {
  const open = `<${tag}`;
  const close = `</${tag}>`;
  const out = [];
  let i = 0;
  while (i < fragment.length) {
    const start = fragment.indexOf(open, i);
    if (start === -1) break;
    const after = fragment[start + open.length];
    if (after !== ">" && after !== " " && after !== "/") {
      i = start + open.length;
      continue;
    }
    let depth = 0;
    let j = start;
    let end = -1;
    while (j < fragment.length) {
      const o = fragment.indexOf(open, j);
      const c = fragment.indexOf(close, j);
      if (c === -1) break;
      // A longer name (w:trPr, w:tblPr) is not a closing tag. Skip it
      // without changing depth, including when another row/table follows it.
      if (o !== -1 && o < c && fragment[o + open.length] !== ">" &&
          fragment[o + open.length] !== " ") {
        j = o + open.length;
        continue;
      }
      const oValid = o !== -1 && o < c && (fragment[o + open.length] === ">" || fragment[o + open.length] === " ");
      if (oValid) {
        depth += 1;
        j = o + open.length;
      } else {
        depth -= 1;
        j = c + close.length;
        if (depth === 0) {
          end = j;
          break;
        }
      }
    }
    if (end === -1) break;
    out.push({ start, end, xml: fragment.slice(start, end) });
    i = end;
  }
  return out;
}

/**
 * Drop fragments fully contained inside another fragment.
 * Ancestor fragments contain nested tables; processing both would cause
 * overlapping edits and corrupt the document.
 */
function distinctFragments(frags) {
  return frags.filter((f) => !frags.some((g) => g !== f && g.start <= f.start && g.end >= f.end));
}

module.exports = { splitTopLevel, distinctFragments };
