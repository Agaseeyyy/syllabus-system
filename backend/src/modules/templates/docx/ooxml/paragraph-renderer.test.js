const test = require('node:test');
const assert = require('node:assert/strict');
const cheerio = require('cheerio');

const { paragraphToOoxml } = require('./paragraph-renderer');

function loadFirst(html, selector) {
  const $ = cheerio.load(`<div>${html}</div>`);
  return { $, el: $(selector)[0] };
}

test('paragraphToOoxml wraps plain <p> text in <w:p> with a run', () => {
  const { $, el } = loadFirst('<p>Hello world</p>', 'p');
  const result = paragraphToOoxml($, el);
  assert.match(result, /^<w:p>/);
  assert.match(result, /<w:r><w:t xml:space="preserve">Hello world<\/w:t><\/w:r>/);
  assert.match(result, /<\/w:p>$/);
  // No <w:pPr> when no style or indent.
  assert.equal(result.includes('<w:pPr>'), false);
});

test('paragraphToOoxml includes pStyle fragment when a style is supplied', () => {
  const { $, el } = loadFirst('<p>Heading text</p>', 'p');
  const result = paragraphToOoxml($, el, 'Heading1');
  assert.match(result, /<w:pPr>/);
  assert.match(result, /<w:pStyle w:val="Heading1"\/>/);
  assert.match(result, /<w:t xml:space="preserve">Heading text<\/w:t>/);
});

test('paragraphToOoxml produces multiple runs for inline formatting', () => {
  const { $, el } = loadFirst('<p>Plain <b>bold</b> and <i>italic</i> end</p>', 'p');
  const result = paragraphToOoxml($, el);
  // bold run has <w:b/>
  assert.match(result, /<w:r><w:rPr><w:b\/><\/w:rPr><w:t[^>]*>bold<\/w:t><\/w:r>/);
  // italic run has <w:i/>
  assert.match(result, /<w:r><w:rPr><w:i\/><\/w:rPr><w:t[^>]*>italic<\/w:t><\/w:r>/);
});

test('paragraphToOoxml includes <w:ind> for inline style indentation', () => {
  const { $, el } = loadFirst(
    '<p style="padding-left: 20px">Indented paragraph</p>',
    'p'
  );
  const result = paragraphToOoxml($, el);
  assert.match(result, /<w:pPr>/);
  assert.match(result, /<w:ind w:left="300"\/>/); // 20px * 15 = 300 twips
});

test('paragraphToOoxml combines pStyle with indent from inline style', () => {
  const { $, el } = loadFirst(
    '<p style="margin-left: 10px">Heading indented</p>',
    'p'
  );
  const result = paragraphToOoxml($, el, 'Heading2');
  assert.match(result, /<w:pStyle w:val="Heading2"\/>/);
  assert.match(result, /<w:ind w:left="150"\/>/); // 10px * 15 = 150 twips
});

test('paragraphToOoxml merges duplicate <w:ind> from inline style and extraPPr, keeping the larger', () => {
  const { $, el } = loadFirst(
    '<p style="padding-left: 20px">Some text</p>',
    'p'
  );
  const extraPPr = '<w:ind w:left="500"/>';
  const result = paragraphToOoxml($, el, null, extraPPr);
  // Only a single <w:ind> should be present.
  const indMatches = result.match(/<w:ind\b[^>]*\/>/g) || [];
  assert.equal(indMatches.length, 1);
  // The larger value (500) wins.
  assert.match(result, /<w:ind w:left="500"\/>/);
});

test('paragraphToOoxml merges duplicate <w:ind> when inline style is larger than extraPPr', () => {
  const { $, el } = loadFirst(
    '<p style="padding-left: 40px">Some text</p>',
    'p'
  );
  const extraPPr = '<w:ind w:left="200"/>';
  const result = paragraphToOoxml($, el, null, extraPPr);
  const indMatches = result.match(/<w:ind\b[^>]*\/>/g) || [];
  assert.equal(indMatches.length, 1);
  // 40px * 15 = 600 twips, larger than 200.
  assert.match(result, /<w:ind w:left="600"\/>/);
});

test('paragraphToOoxml omits <w:pPr> entirely when no style or indent is present', () => {
  const { $, el } = loadFirst('<p>Plain</p>', 'p');
  const result = paragraphToOoxml($, el);
  assert.equal(result.includes('<w:pPr>'), false);
});
