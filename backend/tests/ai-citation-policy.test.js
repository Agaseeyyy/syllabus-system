"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const lookup = require("../src/modules/book-lookup");
const { defaultCitationRequest, citationPolicy, bookMeetsCitationPolicy, validateBibliographyPolicy } = require("../src/modules/ai/references/citation-policy");
const { resolveCitationRegistry, canonicalCitation } = require("../src/modules/ai/references/citation-registry");
const { selectCitationSources } = require("../src/modules/ai/references/citation-selection");

const book = { id: "cpu", title: "CPU instruction execution", publisher: "Campus Press", publishYear: 2025,
  authors: [{ name: "Smith, Alice" }], sourceTags: ["CSPC_LIBRARY"], sourceUrls: ["https://library.example.org/?biblionumber=1"], rawData: { doi: "10.1/cpu" } };

test("policy rejects prohibited pools, excluded identities/titles, old and undated books", () => {
  const policy = citationPolicy({ ...defaultCitationRequest(), allowedSourceTags: ["CSPC_LIBRARY"], excludedBookIds: ["excluded"], excludedTitles: ["No reading"], yearFloor: 2021 });
  assert.equal(bookMeetsCitationPolicy(book, policy), true);
  for (const change of [{ id: "excluded" }, { title: "no reading" }, { sourceTags: ["OAPEN"] }, { publishYear: 2020 }, { publishYear: null }]) {
    assert.equal(bookMeetsCitationPolicy({ ...book, ...change }, policy), false);
  }
});

test("registry resolves formatted linkless citations and DOI aliases, never ambiguous editions or invented facts", async context => {
  context.mock.method(lookup, "resolveCatalogCandidates", async () => [book]);
  const formatted = "Smith, A. (2025). CPU instruction execution. Campus Press.";
  const registry = await resolveCitationRegistry(formatted);
  assert.equal(registry.byLine.get(formatted).id, book.id);
  const doi = `${formatted} https://doi.org/10.1/cpu.`;
  assert.equal((await resolveCitationRegistry(doi)).byLine.get(doi).id, book.id);
  assert.equal((await resolveCitationRegistry(formatted.replace("Campus Press", "Invented Press"))).books.length, 0);
  lookup.resolveCatalogCandidates = async () => [book, { ...book, id: "same-edition-copy" }];
  await assert.rejects(resolveCitationRegistry(formatted), /multiple catalog records/);
  const evidence = [{ bookId: book.id, renderedCitation: formatted }];
  assert.equal((await resolveCitationRegistry(formatted, [], undefined, evidence)).books[0].id, book.id);
});

test("record-specific selection survives repair, finalization and bibliography apply with conflicting Koha aliases", async context => {
  const { formatCatalogBooks } = require("../src/modules/ai/references/catalog-format");
  const { parseCatalogEntries } = require("../src/modules/ai/references/citation-matching");
  const { repairReferencesFromCatalog, resolveRefIdSelection } = require("../src/modules/ai/references/reference-repair");
  const first = { ...book, id: "edition-a", isbn13: "9781682859452" };
  const second = { ...book, id: "edition-b", isbn13: "9781682858592" };
  const text = formatCatalogBooks([first, second]);
  const entries = parseCatalogEntries([text]);
  assert.notEqual(entries[0].refId, entries[1].refId, "shared Koha URLs must not collide in selection");
  assert.equal(parseCatalogEntries([formatCatalogBooks([second, first])])[0].refId, entries[1].refId);
  const result = { bibliography: `[RefId:${entries[1].refId}]` };
  const referenceEvidenceByKey = {};
  await repairReferencesFromCatalog({ keys: ["bibliography"] }, result, [text], [], null, null, null, { referenceEvidenceByKey });
  assert.ok(referenceEvidenceByKey.bibliography.length);
  assert.ok(referenceEvidenceByKey.bibliography.every(item => item.bookId === second.id));
  context.mock.method(lookup, "resolveCatalogCandidates", async () => [first, second]);
  await assert.rejects(resolveCitationRegistry(result.bibliography), error => {
    assert.equal(error.reasonCode, "CITATION_IDENTITY_AMBIGUOUS");
    assert.equal(error.data.citation, result.bibliography);
    assert.deepEqual(error.data.candidateBookIds, [first.id, second.id]);
    return true;
  });
  const registry = await resolveCitationRegistry(result.bibliography, [], undefined, referenceEvidenceByKey.bibliography);
  assert.equal(registry.books[0].id, second.id);
  const structure = { variables: [{ name: "bibliography", resourceContent: "references" }] };
  const groups = [{ targetSection: "bibliography", metadata: { citationRequest: defaultCitationRequest(), referenceEvidence: referenceEvidenceByKey.bibliography } }];
  await validateBibliographyPolicy(result, groups, structure, {}, {});
  const mismatched = structuredClone(groups);
  for (const item of mismatched[0].metadata.referenceEvidence) item.bookId = "missing-record";
  await assert.rejects(validateBibliographyPolicy(result, mismatched, structure, {}, {}), /no longer matches/);
  assert.throws(() => resolveRefIdSelection("[RefId:K1]", entries.map(entry => ({ ...entry, refId: "K1" }))), /multiple records/);
  for (const citation of [entries[0].citation, "Smith, Alice. 2025. CPU instruction execution. Campus Press."]) {
    await assert.rejects(repairReferencesFromCatalog({ keys: ["bibliography"] }, { bibliography: citation }, [text]), /identity is ambiguous/);
  }
  const invented = result.bibliography.replace("Campus Press", "Invented Press");
  await assert.rejects(resolveCitationRegistry(invented, [], undefined, [{ bookId: second.id, renderedCitation: invented }]), /no longer matches/);
});

