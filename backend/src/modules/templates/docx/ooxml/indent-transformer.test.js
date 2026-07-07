const test = require('node:test');
const assert = require('node:assert/strict');

const { styleValueToTwips } = require('./indent-transformer');

test('styleValueToTwips converts px values (1px = 15 twips)', () => {
  assert.equal(styleValueToTwips('0px'), 0);
  assert.equal(styleValueToTwips('1px'), 15);
  assert.equal(styleValueToTwips('20px'), 300);
  // fractional pixels should round to nearest
  assert.equal(styleValueToTwips('10.5px'), Math.round(10.5 * 15));
});

test('styleValueToTwips defaults to px when unit is omitted', () => {
  assert.equal(styleValueToTwips('20'), 300);
});

test('styleValueToTwips converts em values (1em = 240 twips)', () => {
  assert.equal(styleValueToTwips('1em'), 240);
  assert.equal(styleValueToTwips('2em'), 480);
  assert.equal(styleValueToTwips('0.5em'), 120);
});

test('styleValueToTwips converts rem values (1rem = 240 twips)', () => {
  assert.equal(styleValueToTwips('1rem'), 240);
  assert.equal(styleValueToTwips('3rem'), 720);
});

test('styleValueToTwips converts pt values (1pt = 20 twips)', () => {
  assert.equal(styleValueToTwips('1pt'), 20);
  assert.equal(styleValueToTwips('12pt'), 240);
});

test('styleValueToTwips is case-insensitive for units', () => {
  assert.equal(styleValueToTwips('1PX'), 15);
  assert.equal(styleValueToTwips('1EM'), 240);
  assert.equal(styleValueToTwips('1PT'), 20);
});

test('styleValueToTwips tolerates surrounding whitespace', () => {
  assert.equal(styleValueToTwips('  20px  '), 300);
});

test('styleValueToTwips returns null for invalid inputs', () => {
  assert.equal(styleValueToTwips(null), null);
  assert.equal(styleValueToTwips(undefined), null);
  assert.equal(styleValueToTwips(''), null);
  assert.equal(styleValueToTwips('   '), null);
  assert.equal(styleValueToTwips('abc'), null);
  assert.equal(styleValueToTwips('20%'), null);
  assert.equal(styleValueToTwips('px20'), null);
  assert.equal(styleValueToTwips({}), null);
});

test('styleValueToTwips returns null for unsupported units', () => {
  // cm is a valid CSS unit but not supported by this transformer
  assert.equal(styleValueToTwips('2cm'), null);
});
