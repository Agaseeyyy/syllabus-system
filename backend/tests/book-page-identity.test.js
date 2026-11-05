"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { matchPageIdentity } = require("../src/modules/book-lookup/utils/page-identity");

test("page identity requires an unambiguous matching citation ISBN", () => {
  const book = { isbn13: "978-0-123456-78-9" };
  assert.deepEqual(matchPageIdentity('<meta name="citation_isbn" content="9780123456789">', book), { type: "isbn", value: "9780123456789" });
  assert.equal(matchPageIdentity('<p>ISBN 9780123456789</p>', book), null);
  assert.equal(matchPageIdentity('<meta name="citation_isbn" content="9780123456780">', book), null);
  assert.equal(matchPageIdentity('<meta name="citation_isbn" content="9780123456789"><meta name="citation_isbn" content="9780123456780">', book), null);
  assert.equal(matchPageIdentity('<meta name="citation_isbn" content="9780123456789">', {}), null);
  assert.equal(matchPageIdentity('<meta name="citation_isbn" content="9780123456789"><meta name="citation_inbook_title" content="Proceedings">', book), null);
  assert.equal(matchPageIdentity('<meta name="citation_isbn" content="9780123456789"><meta name="citation_conference_title" content="Computing">', book), null);
});