test("selection never replaces an explicitly resolved bibliography record with a conflicting alias", () => {
  const selectedBook = { ...book, id: "selected", isbn13: "9781682858592" };
  const alias = { ...book, id: "other", isbn13: "9781682859452" };
  const line = canonicalCitation(selectedBook);
  const result = selectCitationSources([alias, selectedBook].map(book => ({ book, edges: [{ rowIndex: 0, componentId: "cpu" }] })), {
    bibliographyLines: [line], bibliographyBooks: [alias, selectedBook], bibliographyByLine: new Map([[line, selectedBook]]), allowAdditions: false,
  });
  assert.deepEqual([...result.selected.keys()], [selectedBook.id]);
});

test("apply validates selected additions per bibliography field, permits verified web and partial acceptance, preserves authored sources", async context => {
  const { createHash } = require("node:crypto");
  context.mock.method(lookup, "resolveCatalogCandidates", async () => [book]);
  const structure = { variables: [{ name: "campus", resourceContent: "references" }, { name: "web", resourceContent: "references" }], loops: [] };
  const citation = canonicalCitation(book);
  const web = { kind: "web", title: "ACM Digital Library", url: "https://dl.acm.org/about", content: "ACM Digital Library provides computing research." };
  Object.assign(web, { refId: `W${createHash("sha256").update(web.url).digest("hex")}`, retrievedAt: "2026-11-05T00:00:00.000Z",
    contentHash: createHash("sha256").update(web.content).digest("hex") });
  const webCitation = `${web.title}. (n.d.). ${web.url}`;
  const campusPolicy = { ...defaultCitationRequest(), allowedSourceTags: ["CSPC_LIBRARY"], requestedCount: 3, countMode: "add" };
  const groups = [{ targetSection: "campus", metadata: { citationRequest: campusPolicy } },
    { targetSection: "web", metadata: { citationRequest: { ...defaultCitationRequest(), allowedSourceTags: ["OAPEN"] }, referenceEvidence: [{ ...web, renderedCitation: webCitation }] } }];
  const baseline = { campus: "Unchanged authored source outside the catalog.", web: "" };
  await validateBibliographyPolicy({ campus: `${baseline.campus}\n${citation}`, web: webCitation }, groups, structure, baseline, {});
  await assert.rejects(validateBibliographyPolicy({ campus: citation, web: webCitation }, [{ ...groups[0], metadata: { citationRequest: { ...campusPolicy, allowedSourceTags: ["OAPEN"] } } }, groups[1]], structure, baseline, {}), /violates/);
  await assert.rejects(validateBibliographyPolicy({ campus: baseline.campus, web: webCitation }, [groups[0], { targetSection: "web", metadata: { citationRequest: defaultCitationRequest() } }], structure, baseline, {}), /cannot be resolved/);
  const altered = structuredClone(groups);
  altered[1].metadata.referenceEvidence[0].content += " Altered text";
  await assert.rejects(validateBibliographyPolicy({ campus: baseline.campus, web: webCitation }, altered, structure, baseline, {}), /cannot be resolved/);
  context.mock.method(lookup, "resolveCatalogCandidates", () => assert.fail("Verified non-book additions must not query catalog books"));
  await validateBibliographyPolicy({ campus: baseline.campus, web: webCitation }, groups, structure, baseline, {});
});

