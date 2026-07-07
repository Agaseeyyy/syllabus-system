const { escXml } = require('./xml-escape');

// Converts the inline children of an element into OOXML <w:r> runs.
// Recurses into nested tags to combine formatting (e.g. <i><b> → bold + italic).
//
// `inheritedRPr` is the cumulative <w:rPr> fragment from ancestor tags, so child
// runs inherit formatting like bold/italic/strikethrough without us having to
// re-walk the tree to discover them.
function inlineNodesToOoxml($, parentEl, inheritedRPr = '') {
  const runs = [];

  $(parentEl).contents().each((_, node) => {
    if (node.type === 'text') {
      const text = node.data;
      if (text) {
        const rPrXml = inheritedRPr ? `<w:rPr>${inheritedRPr}</w:rPr>` : '';
        runs.push(`<w:r>${rPrXml}<w:t xml:space="preserve">${escXml(text)}</w:t></w:r>`);
      }
    } else if (node.type === 'tag') {
      const tag = node.name.toLowerCase();

      if (tag === 'br') {
        runs.push(`<w:r><w:br/></w:r>`);
        return;
      }

      // Build up the rPr for this tag and merge with whatever was inherited.
      let addedRPr = '';
      if (tag === 'b' || tag === 'strong') addedRPr += '<w:b/>';
      if (tag === 'i' || tag === 'em')     addedRPr += '<w:i/>';
      if (tag === 'u')                     addedRPr += '<w:u w:val="single"/>';
      if (tag === 's' || tag === 'strike') addedRPr += '<w:strike/>';

      const childRuns = inlineNodesToOoxml($, node, inheritedRPr + addedRPr);
      runs.push(...childRuns);
    }
  });

  return runs;
}

module.exports = { inlineNodesToOoxml };
