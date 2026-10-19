const { test, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const { createWebReferenceTools, webReferenceCapability, matchesWebCitation } = require("../src/modules/ai/references/web-reference-tools");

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

test("search summaries need page evidence; reads use DeepSeek and share cached records", async context => {
  const requests = [];
  context.mock.method(globalThis, "fetch", async (url, init) => {
    requests.push({ url, body: JSON.parse(init.body), redirect: init.redirect });
    return Response.json(url.endsWith("/search")
      ? { results: [{ title: "Example docs", url: "https://example.com/docs", summary: "A search summary.", content: "" }] }
      : { title: "Example docs", content: "# Example docs\nOfficial product documentation and installation instructions." });
  });
  const web = createWebReferenceTools();
  const search = await web.tools.searchReferenceWeb.execute({ query: "example docs" });
  assert.equal(search.results[0].verifiedSource, null);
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

test("readable search content is reused without a second page fetch", async context => {
  let calls = 0;
  context.mock.method(globalThis, "fetch", async () => {
    calls++;
    return Response.json({ results: [{ title: "Product docs", url: "https://example.com/docs", content: "# Product docs\nInstallation instructions." }] });
  });
  const web = createWebReferenceTools();
  const result = await web.tools.searchReferenceWeb.execute({ query: "product documentation" });
  assert.ok(result.results[0].verifiedSource);
  await web.tools.readReferencePage.execute({ url: "https://example.com/docs" });
  assert.equal(calls, 1);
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
  assert.equal(web.records.size, 15);
  const page = await web.tools.readReferencePage.execute({ url: "https://example.com/requested" });
  assert.equal(page.title, "Requested documentation");
  assert.equal(web.records.size, 16);
});

test("web citation formatting preserves its evidence title and URL without invented metadata", () => {
  const record = { title: "Product documentation", url: "https://example.com/docs" };
  assert.equal(matchesWebCitation("Product documentation. (n.d.). https://example.com/docs", record), true);
  assert.equal(matchesWebCitation("Product documentation. 2026. https://example.com/docs", record), false);
  assert.equal(matchesWebCitation("Invented, A. Product documentation. (n.d.). https://example.com/docs", record), false);
  assert.equal(matchesWebCitation("Product documentation. (n.d.). https://example.com/other", record), false);
  assert.equal(matchesWebCitation("A trustworthy scholarly database. https://example.com/docs", record), false);
});
