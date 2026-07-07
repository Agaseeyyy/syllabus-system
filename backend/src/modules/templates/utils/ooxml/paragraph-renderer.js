const { inlineNodesToOoxml } = require('./inline-renderer');
const { extractIndentPPr, mergePPrFragments } = require('./indent-transformer');

// Wraps an element's runs in a <w:p>. Pass a Word style name to apply it (e.g. "Heading1").
// `extraPPr` is an extra <w:pPr> fragment (typically provided by a field-specific
// transformer such as core_values letter-line indentation).
function paragraphToOoxml($, el, pStyle = null, extraPPr = '') {
  const runs = inlineNodesToOoxml($, el);
  const indentPPr = extractIndentPPr($, el);
  const combinedPPr = mergePPrFragments([indentPPr, extraPPr]);

  let pPr = '';
  if (pStyle) {
    pPr = `<w:pPr><w:pStyle w:val="${pStyle}"/>${combinedPPr}</w:pPr>`;
  } else if (combinedPPr) {
    pPr = `<w:pPr>${combinedPPr}</w:pPr>`;
  }
  return `<w:p>${pPr}${runs.join('')}</w:p>`;
}

module.exports = { paragraphToOoxml };
