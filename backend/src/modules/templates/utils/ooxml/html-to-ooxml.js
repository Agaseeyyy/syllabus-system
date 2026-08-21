const cheerio = require('cheerio');

const { escXml } = require('./xml-escape');
const { inlineNodesToOoxml } = require('./inline-renderer');
const { paragraphToOoxml } = require('./paragraph-renderer');
const { bulletItemToOoxml, numberedItemToOoxml } = require('./list-renderer');
const { tableToOoxml } = require('./table-renderer');
const { getTransformersForField } = require('./field-transformer-registry');
const { BLOCK_TAGS } = require("../constants");

// Converts an HTML string into an easy-template-x rawXml object.
//
// Two modes depending on content:
//   - Pure inline / single <p>  → replaceParagraph: false (keeps "Label: " prefix text)
//   - Multi-block (lists, headings, multiple <p>) → replaceParagraph: true
//
// Field-specific behaviour is delegated to transformers registered in
// field-transformer-registry.js. Each transformer may provide:
//   - beforeHtmlToOoxml(html) — runs before parsing
//   - paragraphPPr($, el)     — runs per <p> to contribute <w:pPr> fragments
function applyBeforeHtmlTransformers(fieldName, html) {
  const transformers = getTransformersForField(fieldName);
  return transformers.reduce(
    (acc, t) => (typeof t.beforeHtmlToOoxml === 'function' ? t.beforeHtmlToOoxml(acc) : acc),
    html
  );
}

function collectParagraphPPr(fieldName, $, el) {
  const transformers = getTransformersForField(fieldName);
  return transformers
    .map((t) => (typeof t.paragraphPPr === 'function' ? t.paragraphPPr($, el) : ''))
    .filter(Boolean)
    .join('');
}

function htmlToRawXml(html, options = {}) {
  const fieldName = options.fieldName;
  const rawHtml = applyBeforeHtmlTransformers(fieldName, html);
  const $ = cheerio.load(`<div>${rawHtml}</div>`, { xmlMode: false });
  const divEl = $('div')[0];
  const children = $(divEl).children().toArray();

  // No block elements — return raw runs. The RichTextRunsPlugin replaces the
  // containing <w:r> run, preserving the host paragraph's pPr (numbering,
  // indentation, table-cell context) while avoiding nested runs.
  const hasBlockElements = children.some((el) => {
    const tag = el.name?.toLowerCase();
    if (BLOCK_TAGS.has(tag)) return true;
    // Tiptap wraps tables in a <div class="tableWrapper"> container.
    if (tag === "div" && $("table", el).length > 0) return true;
    return false;
  });
  if (!hasBlockElements) {
    const runs = inlineNodesToOoxml($, divEl);
    return { _type: 'richTextRuns', xml: runs.join('') };
  }

  // Single <p> — same run-replacement strategy.
  const isSingleParagraph = children.length === 1 && children[0].name?.toLowerCase() === 'p';
  if (isSingleParagraph) {
    const runs = inlineNodesToOoxml($, children[0]);
    return { _type: 'richTextRuns', xml: runs.join('') };
  }

  // Single list with a single <li> (e.g. <ol><li>...</li></ol> or <ul><li>...</li></ul>):
  // When inside a single-item list or when wrapped by Tiptap/extractHtml, unwrapping the single <li>
  // avoids creating a whole new paragraph with duplicate numbering when inserted into a host list item.
  const isSingleListItem =
    children.length === 1 &&
    ['ol', 'ul'].includes(children[0].name?.toLowerCase()) &&
    $('li', children[0]).length === 1;
  if (isSingleListItem) {
    const liEl = $('li', children[0])[0];
    const runs = inlineNodesToOoxml($, liEl);
    return { _type: 'richTextRuns', xml: runs.join('') };
  }

  // Multi-block — build full <w:p> nodes and replace the containing paragraph
  const xmlParts = [];
  children.forEach((el) => {
    const tag = el.name?.toLowerCase();

    if (tag === 'p') {
      xmlParts.push(paragraphToOoxml($, el, null, collectParagraphPPr(fieldName, $, el)));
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

    } else if (tag === 'table') {
      xmlParts.push(tableToOoxml($, el));

    } else if (tag === 'div') {
      // Tiptap wraps tables in a <div class="tableWrapper"> container.
      if ($('table', el).length > 0) {
        $('table', el).each((_, tableEl) => {
          xmlParts.push(tableToOoxml($, tableEl));
        });
      } else {
        const text = $(el).text();
        if (text.trim()) {
          xmlParts.push(`<w:p><w:r><w:t>${escXml(text)}</w:t></w:r></w:p>`);
        }
      }

    } else {
      const text = $(el).text();
      if (text.trim()) {
        xmlParts.push(`<w:p><w:r><w:t>${escXml(text)}</w:t></w:r></w:p>`);
      }
    }
  });

  return { _type: 'richTextRuns', xml: xmlParts };
}

// Returns true if the string has any HTML tags in it
function isHtml(str) {
  return typeof str === 'string' && /<[a-z][\s\S]*>/i.test(str);
}

// Converts a plain newline-separated string into a minimal HTML string where
// each line is separated by `<br/>`. Used for fields like `core_values` that
// accept either plain text or full HTML.
function plainTextToCoreValuesHtml(text) {
  if (!text) return text;
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .join('<br/>');
}

// Walks the whole data object and converts any HTML string values to rawXml objects.
// Non-HTML strings and everything else pass through unchanged.
function processRichTextFields(data) {
  if (!data || typeof data !== 'object') return data;
  if (Array.isArray(data)) return data.map(processRichTextFields);

  const processed = {};
  for (const [key, value] of Object.entries(data)) {
    if (typeof value === 'string') {
      const html = key === 'core_values' && !isHtml(value)
        ? plainTextToCoreValuesHtml(value)
        : value;
      processed[key] = isHtml(html)
        ? htmlToRawXml(html, { fieldName: key })
        : value;
    } else if (value !== null && typeof value === 'object') {
      processed[key] = processRichTextFields(value);
    } else {
      processed[key] = value;
    }
  }
  return processed;
}

module.exports = { htmlToRawXml, processRichTextFields, isHtml };
