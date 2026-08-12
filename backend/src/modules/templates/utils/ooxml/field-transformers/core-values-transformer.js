const cheerio = require('cheerio');

// CSPC CARES letter lines (e.g. "C – Creativity") get a small left indent so
// they line up nicely in the rendered DOCX. 312 twips ≈ 20.8px.
const CORE_VALUES_INDENT = '<w:ind w:left="312"/>';

// Matches a letter line at the start of the paragraph text, e.g. "C - Creativity",
// "C – Creativity", "C — Creativity". Anchored at start of text, allows whitespace.
const LETTERED_ITEM_RE = /^\s*[A-Z]\s*[\u2013\u2014-]\s+\S/;

// Returns `<w:pPr>` fragment (typically an indent) to apply to a paragraph in
// the `core_values` field. Returns an empty string when no special treatment
// is needed.
function getCoreValuesParagraphPPr($, el) {
  const text = $(el).text() || '';
  if (!LETTERED_ITEM_RE.test(text)) return '';

  // If the source HTML already carries its own indentation, don't layer on
  // the auto-indent for CSPC CARES letter lines.
  const style = $(el).attr('style') || '';
  if (/\b(margin-left|padding-left|text-indent)\s*:/i.test(style)) return '';

  return CORE_VALUES_INDENT;
}

// Splits a `core_values` HTML payload that uses inline `<br/>` separators
// into multiple `<p>` paragraphs so per-line indentation can be applied.
//
// Returns the original HTML when:
//   - there are no <br/> tags
//   - or there are block-level elements wrapping the <br/> in a non-trivial
//     way (already structured HTML).
function transformCoreValuesHtml(html) {
  if (!html) return html;
  const hasBr = /<br\b[^>]*>/i.test(html);
  if (!hasBr) return html;

  // Case 1: plain inline HTML with <br/> and no block tags.
  const hasBlockTags = /<(p|ul|ol|h[1-4]|blockquote)\b/i.test(html);
  if (!hasBlockTags) {
    const parts = html
      .split(/<br\b[^>]*>/i)
      .map((part) => part.trim())
      .filter(Boolean);
    if (parts.length <= 1) return html;
    return parts.map((part) => `<p>${part}</p>`).join('');
  }

  // Case 2: a single <p> element containing <br/> line breaks.
  // Split it into separate paragraphs so indentation can be applied per line.
  const $ = cheerio.load(`<div>${html}</div>`, { xmlMode: false });
  const wrapper = $('div')[0]; // first div is our wrapper, before user content
  const children = $(wrapper).children().toArray();
  const isSingleP = children.length === 1 && children[0].name?.toLowerCase() === 'p';
  if (!isSingleP) return html;

  const pEl = children[0];
  const pStyle = $(pEl).attr('style') || '';
  const pClass = $(pEl).attr('class') || '';
  const htmlParts = $(pEl)
    .html()
    .split(/<br\b[^>]*>/i)
    .map((part) => part.trim())
    .filter(Boolean);

  if (htmlParts.length <= 1) return html;

  const attrParts = [
    pClass ? `class="${pClass}"` : '',
    pStyle ? `style="${pStyle}"` : '',
  ].filter(Boolean);
  const attrs = attrParts.length ? ` ${attrParts.join(' ')}` : '';

  return htmlParts.map((part) => `<p${attrs}>${part}</p>`).join('');
}

module.exports = {
  CORE_VALUES_INDENT,
  LETTERED_ITEM_RE,
  transformCoreValuesHtml,
  getCoreValuesParagraphPPr,
};
