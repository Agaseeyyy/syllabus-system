const test = require('node:test');
const assert = require('node:assert/strict');
const cheerio = require('cheerio');

const {
  CORE_VALUES_INDENT,
  LETTERED_ITEM_RE,
  transformCoreValuesHtml,
  getCoreValuesParagraphPPr,
} = require('./core-values-transformer');

test('LETTERED_ITEM_RE matches a single letter followed by a dash and content', () => {
  assert.ok(LETTERED_ITEM_RE.test('C - Creativity'));
  assert.ok(LETTERED_ITEM_RE.test('C – Creativity'));
  assert.ok(LETTERED_ITEM_RE.test('C — Creativity'));
  assert.ok(LETTERED_ITEM_RE.test('  A - Accountability'));
});

test('LETTERED_ITEM_RE does not match multi-letter or non-letter prefixes', () => {
  assert.equal(LETTERED_ITEM_RE.test('Creativity'), false);
  assert.equal(LETTERED_ITEM_RE.test('- Creativity'), false);
  assert.equal(LETTERED_ITEM_RE.test('CC - Combined'), false);
  assert.equal(LETTERED_ITEM_RE.test(''), false);
});

test('transformCoreValuesHtml returns input unchanged when there is no <br/>', () => {
  const html = '<p>Intro paragraph</p>';
  assert.equal(transformCoreValuesHtml(html), html);
});

test('transformCoreValuesHtml returns input unchanged for empty / nullish input', () => {
  assert.equal(transformCoreValuesHtml(''), '');
  assert.equal(transformCoreValuesHtml(null), null);
  assert.equal(transformCoreValuesHtml(undefined), undefined);
});

test('transformCoreValuesHtml splits plain <br/>-separated text into multiple <p>', () => {
  const html = 'Intro<br/>C – Creativity<br/>E – Excellence';
  const result = transformCoreValuesHtml(html);
  assert.equal(result, '<p>Intro</p><p>C – Creativity</p><p>E – Excellence</p>');
});

test('transformCoreValuesHtml splits single <p> with <br/> children into multiple <p>', () => {
  const html = '<p>Intro<br/>C – Creativity<br/>E – Excellence</p>';
  const result = transformCoreValuesHtml(html);
  assert.equal(
    result,
    '<p>Intro</p><p>C – Creativity</p><p>E – Excellence</p>'
  );
});

test('transformCoreValuesHtml preserves class/style on a single <p> when splitting', () => {
  const html = '<p class="cares" style="margin-left: 10px">A - One<br/>B - Two</p>';
  const result = transformCoreValuesHtml(html);
  assert.match(result, /class="cares"/);
  assert.match(result, /style="margin-left: 10px"/);
  assert.match(result, /<p[^>]*>A - One<\/p>/);
  assert.match(result, /<p[^>]*>B - Two<\/p>/);
});

test('transformCoreValuesHtml leaves structured HTML (multiple blocks) untouched', () => {
  const html = '<p>Intro</p><ul><li>One</li><li>Two</li></ul>';
  assert.equal(transformCoreValuesHtml(html), html);
});

test('transformCoreValuesHtml returns input when only one part remains after split', () => {
  const html = '<br/>';
  assert.equal(transformCoreValuesHtml(html), html);
});

test('getCoreValuesParagraphPPr returns indent for letter lines without existing style', () => {
  const $ = cheerio.load('<p>C – Creativity</p>');
  const pEl = $('p')[0];
  assert.equal(getCoreValuesParagraphPPr($, pEl), CORE_VALUES_INDENT);
});

test('getCoreValuesParagraphPPr returns empty string for non-letter lines', () => {
  const $ = cheerio.load('<p>Just a paragraph</p>');
  const pEl = $('p')[0];
  assert.equal(getCoreValuesParagraphPPr($, pEl), '');
});

test('getCoreValuesParagraphPPr does not indent paragraphs that already have indent style', () => {
  const $ = cheerio.load('<p style="padding-left: 20px">C – Creativity</p>');
  const pEl = $('p')[0];
  assert.equal(getCoreValuesParagraphPPr($, pEl), '');

  const $$ = cheerio.load('<p style="margin-left: 15px">C – Creativity</p>');
  const pEl2 = $$('p')[0];
  assert.equal(getCoreValuesParagraphPPr($$, pEl2), '');

  const $$$ = cheerio.load('<p style="text-indent: 10px">C – Creativity</p>');
  const pEl3 = $$$('p')[0];
  assert.equal(getCoreValuesParagraphPPr($$$, pEl3), '');
});
