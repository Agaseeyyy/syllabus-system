"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");

test("Koha acquisition rejects redirects, oversized pages and changed catalog records", async () => {
  const path = require.resolve("../src/modules/book-lookup/lib/koha-snapshot");
  const original = Module._load;
  const oldFetch = global.fetch;
  const url = "https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=31383";
  const identity = { biblionumber: "31383", title: "Example book", isbn: "9780123456789" };
  const html = '<main><div id="catalogue_detail_biblio" data-biblionumber="31383"><h1 property="name">Example book</h1><span property="isbn">9780123456789</span></div><div id="bibliodescriptions"><p class="marcnote-505">Word -- Excel.</p></div></main>';
  const book = { id: "book", title: "Example book", isbn13: identity.isbn, sourceUrls: [url] };
  let calls = 0;
  let changed = false;
  let changeAt = 2;
  let redirect = false;
  let body = html;
  Module._load = function(request, parent, ...args) {
    if (parent?.filename === path && request === "../../../shared/lib/db") return { prisma: { $queryRaw: async () => { calls++; return [{ ...book, description: changed && calls >= changeAt ? "changed" : null }]; } } };
    if (parent?.filename === path && request === "../../../shared/lib/db/generated/prisma") return { Prisma: { sql: () => ({}) } };
    return original.call(this, request, parent, ...args);
  };
  let read;
  try { delete require.cache[path]; ({ readKohaContents: read } = require(path)); }
  finally { Module._load = original; delete require.cache[path]; }
  global.fetch = async (_url, options) => {
    assert.equal(options.redirect, "manual");
    const response = new Response(body, { status: redirect ? 302 : 200, headers: { "content-type": "text/html" } });
    Object.defineProperty(response, "url", { value: url });
    return response;
  };
  try {
    assert.deepEqual((await read(identity)).contents, ["Word -- Excel."]);
    calls = 0; changed = true;
    assert.equal(await read(identity), null);
    calls = 0; changeAt = 3;
    assert.equal(await read(identity), null);
    changed = false; redirect = true;
    assert.equal(await read(identity), null);
    redirect = false; body = "x".repeat(1_000_001);
    assert.equal(await read(identity), null);
    assert.equal(await read({ ...identity, biblionumber: "1&other=2" }), null);
  } finally { global.fetch = oldFetch; }
});
