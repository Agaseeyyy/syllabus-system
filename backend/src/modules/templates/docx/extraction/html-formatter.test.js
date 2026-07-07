const test = require('node:test');
const assert = require('node:assert/strict');

const {
  extractHtml,
  extractIndentStyle,
  runsToHtml,
  applyHtmlFormatting,
} = require('./html-formatter');

test('extractHtml returns plain text when no formatting is present', () => {
  const xml =
    '<w:p><w:r><w:t>Just some plain text</w:t></w:r></w:p>';
  assert.equal(extractHtml(xml), 'Just some plain text');
});

test('extractHtml returns wrapped <p> when formatting is present', () => {
  const xml =
    '<w:p><w:r><w:rPr><w:b/></w:rPr><w:t>Bold</w:t></w:r></w:p>';
  const result = extractHtml(xml);
  assert.equal(result, '<p><strong>Bold</strong></p>');
});

test('extractHtml returns multiple paragraphs joined without separators', () => {
  const xml =
    '<w:p><w:r><w:rPr><w:b/></w:rPr><w:t>One</w:t></w:r></w:p>' +
    '<w:p><w:r><w:rPr><w:i/></w:rPr><w:t>Two</w:t></w:r></w:p>';
  const result = extractHtml(xml);
  assert.equal(result, '<p><strong>One</strong></p><p><em>Two</em></p>');
});

test('extractHtml includes padding-left style for indented paragraphs', () => {
  const xml =
    '<w:p><w:pPr><w:ind w:left="300"/></w:pPr>' +
    '<w:r><w:rPr><w:b/></w:rPr><w:t>Indented bold</w:t></w:r></w:p>';
  const result = extractHtml(xml);
  assert.equal(
    result,
    '<p style="padding-left: 20px;"><strong>Indented bold</strong></p>'
  );
});

test('extractHtml returns empty string when no paragraphs are present', () => {
  assert.equal(extractHtml(''), '');
  assert.equal(extractHtml('<w:t>orphan</w:t>'), '');
});

test('extractIndentStyle returns empty string when no <w:ind> is present', () => {
  const xml = '<w:p><w:r><w:t>No indent</w:t></w:r></w:p>';
  assert.equal(extractIndentStyle(xml), '');
});

test('extractIndentStyle converts <w:ind w:left="300"/> to padding-left: 20px', () => {
  const xml =
    '<w:p><w:pPr><w:ind w:left="300"/></w:pPr>' +
    '<w:r><w:t>Indented</w:t></w:r></w:p>';
  assert.equal(extractIndentStyle(xml), 'padding-left: 20px;');
});

test('extractIndentStyle ignores non-positive indents', () => {
  const xml =
    '<w:p><w:pPr><w:ind w:left="0"/></w:pPr>' +
    '<w:r><w:t>x</w:t></w:r></w:p>';
  assert.equal(extractIndentStyle(xml), '');
});

test('runsToHtml produces <strong> for <w:b>', () => {
  const xml = '<w:r><w:rPr><w:b/></w:rPr><w:t>bold</w:t></w:r>';
  assert.equal(runsToHtml(xml), '<strong>bold</strong>');
});

test('runsToHtml produces <em> for <w:i>', () => {
  const xml = '<w:r><w:rPr><w:i/></w:rPr><w:t>italic</w:t></w:r>';
  assert.equal(runsToHtml(xml), '<em>italic</em>');
});

test('runsToHtml produces <u> for <w:u>', () => {
  const xml = '<w:r><w:rPr><w:u w:val="single"/></w:rPr><w:t>under</w:t></w:r>';
  assert.equal(runsToHtml(xml), '<u>under</u>');
});

test('runsToHtml produces <s> for <w:strike>', () => {
  const xml = '<w:r><w:rPr><w:strike/></w:rPr><w:t>struck</w:t></w:r>';
  assert.equal(runsToHtml(xml), '<s>struck</s>');
});

test('runsToHtml converts newlines inside <w:t> to <br>', () => {
  const xml = '<w:r><w:t>line1\nline2</w:t></w:r>';
  assert.equal(runsToHtml(xml), 'line1<br>line2');
});

test('applyHtmlFormatting wraps value in <strong> for <w:b>', () => {
  const xml = '<w:r><w:rPr><w:b/></w:rPr><w:t>x</w:t></w:r>';
  assert.equal(applyHtmlFormatting('hello', xml), '<strong>hello</strong>');
});

test('applyHtmlFormatting wraps value in <em> for <w:i>', () => {
  const xml = '<w:r><w:rPr><w:i/></w:rPr><w:t>x</w:t></w:r>';
  assert.equal(applyHtmlFormatting('hello', xml), '<em>hello</em>');
});

test('applyHtmlFormatting wraps value in <u> for <w:u>', () => {
  const xml = '<w:r><w:rPr><w:u w:val="single"/></w:rPr><w:t>x</w:t></w:r>';
  assert.equal(applyHtmlFormatting('hello', xml), '<u>hello</u>');
});

test('applyHtmlFormatting wraps value in <s> for <w:strike>', () => {
  const xml = '<w:r><w:rPr><w:strike/></w:rPr><w:t>x</w:t></w:r>';
  assert.equal(applyHtmlFormatting('hello', xml), '<s>hello</s>');
});

test('applyHtmlFormatting returns value unchanged when no formatting is present', () => {
  const xml = '<w:r><w:t>x</w:t></w:r>';
  assert.equal(applyHtmlFormatting('hello', xml), 'hello');
});
