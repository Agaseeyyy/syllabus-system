"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { extractKohaRecordMetadata, createKohaMetadataSnapshot, isCurrentKohaMetadataSnapshot } = require("../src/modules/book-lookup/utils/koha-record-metadata");

test("Koha metadata requires exact record, title and unambiguous ISBN", () => {
  const url = "https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=31383";
  const identity = { biblionumber: "31383", title: "Example book", isbn: "978-0-123456-78-9" };
  const html = '<main><div id="catalogue_detail_biblio" data-biblionumber="31383"><h1 property="name">Example book / <span class="title_resp_stmt">An author</span></h1><span property="isbn">9780123456789</span></div><div id="bibliodescriptions"><p class="marcnote marcnote-505">Word -- Excel.</p></div></main>';
  assert.deepEqual(extractKohaRecordMetadata(html, url, identity), { biblionumber: "31383", isbn: "9780123456789", contents: ["Word -- Excel."] });
  assert.equal(extractKohaRecordMetadata(html, url.replace("31383", "31384"), identity), null);
  assert.equal(extractKohaRecordMetadata(html, url.replace("library.cspc.edu.ph", "evil.test"), identity), null);
  assert.equal(extractKohaRecordMetadata(html.replace('data-biblionumber="31383"', 'data-biblionumber="31384"'), url, identity), null);
  assert.equal(extractKohaRecordMetadata(html, url, { ...identity, title: "Other book" }), null);
  assert.equal(extractKohaRecordMetadata(html.replace('</h1>', '</h1><span property="isbn">9780000000000</span>'), url, identity), null);
  assert.equal(extractKohaRecordMetadata(html + html, url, identity), null);
});

test("snapshot rejects catalog changes, identity conflicts, tampering and expiration", () => {
  const url = "https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=31383";
  const identity = { biblionumber: "31383", title: "Example book", isbn: "9780123456789" };
  const html = '<main><div id="catalogue_detail_biblio" data-biblionumber="31383"><h1 property="name">Example book</h1><span property="isbn">9780123456789</span></div><div id="bibliodescriptions"><p class="marcnote-505">Word -- Excel.</p></div></main>';
  const records = [{ id: "a", title: "Example book", isbn13: identity.isbn, sourceUrls: [url], description: "index" }, { id: "b", title: "Example book /", sourceUrls: [url], description: "contents" }];
  const create = after => createKohaMetadataSnapshot(html, url, identity, records, after, 1000);
  const snapshot = create([...records].reverse());
  assert.ok(snapshot);
  assert.equal(isCurrentKohaMetadataSnapshot(snapshot, records, 1050, 100), true);
  assert.equal(isCurrentKohaMetadataSnapshot(snapshot, records, 1101, 100), false);
  assert.equal(isCurrentKohaMetadataSnapshot({ ...snapshot, contents: ["altered"] }, records, 1050, 100), false);
  assert.equal(create([{ ...records[0], description: "changed" }, records[1]]), null);
  assert.equal(isCurrentKohaMetadataSnapshot(snapshot, [records[0]], 1050, 100), false);
  const conflict = [records[0], { ...records[1], isbn13: "9780000000000" }];
  assert.equal(createKohaMetadataSnapshot(html, url, identity, conflict, conflict, 1000), null);
  const missingUrl = [records[0], { ...records[1], sourceUrls: [] }];
  assert.equal(createKohaMetadataSnapshot(html, url, identity, missingUrl, missingUrl, 1000), null);
});