test("selection maximizes marginal campus coverage before spending capacity and retains required corroboration", () => {
  const narrow = { ...book, id: "a", title: "CPU basics", rawData: {}, sourceUrls: ["https://lib/?biblionumber=2"] };
  const broad = { ...book, id: "z", title: "CPU and motherboard", rawData: {}, sourceUrls: ["https://lib/?biblionumber=3"] };
  const candidates = [{ book: narrow, edges: [{ rowIndex: 0, componentId: "cpu" }] },
    { book: broad, edges: [{ rowIndex: 0, componentId: "cpu" }, { rowIndex: 0, componentId: "board" }] }];
  const selected = selectCitationSources(candidates, { bibliographyLines: [], bibliographyBooks: [], referenceLimit: 1 });
  assert.deepEqual([...selected.selected.keys()], [broad.id]);
  const required = selectCitationSources(candidates, { bibliographyLines: candidates.map(candidate => canonicalCitation(candidate.book)), bibliographyBooks: [narrow, broad],
    allowAdditions: false, requiredBookIds: [narrow.id, broad.id] });
  assert.equal(required.selected.size, 2);
});

test("selector deduplicates exact aliases without collapsing distinct editions by title", () => {
  const first = { ...book, isbn13: "9781111111111" };
  const alias = { ...book, id: "alias", sourceUrls: ["https://doi.org/10.1/cpu"] };
  const edition = { ...book, id: "edition", publishYear: 2026, rawData: {}, sourceUrls: ["https://lib/?biblionumber=2"] };
  const candidates = [first, alias, edition].map((book, index) => ({ book, edges: [{ rowIndex: index, componentId: "cpu" }] }));
  const result = selectCitationSources(candidates, { bibliographyLines: [], bibliographyBooks: [] });
  assert.equal(result.selected.size, 2);
  assert.equal(result.selected.has(edition.id), true);
});

test("requested additions never exchange an existing source when capacity is full", () => {
  const existing = { ...book, id: "existing", publishYear: 2020, rawData: {}, sourceUrls: ["https://lib/?biblionumber=3"] };
  const candidate = { book, edges: [{ rowIndex: 0, componentId: "cpu" }] };
  const result = selectCitationSources([candidate], { bibliographyLines: [canonicalCitation(existing)], bibliographyBooks: [existing], referenceLimit: 1, maxAdditions: 1 });
  assert.equal(result.selected.size, 0);
  assert.deepEqual(result.removals, []);
});

test("fresh bibliography selection does not reserve capacity for uncredited quota-padding candidates", () => {
  const padding = { ...book, id: "padding", title: "Laboratory satisfaction survey", rawData: {}, sourceUrls: ["https://lib/?biblionumber=800"] };
  const supported = { ...book, id: "supported", title: "Computer hardware", rawData: {}, sourceUrls: ["https://lib/?biblionumber=801"] };
  const line = canonicalCitation(padding);
  const candidate = { book: supported, edges: [{ rowIndex: 0, componentId: "cpu" }] };
  const result = selectCitationSources([candidate], { bibliographyLines: [line], bibliographyBooks: [padding], referenceLimit: 1, rebuildBibliography: true });
  assert.deepEqual([...result.selected.keys()], [supported.id]);
  assert.deepEqual(result.removals, [line]);
  assert.deepEqual(result.additions, [canonicalCitation(supported)]);
  const existing = selectCitationSources([candidate], { bibliographyLines: [line], bibliographyBooks: [padding], referenceLimit: 15 });
  assert.deepEqual(existing.removals, [], "existing authored references are not pruned without fresh-bibliography authorization");
});
