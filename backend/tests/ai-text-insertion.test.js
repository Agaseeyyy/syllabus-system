const test = require('node:test');
const assert = require('node:assert/strict');
const {parse,render,descendants}=require('../src/modules/ai/generation/operation-document');
const {applyTextOperation}=require('../src/modules/ai/generation/operation-text');
test('paragraph insertion keeps blank-line boundaries',()=>{
 const root=parse('<p>Retain.</p>');
 applyTextOperation({kind:'block',node:root.childNodes[0]},{kind:'insert_text',findText:null,position:'after'},'First.\n\nSecond.');
 assert.equal(render(root),'<p>Retain.</p><p>First.</p><p>Second.</p>');
});
test('list item insertion adds a sibling without altering existing content',()=>{
 const root=parse('<ul><li>Retain.</li></ul>');
 applyTextOperation({kind:'list_item',node:descendants(root,'li')[0]},{kind:'insert_text',findText:null,position:'after'},'Added.');
 assert.equal(render(root),'<ul><li>Retain.</li><li>Added.</li></ul>');
});
test('plain field paragraph insertion uses a paragraph separator',()=>{
 const root=parse('Retain.');
 applyTextOperation({kind:'text',root},{kind:'insert_text',findText:null,position:'after'},'Added.');
 assert.equal(render(root),'Retain.\n\nAdded.');
});
test('multiple inserted list entries remain separate siblings',()=>{
 const root=parse('<ul><li>Retain.</li></ul>');
 applyTextOperation({kind:'list_item',node:descendants(root,'li')[0]},{kind:'insert_text',findText:null,position:'after'},'First citation.\n\nSecond citation.');
 assert.equal(render(root),'<ul><li>Retain.</li><li>First citation.</li><li>Second citation.</li></ul>');
});
test('adding existing inline marks is idempotent',()=>{
 const html='<p>Research <strong>evidence</strong> &amp; <em>practice</em>.</p>';const root=parse(html);
 for(let i=0;i<2;i++)for(const [findText,mark] of [['evidence','bold'],['practice','italic']])applyTextOperation({kind:'block',node:root.childNodes[0]},{kind:'format_text',findText,mark},null);
 assert.equal(render(root),html);
});
test('a replacement across inline runs retains unchanged marked text',()=>{
 const root=parse('<p>Research <strong>evidence</strong> &amp; <em>practice</em>.</p>');
 applyTextOperation({kind:'block',node:root.childNodes[0]},{kind:'replace_text',findText:'Research evidence'},'Computing evidence');
 assert.equal(render(root),'<p>Computing <strong>evidence</strong> &amp; <em>practice</em>.</p>');
});
