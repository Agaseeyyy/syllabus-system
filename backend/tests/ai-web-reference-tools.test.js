const { test, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const { createWebReferenceTools, webReferenceCapability, matchesWebCitation, resolveWebCitation, normalizeWebCitationIdentity, resolveVerifiedWebSource } = require("../src/modules/ai/references/web-reference-tools");

let originalEnvironment;
beforeEach(() => {
  originalEnvironment = Object.fromEntries(["DEEPSEEK_SEARCH_API_KEY", "LLM_API_KEY", "LLM_PROVIDER", "CUSTOM_BASE_URL"].map(key => [key, process.env[key]]));
  process.env.DEEPSEEK_SEARCH_API_KEY = "test-search-key";
});
afterEach(() => {
  for (const [key, value] of Object.entries(originalEnvironment)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

test("web search never reuses a different provider's credential", () => {
  delete process.env.DEEPSEEK_SEARCH_API_KEY;
  process.env.LLM_API_KEY = "other-provider-key";
  process.env.LLM_PROVIDER = "other-provider";
  process.env.CUSTOM_BASE_URL = "https://other-provider.example/v1";
  assert.equal(webReferenceCapability(), false);
  process.env.LLM_PROVIDER = "deepseek";
  process.env.CUSTOM_BASE_URL = "https://api.deepseek.com/v1";
  assert.equal(webReferenceCapability(), true);
});

test("unsafe supplied URLs are rejected without any network requests", async context => {
  let calls = 0;
  context.mock.method(globalThis, "fetch", async () => { calls++; throw new Error("Unexpected network call"); });
  const web = createWebReferenceTools();
  for (const url of ["http://127.0.0.1/", "http://10.0.0.1/", "http://169.254.169.254/", "http://[::1]/", "http://metadata.google.internal/", "https://example.com:8443/", "https://user:password@example.com/", "file:///etc/passwd", "http://2130706433/"]) {
    assert.ok((await web.tools.readReferencePage.execute({ url })).error, url);
  }
  assert.equal(calls, 0);
  assert.equal(web.records.size, 0);
});

test("search results are candidates only; every citation URL must be fetched", async context => {
  const requests = [];
  context.mock.method(globalThis, "fetch", async (url, init) => {
    requests.push({ url, body: JSON.parse(init.body), redirect: init.redirect });
    return Response.json(url.endsWith("/search")
      ? { results: [{ title: "Example docs", url: "https://example.com/docs", summary: "A search summary.", content: "" }] }
      : { title: "Example docs", content: "# Example docs\nOfficial product documentation and installation instructions." });
  });
  const web = createWebReferenceTools();
  const search = await web.tools.searchReferenceWeb.execute({ query: "example docs" });
  assert.equal(search.results[0].verifiedSource, undefined, "search results carry no verified source");
  assert.equal(web.records.size, 0);
  assert.deepEqual(await web.tools.searchReferenceWeb.execute({ query: "example docs" }), search);
  const page = await web.tools.readReferencePage.execute({ url: search.results[0].url });
  assert.equal(page.kind, "web");
  assert.match(page.refId, /^W[a-f0-9]{64}$/u);
  assert.equal(web.records.size, 1);
  assert.deepEqual(await web.tools.readReferencePage.execute({ url: page.url }), page);
  assert.deepEqual(requests.map(request => request.url), ["https://api.deepseek.com/v1/tools/search", "https://api.deepseek.com/v1/tools/fetch"]);
  assert.ok(requests.every(request => request.redirect === "error"));
});

test("readable search content is NOT reused; readReferencePage performs the fetch", async context => {
  const requests = [];
  context.mock.method(globalThis, "fetch", async (url, init) => {
    requests.push({ url, body: JSON.parse(init.body) });
    return Response.json(url.endsWith("/search")
      ? { results: [{ title: "Product docs", url: "https://example.com/docs", content: "# Product docs\nInstallation instructions." }] }
      : { title: "Product docs", content: "# Product docs\nInstallation instructions." });
  });
  const web = createWebReferenceTools();
  const result = await web.tools.searchReferenceWeb.execute({ query: "product documentation" });
  assert.equal(result.results[0].verifiedSource, undefined);
  assert.equal(web.records.size, 0, "search content never creates a verified record");
  const page = await web.tools.readReferencePage.execute({ url: result.results[0].url });
  assert.equal(page.title, "Product docs");
  assert.equal(web.records.size, 1);
  assert.deepEqual(requests.map(request => request.url),
    ["https://api.deepseek.com/v1/tools/search", "https://api.deepseek.com/v1/tools/fetch"]);
});

test("a 404 from the fetch endpoint returns an error and records nothing", async context => {
  context.mock.method(globalThis, "fetch", async url => url.endsWith("/search")
    ? Response.json({ results: [{ title: "Dead PNA", url: "https://www.pna.gov.ph/index.php/articles/1284624", content: "Cached AI guidelines summary." }] })
    : new Response("", { status: 404 }));
  const web = createWebReferenceTools();
  const search = await web.tools.searchReferenceWeb.execute({ query: "CHED responsible AI" });
  assert.equal(search.results[0].verifiedSource, undefined);
  assert.equal(web.records.size, 0);
  const result = await web.tools.readReferencePage.execute({ url: search.results[0].url });
  assert.match(result.error, /could not read this page/u);
  assert.equal(web.records.size, 0);
  assert.match(web.lastError, /could not read this page/u);
});

test("provider rejection is explicit and never produces verified evidence", async context => {
  context.mock.method(globalThis, "fetch", async () => new Response("", { status: 402 }));
  const web = createWebReferenceTools();
  const result = await web.tools.readReferencePage.execute({ url: "https://example.com/docs" });
  assert.match(result.error, /balance is insufficient/u);
  assert.equal(web.records.size, 0);
  assert.match(web.lastError, /balance is insufficient/u);
});

test("early search candidates cannot exhaust later requested page reads", async context => {
  context.mock.method(globalThis, "fetch", async (url, init) => {
    const input = JSON.parse(init.body);
    return Response.json(url.endsWith("/search")
      ? { results: Array.from({ length: 5 }, (_, index) => ({ title: `Candidate ${input.query} ${index}`, url: `https://example.com/${input.query}/${index}`, content: "Readable candidate content." })) }
      : { title: "Requested documentation", content: "Official documentation for the requested product." });
  });
  const web = createWebReferenceTools();
  for (const query of ["first", "second", "third"]) await web.tools.searchReferenceWeb.execute({ query });
  assert.equal(web.records.size, 0, "searches never record verified sources");
  const page = await web.tools.readReferencePage.execute({ url: "https://example.com/requested" });
  assert.equal(page.title, "Requested documentation");
  assert.equal(web.records.size, 1);
});

test("web citation formatting preserves its evidence title and URL without invented metadata", () => {
  const record = { title: "Product documentation", url: "https://example.com/docs" };
  assert.equal(matchesWebCitation("Product documentation. (n.d.). https://example.com/docs", record), true);
  assert.equal(matchesWebCitation("Product documentation. 2026. https://example.com/docs", record), false);
  assert.equal(matchesWebCitation("Invented, A. Product documentation. (n.d.). https://example.com/docs", record), false);
  assert.equal(matchesWebCitation("Product documentation. (n.d.). https://example.com/other", record), false);
  assert.equal(matchesWebCitation("A trustworthy scholarly database. https://example.com/docs", record), false);
});

test("displayed service names must be contiguous phrases in retrieved evidence", () => {
  const record = { title: "About ACM DL", url: "https://dl.acm.org/about",
    content: "The ACM Digital Library provides access to computing research. Copyright 2026." };
  assert.equal(matchesWebCitation("ACM Digital Library. https://dl.acm.org/about", record), true);
  assert.equal(matchesWebCitation("ACM Digital Library. (n.d.). https://dl.acm.org/about", record), true);
  assert.equal(matchesWebCitation("The world's best scholarly database. https://dl.acm.org/about", record), false);
  assert.equal(matchesWebCitation("ACM Digital Library. (2026). https://dl.acm.org/about", record), false);
  assert.equal(matchesWebCitation("ACM Digital Library. https://dl.acm.org/about", { ...record, content: "ACM provides research tools. Digital collections are available in this Library." }), false);
});

test("the selected verified record supplies the URL even when model prose guesses a homepage", () => {
  const record = { title: "About ACM DL", url: "https://dl.acm.org/about", content: "The ACM Digital Library provides computing research." };
  assert.equal(resolveWebCitation("ACM Digital Library. https://dl.acm.org/", record), "ACM Digital Library. https://dl.acm.org/about");
  assert.equal(resolveWebCitation("ACM Digital Library.", record), "ACM Digital Library. https://dl.acm.org/about");
  assert.equal(resolveWebCitation("Invented Database. https://dl.acm.org/", record), null);
  assert.equal(resolveWebCitation("ACM Digital Library. https://dl.acm.org/ https://example.com/", record), null);
});

test("selecting a homepage requires a separately retrieved homepage record", async context => {
  const requests = [];
  context.mock.method(globalThis, "fetch", async (url, init) => {
    requests.push(JSON.parse(init.body).url);
    return Response.json({ title: "ACM Digital Library", content: "The ACM Digital Library provides computing research." });
  });
  const web = createWebReferenceTools();
  const about = await web.tools.readReferencePage.execute({ url: "https://dl.acm.org/about" });
  const home = await web.tools.readReferencePage.execute({ url: "https://dl.acm.org/" });
  assert.notEqual(about.refId, home.refId);
  assert.equal(resolveWebCitation("ACM Digital Library.", home), "ACM Digital Library. https://dl.acm.org/");
  assert.deepEqual(requests, ["https://dl.acm.org/about", "https://dl.acm.org/"]);
});

// §106 — inline marks around a verified web page title are presentation, not
// identity. The exact R3 line is reproduced here; the catalog <em> golden pair
// lives in ai-citation-selection-refusals.test.js and must stay byte-exact.
const CHED_URL = "http://ched.gov.ph/gender%2Dand%2Ddevelopment";
const CHED_TITLE = "Commission on Higher Education";
const chedRecord = { kind: "web", title: CHED_TITLE, url: CHED_URL,
  content: "The Commission on Higher Education governs higher education in the Philippines." };
const { createHash } = require("node:crypto");
const verifiedChed = { ...chedRecord,
  refId: `W${createHash("sha256").update(CHED_URL).digest("hex")}`,
  contentHash: createHash("sha256").update(chedRecord.content).digest("hex"),
  retrievedAt: "2026-11-24T15:03:09.031Z" };
const CHED_PLAIN = `${CHED_TITLE} (n.d.). ${CHED_URL}`;
const CHED_MARKED = `<em>${CHED_TITLE}</em> (n.d.). ${CHED_URL}`;

test("§106 a marked-up web line resolves to the same verified W-record identity as the plain line", () => {
  const evidence = [{ ...verifiedChed, renderedCitation: CHED_PLAIN }];
  assert.equal(normalizeWebCitationIdentity(CHED_MARKED), normalizeWebCitationIdentity(CHED_PLAIN));
  // This is the exact finalizer call: both lines resolve to the same W record.
  assert.equal(resolveVerifiedWebSource(CHED_MARKED, evidence)?.refId, verifiedChed.refId);
  assert.equal(resolveVerifiedWebSource(CHED_PLAIN, evidence)?.refId, verifiedChed.refId);
  assert.equal(matchesWebCitation(CHED_MARKED, verifiedChed), true);
  // A different page is never borrowed just because its title markup matches.
  assert.equal(resolveVerifiedWebSource(CHED_MARKED, [{ ...evidence[0], url: "https://other.example/page" }]), null);
  // The accepted line stays verbatim: only identity resolution strips marks.
  assert.equal(resolveWebCitation(CHED_MARKED, verifiedChed), CHED_MARKED);
  assert.equal(resolveWebCitation(CHED_PLAIN, verifiedChed), CHED_PLAIN);
});

test("§106 multiple inline marks and HTML entities normalize to the plain web identity", () => {
  const marked = "<em>Commission</em> on <strong>Higher</strong> <i>Education</i> &amp; Research (n.d.). https://example.org/page";
  const plain = "Commission on Higher Education & Research (n.d.). https://example.org/page";
  assert.equal(normalizeWebCitationIdentity(marked), normalizeWebCitationIdentity(plain));
  assert.equal(matchesWebCitation(marked, { title: "Commission on Higher Education & Research", url: "https://example.org/page",
    content: "The Commission on Higher Education & Research publishes this page." }), true);
  // Entity variants of the same URL compare equal too.
  assert.equal(normalizeWebCitationIdentity("<u>Title &amp; Docs</u>. https://example.org/?a=1&amp;b=2"),
    normalizeWebCitationIdentity("Title & Docs. https://example.org/?a=1&b=2"));
  // Whitespace runs collapse; a stray space is not a new identity.
  assert.equal(normalizeWebCitationIdentity("  <s>Title</s>   (n.d.).  https://example.org/page  "),
    normalizeWebCitationIdentity("Title (n.d.). https://example.org/page"));
});

test("§106 the web normalizer never touches catalog identity text", () => {
  // Catalog APA titles legitimately carry <em>; the catalog matcher uses the
  // raw bytes. This helper is web-only and must not be applied to catalog lines.
  const catalogRaw = "Russ-Eft, Darlene F, Sleezer, Catherine M. 2020. <em>Case studies in needs assessment</em>. SAGE. https://library.example.org/?biblionumber=11734.";
  assert.notEqual(normalizeWebCitationIdentity(catalogRaw), catalogRaw, "the helper does strip <em> — callers must keep it web-only");
  assert.equal(normalizeWebCitationIdentity(catalogRaw).includes("<em>"), false);
});

test("a verified publisher prefix or subtitle is normalized to the verified title", () => {
  const record = { title: "CHED sets guidelines for responsible AI use", url: "https://pna.gov.ph/article",
    content: "The Commission on Higher Education (CHED) issued the guidelines." };
  assert.equal(resolveWebCitation("Commission on Higher Education. (n.d.). CHED sets guidelines for responsible AI use. https://pna.gov.ph/article", record),
    "CHED sets guidelines for responsible AI use. (n.d.). https://pna.gov.ph/article");
  assert.equal(resolveWebCitation("CHED sets guidelines for responsible AI use: a subtitle. (n.d.). https://pna.gov.ph/article", record),
    "CHED sets guidelines for responsible AI use. (n.d.). https://pna.gov.ph/article");
  assert.equal(resolveWebCitation("Invented, A. (n.d.). CHED sets guidelines for responsible AI use. https://pna.gov.ph/article", record), null);
});

test("a section-title record keeps only the document name the page verifies", () => {
  const record = { title: "Section 7: Policy Formation", url: "https://ched.gov.ph/cmo01.pdf",
    content: "Section 7: Policy Formation. CHED Memorandum Order gender and development policy." };
  const cited = "Commission on Higher Education. (n.d.). CHED MEMORANDUM ORDER No. 01 Series of 2015: Establishing the policies and guidelines on gender and development. https://ched.gov.ph/cmo01.pdf";
  assert.equal(resolveWebCitation(cited, record), "CHED MEMORANDUM ORDER. (n.d.). https://ched.gov.ph/cmo01.pdf");
});

test("a fetched title repeated around a dash is reduced to one segment; genuine subtitles stay", async context => {
  const requests = [];
  context.mock.method(globalThis, "fetch", async (url, init) => {
    const target = String(JSON.parse(init.body).url ?? "");
    requests.push(target);
    return Response.json({ title: target.includes("/dup")
      ? "CHED sets guidelines for responsible AI use in higher education - CHED sets guidelines for responsible AI use in higher education"
      : "A guide - Practical exercises", content: "Verified page content about the topic." });
  });
  const web = createWebReferenceTools();
  const duplicated = await web.tools.readReferencePage.execute({ url: "https://pia.gov.ph/dup" });
  assert.equal(duplicated.title, "CHED sets guidelines for responsible AI use in higher education");
  assert.equal(duplicated.citation, `${duplicated.title}. (n.d.). ${duplicated.url}`);
  assert.equal(matchesWebCitation(duplicated.citation, duplicated), true);
  const subtitle = await web.tools.readReferencePage.execute({ url: "https://example.org/guide" });
  assert.equal(subtitle.title, "A guide - Practical exercises");
  assert.equal(web.records.size, 2);
  assert.deepEqual(requests, ["https://pia.gov.ph/dup", "https://example.org/guide"]);
});
