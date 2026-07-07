// Converts CSS length values (px / em / rem / pt) into Word "twips"
// (twentieths of a point). Word's <w:ind> element expects twips.
//   1px  ≈ 15 twips (1pt ≈ 20 twips and 1pt ≈ 1.333px, so 15 is a good round value)
//   1em  ≈ 16px ≈ 240 twips (1em = 16pt = 320 twips… using 240 keeps existing output stable)
//   1pt  =  20 twips (exact)
function styleValueToTwips(value) {
  if (!value) return null;
  const match = String(value).trim().match(/^(\d+(?:\.\d+)?)\s*(px|em|rem|pt)?$/i);
  if (!match) return null;

  const num = Number.parseFloat(match[1]);
  const unit = (match[2] || 'px').toLowerCase();

  switch (unit) {
    case 'px':
      return Math.round(num * 15);
    case 'em':
    case 'rem':
      return Math.round(num * 240);
    case 'pt':
      return Math.round(num * 20);
    default:
      return Math.round(num * 15);
  }
}

// Reads inline CSS `margin-left`, `padding-left`, or `text-indent` from the
// element's `style` attribute and returns a `<w:ind w:left="…"/>` fragment.
// Returns an empty string if no indent is present.
function extractIndentPPr($, el) {
  const style = $(el).attr('style');
  if (!style) return '';

  const declarations = style.split(';').map((d) => d.trim()).filter(Boolean);
  let leftIndent = 0;

  for (const declaration of declarations) {
    const [property, value] = declaration.split(':').map((s) => s.trim().toLowerCase());
    if (!property || !value) continue;
    if (property === 'margin-left' || property === 'padding-left' || property === 'text-indent') {
      const twips = styleValueToTwips(value);
      if (twips && twips > leftIndent) {
        leftIndent = twips;
      }
    }
  }

  return leftIndent > 0 ? `<w:ind w:left="${leftIndent}"/>` : '';
}

// Merges multiple `<w:pPr>` fragments (or raw `<w:ind>` snippets) into a single
// string. When more than one fragment contributes a `<w:ind>`, keeps only the
// one with the largest `w:left` value. Returns an empty string when nothing
// usable is supplied. Non-indent `<w:pPr>` content from the first fragment
// with any content is preserved.
function mergePPrFragments(fragments) {
  const present = fragments.filter(Boolean);
  if (present.length === 0) return '';

  let maxIndent = 0;
  for (const fragment of present) {
    const match = fragment.match(/<w:ind\b[^>]*\bw:left="(\d+(?:\.\d+)?)"[^>]*\/>/i);
    if (match) {
      const value = Number.parseFloat(match[1]);
      if (value > maxIndent) maxIndent = value;
    }
  }

  const firstNonEmpty = present.find((fragment) => fragment.replace(/<w:ind\b[^>]*\/?>/gi, '').trim()) || '';
  const indentXml = maxIndent > 0 ? `<w:ind w:left="${maxIndent}"/>` : '';
  return `${firstNonEmpty}${indentXml}`;
}

module.exports = { styleValueToTwips, extractIndentPPr, mergePPrFragments };
