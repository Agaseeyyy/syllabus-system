const { inlineNodesToOoxml } = require('./inline-renderer');

// Renders a <li> as a bullet paragraph using a Unicode • instead of a Word list style,
// so it works in any .docx regardless of what styles are defined.
function bulletItemToOoxml($, li) {
  const runs = inlineNodesToOoxml($, li);
  return (
    `<w:p>` +
    `<w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr>` +
    `<w:r><w:t xml:space="preserve">\u2022&#9;</w:t></w:r>` +  // • + tab
    runs.join('') +
    `</w:p>`
  );
}

// Renders a <li> as a numbered paragraph by inlining the counter ("1.", "2.", ...)
// so it doesn't depend on a ListNumber style or numbering.xml.
function numberedItemToOoxml($, li, index) {
  const runs = inlineNodesToOoxml($, li);
  return (
    `<w:p>` +
    `<w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr>` +
    `<w:r><w:t xml:space="preserve">${index}.&#9;</w:t></w:r>` +  // "1." + tab
    runs.join('') +
    `</w:p>`
  );
}

module.exports = { bulletItemToOoxml, numberedItemToOoxml };
