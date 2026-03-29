const cheerio = require('cheerio');

// Returns true if the string has any HTML tags in it
function isHtml(str) {
  return typeof str === 'string' && /<[a-z][\s\S]*>/i.test(str);
}

// Converts the inline children of an element into OOXML <w:r> runs.
// Recurses into nested tags to combine formatting (e.g. <i><b> → bold + italic).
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

      // Build up the rPr for this tag and merge with whatever was inherited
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

// Wraps an element's runs in a <w:p>. Pass a Word style name to apply it (e.g. "Heading1").
function paragraphToOoxml($, el, pStyle = null) {
  const runs = inlineNodesToOoxml($, el);
  const pPr = pStyle ? `<w:pPr><w:pStyle w:val="${pStyle}"/></w:pPr>` : '';
  return `<w:p>${pPr}${runs.join('')}</w:p>`;
}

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

const BLOCK_TAGS = new Set(['p', 'ul', 'ol', 'h1', 'h2', 'h3', 'h4', 'blockquote']);

// Converts an HTML string into an easy-template-x rawXml object.
//
// Two modes depending on content:
//   - Pure inline / single <p>  → replaceParagraph: false (keeps "Label: " prefix text)
//   - Multi-block (lists, headings, multiple <p>) → replaceParagraph: true
function htmlToRawXml(html) {
  const $ = cheerio.load(`<div>${html}</div>`, { xmlMode: false });
  const divEl = $('div')[0];
  const children = $('div').children().toArray();

  // No block elements — treat everything as inline runs so bare text nodes aren't lost
  const hasBlockElements = children.some((el) => BLOCK_TAGS.has(el.name?.toLowerCase()));
  if (!hasBlockElements) {
    const runs = inlineNodesToOoxml($, divEl);
    return { _type: 'rawXml', xml: runs.join(''), replaceParagraph: false };
  }

  // Single <p> — inject runs only, preserving any surrounding paragraph text
  const isSingleParagraph = children.length === 1 && children[0].name?.toLowerCase() === 'p';
  if (isSingleParagraph) {
    const runs = inlineNodesToOoxml($, children[0]);
    return { _type: 'rawXml', xml: runs.join(''), replaceParagraph: false };
  }

  // Multi-block — build full <w:p> nodes and replace the containing paragraph
  const xmlParts = [];
  children.forEach((el) => {
    const tag = el.name?.toLowerCase();

    if (tag === 'p') {
      xmlParts.push(paragraphToOoxml($, el));
    } else if (tag === 'ul') {
      $('li', el).each((_, li) => {
        xmlParts.push(bulletItemToOoxml($, li));
      });

    } else if (tag === 'ol') {
      $('li', el).each((i, li) => {
        xmlParts.push(numberedItemToOoxml($, li, i + 1));
      });

    } else if (['h1', 'h2', 'h3', 'h4'].includes(tag)) {
      const level = tag.replace('h', '');
      xmlParts.push(paragraphToOoxml($, el, `Heading${level}`));

    } else {
      const text = $(el).text();
      if (text.trim()) {
        xmlParts.push(`<w:p><w:r><w:t>${escXml(text)}</w:t></w:r></w:p>`);
      }
    }
  });

  return { _type: 'rawXml', xml: xmlParts, replaceParagraph: true };
}

// Walks the whole data object and converts any HTML string values to rawXml objects.
// Non-HTML strings and everything else pass through unchanged.
function processRichTextFields(data) {
  if (!data || typeof data !== 'object') return data;
  if (Array.isArray(data)) return data.map(processRichTextFields);

  const processed = {};
  for (const [key, value] of Object.entries(data)) {
    if (typeof value === 'string' && isHtml(value)) {
      processed[key] = htmlToRawXml(value);
    } else if (value !== null && typeof value === 'object') {
      processed[key] = processRichTextFields(value);
    } else {
      processed[key] = value;
    }
  }
  return processed;
}

function escXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

module.exports = { htmlToRawXml, processRichTextFields, isHtml };
