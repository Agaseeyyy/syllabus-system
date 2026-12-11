const test = require("node:test");
const assert = require("node:assert/strict");
const { defaultCitationRequest } = require("../src/modules/ai/references/citation-policy");

test("operation planning reads protected PO/PI content outside its editable selection", async () => {
  const { runOperationUpdate } = require("../src/modules/ai/generation/operation-run");
  const structure = { variables: [{ name: "authored", valueSource: "user" }], loops: [{
    name: "selected_outcomes", semantic: { id: "outcome-section", role: "program_outcomes", confirmed: true },
    fields: [{ name: "outcome", valueSource: "program", binding: "program_outcomes" },
      { name: "indicator", valueSource: "program", binding: "program_indicators" }],
  }] };
  const currentContents = { authored: "<p>CO1: Existing outcome.</p>", selected_outcomes: [
    { outcome: "PO1: Analyze problems.", indicator: "PI1: Identifies requirements." },
    { outcome: "PO2: Design solutions.", indicator: "PI2: Evaluates alternatives." },
  ] };
  let plannerRead = false;
  const result = await runOperationUpdate({ instruction: "Revise CO1 using our selected program outcomes.",
    keys: ["authored"], currentContents, structure, locked: new Set(["selected_outcomes"]),
    course: {}, planningContext: {}, callModel: async args => {
      const input = JSON.parse(args.syllabusPrompt.split("\n\nSHARED SYLLABUS CONTEXT")[0]);
      if (args.systemPrompt.startsWith("Resolve an instructor")) {
        assert.ok(input.readOnlyContext.includes("PO2: Design solutions."));
        assert.ok(input.readOnlyContext.includes("PI2: Evaluates alternatives."));
        const read = await args.tools.readSyllabusSection.execute({ sectionId: "outcome-section" });
        assert.deepEqual(read.content, currentContents.selected_outcomes);
        assert.ok(!input.catalogue.some(section => section.sectionId === "outcome-section"));
        plannerRead = true;
        const target = input.catalogue[0].targets.find(target => target.kind === "block");
        return { outcome: "plan", message: null, citationRequest: defaultCitationRequest(), operations: [{ kind: "replace_text", targetId: target.id,
          selectionIds: [], anchorId: null, position: "end", findText: null, mark: null, listType: null, count: 1,
          instruction: "Revise the existing CO1 in line with the selected outcomes." }] };
      }
      if (args.systemPrompt.startsWith("Independently verify")) {
        assert.ok(input.readOnlyContext.includes("PO2: Design solutions."));
        return { approved: true, reason: "valid", message: null };
      }
      return { values: [{ operationId: input.tasks[0].operation.id, value: "CO1: Revised outcome." }] };
    } });
  assert.equal(plannerRead, true);
  assert.deepEqual(result.groups.map(group => group.targetSection), ["authored"]);
});

test("reference insertion searches the requested topic and rejects unverified substitutions", async context => {
  const references = require("../src/modules/ai/references");
  const queries = [];
  const citation = "Author, A. (2024). Graph algorithms. Publisher.";
  context.mock.method(references, "createLookupBookTool", () => ({ description: "Fixture lookup", execute: async ({ query }) => { queries.push(query); return "verified evidence"; } }));
  context.mock.method(references, "parseCatalogEntries", response => {
    assert.deepEqual(response, ["verified evidence"]);
    return [{ bookId: "graph-book", citation, title: "Graph algorithms", year: 2024 }];
  });
  const modulePath = require.resolve("../src/modules/ai/generation/operation-run");
  const savedModule = require.cache[modulePath];
  delete require.cache[modulePath];
  context.after(() => { if (savedModule) require.cache[modulePath] = savedModule; else delete require.cache[modulePath]; });
  const { runOperationUpdate } = require(modulePath);
  const { applyOperationGroup } = require("../src/modules/ai/generation/operation-executor");
  const definition = { name: "unusual_key", semantic: { id: "reference-id", role: "references", confirmed: true } };
  const structure = { variables: [definition], loops: [] };
  const original = "<p>Original source.</p><h4>Tools</h4><ul><li>Keep this tool.</li></ul>";
  let fabricated = false;
  let formatted = false;
  const params = { instruction: "Add a verified graph algorithms reference. Preserve existing sources and Tools.", keys: [definition.name], currentContents: { [definition.name]: original }, structure, course: { title: "Any computing course" }, planningContext: {}, callModel: async args => {
    if (args.systemPrompt.startsWith("Resolve an instructor")) {
      const block = JSON.parse(args.syllabusPrompt).catalogue[0].targets.find(target => target.kind === "block");
      return { outcome: "plan", message: null, citationRequest: defaultCitationRequest(), operations: [{ kind: "insert_text", targetId: block.id, selectionIds: [], anchorId: null, position: "after", findText: null, mark: null, listType: null, count: 1, instruction: "Add the requested graph algorithms citation." }] };
    }
    if (args.systemPrompt.startsWith("Independently verify")) return { approved: true, reason: "valid", message: null };
    await args.tools.lookupBook.execute({ query: "graph algorithms" });
    const operationId = JSON.parse(args.syllabusPrompt.split("\n\nSHARED SYLLABUS CONTEXT")[0]).tasks[0].operation.id;
    return { values: [{ operationId, value: fabricated ? "Invented citation." : formatted
      ? { text: citation, marks: [{ findText: "Graph algorithms", mark: "italic" }] } : citation }] };
  } };
  const result = await runOperationUpdate(params);
  const group = result.groups[0];
  assert.deepEqual(queries, ["graph algorithms"], "the model selects the requested topic; no course-title-only prefetch");
  assert.equal(group.metadata.referenceEvidence[0].bookId, "graph-book");
  assert.equal(group.metadata.referenceEvidence[0].renderedCitation, citation);
  assert.equal(applyOperationGroup(original, group.authorization, group.changes, structure), "<p>Original source.</p><p>" + citation + "</p><h4>Tools</h4><ul><li>Keep this tool.</li></ul>");
  formatted = true;
  const styled = (await runOperationUpdate(params)).groups[0];
  assert.equal(applyOperationGroup(original, styled.authorization, styled.changes, structure), "<p>Original source.</p><p>Author, A. (2024). <em>Graph algorithms</em>. Publisher.</p><h4>Tools</h4><ul><li>Keep this tool.</li></ul>");
  fabricated = true;
  await assert.rejects(runOperationUpdate(params), /preserve verified catalog titles, years and bibliographic facts/);
});

test("exclusive reference insertion rejects an unselected lookup result", async context => {
  const references = require("../src/modules/ai/references");
  const citation = "Author. 2024. Graph algorithms. Publisher.";
  context.mock.method(references, "createLookupBookTool", () => ({ execute: async () => "lookup result" }));
  context.mock.method(references, "parseCatalogEntries", () => [{ bookId: "other", citation, title: "Graph algorithms", year: 2024 }]);
  const modulePath = require.resolve("../src/modules/ai/generation/operation-run");
  const savedModule = require.cache[modulePath];
  delete require.cache[modulePath];
  context.after(() => { if (savedModule) require.cache[modulePath] = savedModule; else delete require.cache[modulePath]; });
  const { runOperationUpdate } = require(modulePath);
  const structure = { variables: [{ name: "references", semantic: { id: "ref", role: "references", confirmed: true } }], loops: [] };
  await assert.rejects(runOperationUpdate({ instruction: "Add one graph reference.", keys: ["references"],
    currentContents: { references: "<p>Existing source.</p>" }, structure, course: { title: "Computing" }, planningContext: {},
    exclusiveBooks: true, priorityBooks: [{ id: "selected" }], callModel: async args => {
      if (args.systemPrompt.startsWith("Resolve an instructor")) {
        const block = JSON.parse(args.syllabusPrompt).catalogue[0].targets.find(target => target.kind === "block");
        return { outcome: "plan", message: null, citationRequest: defaultCitationRequest(), operations: [{ kind: "insert_text", targetId: block.id, selectionIds: [], anchorId: null, position: "after", findText: null, mark: null, listType: null, count: 1, instruction: "Add one graph reference." }] };
      }
      if (args.systemPrompt.startsWith("Independently verify")) return { approved: true, reason: "valid", message: null };
      await args.tools.lookupBook.execute({ query: "graph algorithms" });
      const input = JSON.parse(args.syllabusPrompt.split("\n\nSHARED SYLLABUS CONTEXT")[0]);
      return { values: [{ operationId: input.tasks[0].operation.id, value: citation }] };
    } }), /No verified catalog references|verified catalog titles/);
});

test("an authorized insertion can use an eligible selected record without a lookup", async () => {
  const { runOperationUpdate } = require("../src/modules/ai/generation/operation-run");
  const { composeCatalogCitation } = require("../src/modules/ai/references/catalog-format");
  const book = { id: "selected-graph", title: "Graph algorithms", publishYear: 2024,
    publisher: "Publisher", authors: [{ name: "A. Author" }], sourceTags: ["CSPC_LIBRARY"], sourceUrls: [] };
  const structure = { variables: [{ name: "references", semantic: { id: "ref", role: "references", confirmed: true } }], loops: [] };
  const result = await runOperationUpdate({ instruction: "Add one graph reference.", keys: ["references"],
    currentContents: { references: "<p>Existing source.</p>" }, structure, course: { title: "Computing" }, planningContext: {},
    priorityBooks: [book], exclusiveBooks: true, callModel: async args => {
      if (args.systemPrompt.startsWith("Resolve an instructor")) {
        const block = JSON.parse(args.syllabusPrompt).catalogue[0].targets.find(target => target.kind === "block");
        return { outcome: "plan", message: null, citationRequest: defaultCitationRequest(), operations: [{ kind: "insert_text", targetId: block.id, selectionIds: [], anchorId: null, position: "after", findText: null, mark: null, listType: null, count: 1, instruction: "Add one graph reference." }] };
      }
      if (args.systemPrompt.startsWith("Independently verify")) return { approved: true, reason: "valid", message: null };
      const input = JSON.parse(args.syllabusPrompt.split("\n\nSHARED SYLLABUS CONTEXT")[0]);
      return { values: [{ operationId: input.tasks[0].operation.id, value: composeCatalogCitation(book) }] };
    } });
  assert.equal(result.groups[0].metadata.referenceEvidence[0].bookId, book.id);
});

test("reference matching permits citation presentation changes but rejects invented facts", () => {
  const { matchesFormattedCitation } = require("../src/modules/ai/references/citation-matching");
  const entry = { title: "Researching information systems and computing", year: 2022,
    citation: "Oates, Briony J. 2022. Researching information systems and computing. SAGE. https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=29748." };
  const formatted = "Oates, B. J. (2022). Researching information systems and computing. SAGE.";
  assert.equal(matchesFormattedCitation(formatted, entry), true);
  assert.equal(matchesFormattedCitation(formatted.replace("2022", "2024"), entry), false);
  assert.equal(matchesFormattedCitation(formatted.replace(". SAGE", " (2nd ed.). SAGE"), entry), false);
  assert.equal(matchesFormattedCitation(formatted.replace("Oates, B. J.", "Oates, B. J., & Invented, A."), entry), false);
  assert.equal(matchesFormattedCitation(formatted + " https://example.com/invented.", entry), false);
  assert.equal(matchesFormattedCitation("Wohlin, C., & Runeson, P. (2024). Experimentation in software engineering. Springer.", {
    title: "Experimentation in Software Engineering", year: 2024,
    citation: "Claes Wohlin, Per Runeson. 2024. Experimentation in Software Engineering. Springer.",
  }), true);
  // An HTML-escaped ampersand is presentation, not a new token: the weekly
  // exclusive guard must still resolve the line to the same catalog record.
  const ampEntry = { title: "Routing & Switching", year: 2026,
    citation: "Almaweri, A. 2026. Routing & Switching. Zenodo. https://doi.org/10.5281/zenodo.18320931." };
  assert.equal(matchesFormattedCitation(
    "Almaweri, A. 2026. Routing &amp; Switching. Zenodo. https://doi.org/10.5281/zenodo.18320931.", ampEntry), true);
  assert.equal(matchesFormattedCitation(
    "Almaweri, A. 2026. Routing &amp; Switching &amp; Invented. Zenodo. https://doi.org/10.5281/zenodo.18320931.", ampEntry), false);
});

test("mapped reference cells retrieve verified books without changing other rows", async context => {
  const references = require("../src/modules/ai/references");
  const citation = "Author, A. (2024). Computer architecture. Publisher.";
  let searches = 0;
  context.mock.method(references, "createLookupBookTool", () => ({ execute: async args => {
    assert.deepEqual(args.sourceTags, ["OPEN_ALEX"]);
    searches++;
    return "verified evidence";
  } }));
  context.mock.method(references, "parseCatalogEntries", () => [{ citation }]);
  const modulePath = require.resolve("../src/modules/ai/generation/operation-run");
  const savedModule = require.cache[modulePath];
  delete require.cache[modulePath];
  context.after(() => { if (savedModule) require.cache[modulePath] = savedModule; else delete require.cache[modulePath]; });
  const { runOperationUpdate } = require(modulePath);
  const { applyOperationGroup } = require("../src/modules/ai/generation/operation-executor");
  const structure = { variables: [], loops: [{ name: "renamed_table", semantic: { id: "plan-id", role: "learning_plan", confirmed: true }, fields: [
    { name: "renamed_sources", semantic: { id: "refs-id", role: "references", confirmed: true } },
    { name: "topic", semantic: { id: "topic-id", role: "learning_content", confirmed: true } },
  ] }] };
  const original = [
    { _rowId: "39619531-8425-46cc-8326-431ee7072f44", renamed_sources: "Existing reference.", topic: "Computing", _sdgIds: "[]" },
    { _rowId: "b29d6046-3d53-443b-9d77-eb602d8756d3", renamed_sources: citation, topic: "Computer architecture", _sdgIds: "[]" },
  ];
  const instruction = "Append one OpenAlex book to the first reference cell only.";
  const result = await runOperationUpdate({ instruction, keys: ["renamed_table"], currentContents: { renamed_table: original }, structure, course: { title: "Computing" }, planningContext: {}, callModel: async args => {
    if (args.systemPrompt.startsWith("Resolve an instructor")) {
      const cell = JSON.parse(args.syllabusPrompt).catalogue[0].rows[0].cells[0];
      return { outcome: "plan", message: null, citationRequest: defaultCitationRequest(), operations: [{ kind: "insert_text", targetId: cell.id, selectionIds: [], anchorId: null, position: "end", findText: null, mark: null, listType: null, count: 1, instruction }] };
    }
    if (args.systemPrompt.startsWith("Independently verify")) return { approved: true, reason: "valid", message: null };
    await args.tools.lookupBook.execute({ query: "computer architecture", sourceTags: ["OPEN_ALEX"] });
    const prompt = JSON.parse(args.syllabusPrompt.split("\n\nSHARED SYLLABUS CONTEXT")[0]);
    assert.equal(prompt.instruction, instruction);
    return { values: [{ operationId: prompt.tasks[0].operation.id, value: citation }] };
  } });
  const group = result.groups[0];
  const next = applyOperationGroup(original, group.authorization, group.changes, structure);
  assert.equal(searches, 1);
  assert.match(next[0].renamed_sources, /Computer architecture/);
  assert.equal(next[0].topic, original[0].topic);
  assert.deepEqual(next[1], original[1], "a citation in another topic row is not a duplicate in this cell");
});

test("online additions retain verified URLs, support evidenced service names and store provenance", async context => {
  const webReferences = require("../src/modules/ai/references/web-reference-tools");
  const record = { refId: "W507fixture", kind: "web", title: "About ACM DL", url: "https://dl.acm.org/about",
    content: "The ACM Digital Library provides access to computing research.", retrievedAt: "2026-10-19T00:00:00.000Z" };
  context.mock.method(webReferences, "webReferenceCapability", () => true);
  context.mock.method(webReferences, "createWebReferenceTools", () => ({ tools: {}, records: new Map([[record.refId, record]]) }));
  const modulePath = require.resolve("../src/modules/ai/generation/operation-run");
  const savedModule = require.cache[modulePath];
  delete require.cache[modulePath];
  context.after(() => { if (savedModule) require.cache[modulePath] = savedModule; else delete require.cache[modulePath]; });
  const { runOperationUpdate } = require(modulePath);
  const { applyOperationGroup } = require("../src/modules/ai/generation/operation-executor");
  const structure = { variables: [{ name: "resources", semantic: { id: "resource-id", role: "references", confirmed: true } }], loops: [] };
  const original = "<h4>Digital libraries</h4><ul><li>Existing source.</li></ul><h4>Tools</h4><ul><li>Keep tool.</li></ul>";
  const result = await runOperationUpdate({ instruction: "Add one scholarly database to Digital libraries.", keys: ["resources"], currentContents: { resources: original }, structure,
    locked: new Set(), course: {}, planningContext: {}, callModel: async args => {
      if (args.systemPrompt.startsWith("Resolve an instructor")) {
        const item = JSON.parse(args.syllabusPrompt).catalogue[0].targets.find(target => target.kind === "list_item");
        return { outcome: "plan", message: null, citationRequest: defaultCitationRequest(), webReferencesRequested: true, operations: [{ kind: "insert_text", targetId: item.id,
          selectionIds: [], anchorId: null, position: "after", findText: null, mark: null, listType: null, count: 1, instruction: "Add one verified database service." }] };
      }
      if (args.systemPrompt.startsWith("Independently verify")) return { approved: true, reason: "valid", message: null };
      const input = JSON.parse(args.syllabusPrompt.split("\n\nSHARED SYLLABUS CONTEXT")[0]);
      return { values: [{ operationId: input.tasks[0].operation.id, value: { text: "ACM Digital Library. https://dl.acm.org/",
        marks: [{ findText: "ACM Digital Library", mark: "italic" }], sourceIds: [record.refId] } }] };
    } });
  const group = result.groups[0];
  assert.equal(applyOperationGroup(original, group.authorization, group.changes, structure), "<h4>Digital libraries</h4><ul><li>Existing source.</li><li><em>ACM Digital Library</em>. https://dl.acm.org/about</li></ul><h4>Tools</h4><ul><li>Keep tool.</li></ul>");
  assert.deepEqual(group.metadata.referenceEvidence, [{ operationId: group.authorization.operations[0].id, ...record,
    sourceType: "web", renderedCitation: "ACM Digital Library. https://dl.acm.org/about" }]);
  assert.equal(group.changes.values[0].value.sourceIds, undefined);
});

test("authorized online weekly insertion retains page evidence through the existing finalizer and apply gate", async context => {
  const { createHash } = require("node:crypto");
  const webReferences = require("../src/modules/ai/references/web-reference-tools");
  const url = "https://research.example.org/ethics";
  const content = "Research ethics requires informed consent and confidentiality when conducting research with human participants.";
  const record = { kind: "web", refId: `W${createHash("sha256").update(url).digest("hex")}`, title: "Research ethics guide", url,
    content, contentHash: createHash("sha256").update(content).digest("hex"), retrievedAt: "2026-11-05T00:00:00.000Z" };
  const citation = `${record.title}. (n.d.). ${record.url}`;
  context.mock.method(webReferences, "webReferenceCapability", () => true);
  context.mock.method(webReferences, "createWebReferenceTools", () => ({ tools: {}, records: new Map([[record.refId, record]]) }));
  const bookLookup = require("../src/modules/book-lookup");
  context.mock.method(bookLookup, "resolveCatalogCandidates", async () => []);
  const modulePath = require.resolve("../src/modules/ai/generation/operation-run");
  const savedModule = require.cache[modulePath];
  delete require.cache[modulePath];
  context.after(() => { if (savedModule) require.cache[modulePath] = savedModule; else delete require.cache[modulePath]; });
  const { runOperationUpdate } = require(modulePath);
  const { finalizeScopedCitationGroups } = require("../src/modules/ai/generation/reference-postprocess");
  const { applyGroupToContents } = require("../src/modules/ai/generation/delta-merger");
  const { materializeCitationState, validateCitationCatalog } = require("../src/modules/ai/references/topic-citation-state");
  const structure = { variables: [{ name: "additional", resourceContent: "mixed", referencePurpose: "additional", semantic: { role: "references", confirmed: true } }],
    loops: [{ name: "plan", semantic: { id: "plan-id", role: "learning_plan", confirmed: true }, fields: [
      { name: "topic", semantic: { id: "topic-id", role: "learning_content", confirmed: true } },
      { name: "refs", semantic: { id: "refs-id", role: "references", confirmed: true } },
    ] }] };
  const baseline = { additional: "<h4>Tools</h4><p>Zotero</p>", plan: [
    { _rowId: "39619531-8425-46cc-8326-431ee7072f44", topic: "Research ethics", refs: "", _sdgIds: "[]" },
  ] };
  const result = await runOperationUpdate({ instruction: "Add this online ethics guide to the weekly references cell only.", keys: ["plan"],
    currentContents: baseline, structure, course: { title: "Research methods" }, planningContext: {}, callModel: async args => {
      const prompt = JSON.parse(args.syllabusPrompt.split("\n\nSHARED SYLLABUS CONTEXT")[0]);
      if (args.systemPrompt.startsWith("Resolve an instructor")) {
        const cell = prompt.catalogue[0].rows[0].cells[1];
        return { outcome: "plan", message: null, citationRequest: defaultCitationRequest(), webReferencesRequested: true,
          operations: [{ kind: "insert_text", targetId: cell.id, selectionIds: [], anchorId: null, position: "end", findText: null,
            mark: null, listType: null, count: 1, instruction: "Insert the supplied verified online ethics guide." }] };
      }
      if (args.systemPrompt.startsWith("Independently verify")) return { approved: true, reason: "valid", message: null };
      return { values: [{ operationId: prompt.tasks[0].operation.id, value: { text: citation, marks: [], sourceIds: [record.refId] } }] };
    } });
  const [group] = result.groups;
  assert.equal(group.metadata.referenceEvidence[0].contentHash, record.contentHash);
  await finalizeScopedCitationGroups(result.groups, baseline, structure, { course: { title: "Research methods" }, callModel: async options => {
    const { cases } = JSON.parse(options.syllabusPrompt);
    return options.zodSchema.parse({ decisions: cases.map(item => ({ id: item.id, verdict: "supported", quote: content,
      sameInstructionalMeaning: true, substantiveCoverage: true, coverageRelation: "full_component", reason: "Explicit treatment of research ethics." })) });
  } });
  const candidate = applyGroupToContents({ contents: baseline, group, structure }).updatedContents;
  const mappings = materializeCitationState(candidate, result.groups, structure, baseline, { title: "Research methods" });
  await validateCitationCatalog(mappings, { book: { findMany: () => assert.fail("Non-book apply must not query catalog") } });
  assert.equal(candidate.plan[0]._referenceMapping.sources[0].kind, "web");
  assert.equal(candidate.plan[0].topic, baseline.plan[0].topic);
  assert.equal(candidate.additional, baseline.additional);
});

test("a kept catalog line absent from the lookup pool resolves through the catalog", async context => {
  const references = require("../src/modules/ai/references");
  const bookLookup = require("../src/modules/book-lookup");
  const verifiedCitation = "Author. 2024. Graph algorithms. Publisher.";
  // Live defect: re-editing an app-generated cell re-verified the KEPT lines
  // against only this run's lookup pool, so the run failed its own output.
  const keptLine = "Kept, Author. 2019. Old book. Press.";
  const keptBook = { id: "kept-book", title: "Old book", publishYear: 2019, publisher: "Press",
    authors: [{ name: "Kept, Author" }], sourceUrls: [] };
  context.mock.method(references, "createLookupBookTool", () => ({ description: "Fixture lookup", execute: async () => "verified evidence" }));
  context.mock.method(references, "parseCatalogEntries", () => [{ bookId: "graph-book", citation: verifiedCitation, title: "Graph algorithms", year: 2024 }]);
  context.mock.method(bookLookup, "resolveCatalogCandidates", () => [keptBook]);
  const modulePath = require.resolve("../src/modules/ai/generation/operation-run");
  const savedModule = require.cache[modulePath];
  delete require.cache[modulePath];
  context.after(() => { if (savedModule) require.cache[modulePath] = savedModule; else delete require.cache[modulePath]; });
  const { runOperationUpdate } = require(modulePath);
  const definition = { name: "unusual_key", semantic: { id: "reference-id", role: "references", confirmed: true } };
  const structure = { variables: [definition], loops: [] };
  // The kept line is ALREADY in the section (the live P1 shape: a rewrite of
  // an app-generated cell preserves its prior lines).
  const original = `<p>${keptLine}</p><h4>Tools</h4><ul><li>Keep this tool.</li></ul>`;
  const run = valueText => runOperationUpdate({ instruction: "Add a verified graph algorithms reference. Preserve existing sources and Tools.",
    keys: [definition.name], currentContents: { [definition.name]: original }, structure, course: { title: "Any computing course" }, planningContext: {},
    callModel: async args => {
      if (args.systemPrompt.startsWith("Resolve an instructor")) {
        const block = JSON.parse(args.syllabusPrompt).catalogue[0].targets.find(target => target.kind === "block");
        return { outcome: "plan", message: null, citationRequest: defaultCitationRequest(), operations: [{ kind: "insert_text", targetId: block.id, selectionIds: [], anchorId: null, position: "after", findText: null, mark: null, listType: null, count: 1, instruction: "Add the requested citation." }] };
      }
      if (args.systemPrompt.startsWith("Independently verify")) return { approved: true, reason: "valid", message: null };
      await args.tools.lookupBook.execute({ query: "graph algorithms" });
      const operationId = JSON.parse(args.syllabusPrompt.split("\n\nSHARED SYLLABUS CONTEXT")[0]).tasks[0].operation.id;
      return { values: [{ operationId, value: valueText }] };
    } });
  const result = await run(`${keptLine}\n${verifiedCitation}`);
  const bookIds = result.groups[0].metadata.referenceEvidence.map(record => record.bookId);
  assert.deepEqual(bookIds, ["kept-book", "graph-book"], "the kept line resolves to its catalog record, the new line to its lookup record");
  // A kept line repeated within one edit is still an in-batch duplicate.
  await assert.rejects(run(`${keptLine}\n${verifiedCitation}\n${keptLine}`),
    /must not duplicate existing or newly selected citations/);
});

test("operation planning sees the instructor-selected records so 'the selected books' resolves", async context => {
  const references = require("../src/modules/ai/references");
  context.mock.method(references, "createLookupBookTool", () => ({ description: "Fixture lookup", execute: async () => "verified evidence" }));
  context.mock.method(references, "parseCatalogEntries", () => [{ bookId: "graph-book", citation: "Author. 2024. Graph algorithms. Publisher.", title: "Graph algorithms", year: 2024 }]);
  const modulePath = require.resolve("../src/modules/ai/generation/operation-run");
  const savedModule = require.cache[modulePath];
  delete require.cache[modulePath];
  context.after(() => { if (savedModule) require.cache[modulePath] = savedModule; else delete require.cache[modulePath]; });
  const { runOperationUpdate } = require(modulePath);
  const definition = { name: "unusual_key", semantic: { id: "reference-id", role: "references", confirmed: true } };
  const structure = { variables: [definition], loops: [] };
  let planningPrompt = "";
  let resolveCalls = 0;
  await runOperationUpdate({ instruction: "Add the selected books to the references.", keys: [definition.name],
    currentContents: { [definition.name]: "<p>Original source.</p>" }, structure, course: { title: "Any computing course" }, planningContext: {},
    priorityBooks: [{ id: "kept-book", title: "Old book", publishYear: 2019, publisher: "Press", authors: [{ name: "Kept, Author" }], sourceUrls: [] }],
    callModel: async args => {
      if (args.systemPrompt.startsWith("Resolve an instructor")) {
        resolveCalls += 1;
        planningPrompt = String(args.syllabusPrompt);
        return { outcome: "plan", message: null, citationRequest: defaultCitationRequest(), operations: [{ kind: "insert_text", targetId: "missing-target", selectionIds: [], anchorId: null, position: "after", findText: null, mark: null, listType: null, count: 1, instruction: "Add the selected books." }] };
      }
      throw new Error("planning-only fixture must not generate values");
    } }).catch(() => {});
  assert.ok(resolveCalls >= 1, "the planning call ran");
  assert.ok(planningPrompt.includes("INSTRUCTOR-SELECTED CATALOG RECORDS"), "the planner sees the selected records block");
  assert.ok(planningPrompt.includes("Old book"), "the planner sees the record identity");
});

// live B1 (retest-r5): "Add the selected books to Weeks 4-5 of the Learning Plan."
// died twice at operation-text.js's anchor-uniqueness error. The model returned
// the SAME broken anchor on its one repair call, so the run never produced a
// durable proposal. A non-unique mark phrase is enough to reproduce it locally:
// the cell already cites the title, so the marked phrase repeats at apply.
test("a non-unique weekly-cell anchor falls back to whole-cell replacement without a model re-call", async () => {
  const { runOperationUpdate } = require("../src/modules/ai/generation/operation-run");
  const { composeCatalogCitation } = require("../src/modules/ai/references/catalog-format");
  const { applyOperationGroup } = require("../src/modules/ai/generation/operation-executor");
  const book = { id: "selected-net", title: "Guide to networking essentials", publishYear: 2020,
    publisher: "Cengage", authors: [{ name: "Tomsho, Greg" }], sourceTags: ["CSPC_LIBRARY"], sourceUrls: [] };
  const citation = composeCatalogCitation(book);
  const structure = { variables: [], loops: [{ name: "learning_plan", semantic: { id: "plan-id", role: "learning_plan", confirmed: true }, fields: [
    { name: "week", binding: "week_range", semantic: { confirmed: true, role: "week_range" } },
    { name: "references", binding: "references", semantic: { confirmed: true, role: "references" } },
  ] }] };
  // The draft already cites this title, so the marked phrase is repeated once
  // the value is inserted — exactly the apply-time uniqueness failure.
  const original = [{ _rowId: "r1", week: "Weeks 4-5", references: "Tomsho. 2020. Guide to networking essentials. Cengage.", _sdgIds: "[]" }];
  let valueCalls = 0;
  const events = [];
  const result = await runOperationUpdate({
    instruction: "Add the selected books to Weeks 4-5 of the Learning Plan.",
    keys: ["learning_plan"], currentContents: { learning_plan: original }, structure,
    course: { title: "Data Communications" }, planningContext: {},
    priorityBooks: [book], exclusiveBooks: true,
    onEvent: (type, message) => events.push({ type, message }),
    callModel: async args => {
      const input = JSON.parse(args.syllabusPrompt.split("\n\nSHARED SYLLABUS CONTEXT")[0]);
      if (args.systemPrompt.startsWith("Resolve an instructor")) {
        // The references column is the second cell of the weekly row.
        const cell = input.catalogue[0].rows[0].cells[1];
        return { outcome: "plan", message: null, citationRequest: defaultCitationRequest(), operations: [
          { kind: "insert_text", targetId: cell.id, selectionIds: [], anchorId: null, position: "end", findText: null,
            mark: null, listType: null, count: 1, instruction: "Add the selected citation." }] };
      }
      if (args.systemPrompt.startsWith("Independently verify")) return { approved: true, reason: "valid", message: null };
      valueCalls += 1;
      // The model insists on the broken marked value on EVERY call.
      return { values: [{ operationId: input.tasks[0].operation.id,
        value: { text: citation, marks: [{ findText: "Guide to networking essentials", mark: "italic" }] } }] };
    },
  });
  assert.equal(result.groups.length, 1, "the named-week add reaches a durable proposal");
  assert.equal(valueCalls, 1, "the fallback is deterministic: the model is NOT re-called with the same broken anchor");
  assert.ok(events.some(event => event.type === "operation_ready"), "the operation validated");
  assert.ok(!events.some(event => event.type === "failed"), "no INVALID_GENERATION failure");
  const group = result.groups[0];
  assert.equal(typeof group.changes.values[0].value, "string", "the marked value is normalized to a plain string");
  const candidate = applyOperationGroup(original, group.authorization, group.changes, structure);
  assert.match(candidate[0].references, /Guide to networking essentials/, "the selected book is present in the weekly cell");
  assert.equal(candidate[0].week, original[0].week, "the week label is unchanged");
});

// The deterministic fallback is narrowly bounded: a non-unique anchor on a
// bibliography list (not a learning-plan references cell) still fails closed,
// and so does any other validation error. Only THIS error on THIS target kind
// earns the whole-cell retry.
test("the whole-cell fallback is bounded to the anchor error on weekly reference cells", async () => {
  const { runOperationUpdate } = require("../src/modules/ai/generation/operation-run");
  const { composeCatalogCitation } = require("../src/modules/ai/references/catalog-format");
  const book = { id: "kept-book", title: "Graph algorithms", publishYear: 2024,
    publisher: "Publisher", authors: [{ name: "A. Author" }], sourceTags: ["CSPC_LIBRARY"], sourceUrls: [] };
  const citation = composeCatalogCitation(book);
  const structure = { variables: [{ name: "references", semantic: { id: "ref", role: "references", confirmed: true } }], loops: [] };
  const original = "<p>Graph algorithms. Graph algorithms.</p>";
  await assert.rejects(runOperationUpdate({
    instruction: "Add the selected book to the references.", keys: ["references"],
    currentContents: { references: original }, structure, course: { title: "Computing" }, planningContext: {},
    priorityBooks: [book], exclusiveBooks: true,
    callModel: async args => {
      const input = JSON.parse(args.syllabusPrompt.split("\n\nSHARED SYLLABUS CONTEXT")[0]);
      if (args.systemPrompt.startsWith("Resolve an instructor")) {
        const block = input.catalogue[0].targets.find(target => target.kind === "block");
        return { outcome: "plan", message: null, citationRequest: defaultCitationRequest(), operations: [
          { kind: "insert_text", targetId: block.id, selectionIds: [], anchorId: null, position: "end", findText: null,
            mark: null, listType: null, count: 1, instruction: "Add the selected citation." }] };
      }
      if (args.systemPrompt.startsWith("Independently verify")) return { approved: true, reason: "valid", message: null };
      return { values: [{ operationId: input.tasks[0].operation.id,
        value: { text: citation, marks: [{ findText: "Graph algorithms", mark: "italic" }] } }] };
    },
  }), error => {
    // Retry exhaustion now reports the REAL cause. The old canned
    // "No content changed." verdict was false for this non-diff failure.
    assert.match(error.message, /must not duplicate existing or newly selected citations/);
    assert.doesNotMatch(error.message, /No content changed/);
    return true;
  });
});

// A bibliography target takes the same deterministic fallback as a weekly
// references cell: the broken marked value is normalized once, with no
// model re-call carrying the same broken anchor (acceptance A2).
test("a non-unique bibliography anchor falls back to whole-cell replacement without a model re-call", async () => {
  const { runOperationUpdate } = require("../src/modules/ai/generation/operation-run");
  const { composeCatalogCitation } = require("../src/modules/ai/references/catalog-format");
  const book = { id: "kept-book", title: "Graph algorithms", publishYear: 2024,
    publisher: "Publisher", authors: [{ name: "A. Author" }], sourceTags: ["CSPC_LIBRARY"], sourceUrls: [] };
  const citation = composeCatalogCitation(book);
  const structure = { variables: [{ name: "references", semantic: { id: "ref", role: "references", confirmed: true } }], loops: [] };
  // A repeated NEUTRAL phrase in the bibliography cell makes the marked value's
  // findText non-unique at apply — a genuine anchor-uniqueness error. A neutral
  // phrase avoids the duplicate-source guard, which is a different gate.
  const original = "<p>Publisher. Publisher.</p>";
  let attempts = 0;
  const result = await runOperationUpdate({
    instruction: "Add the selected book to the references.", keys: ["references"],
    currentContents: { references: original }, structure, course: { title: "Computing" }, planningContext: {},
    priorityBooks: [book], exclusiveBooks: true,
    callModel: async args => {
      const input = JSON.parse(args.syllabusPrompt.split("\n\nSHARED SYLLABUS CONTEXT")[0]);
      if (args.systemPrompt.startsWith("Resolve an instructor")) {
        const block = input.catalogue[0].targets.find(target => target.kind === "block");
        return { outcome: "plan", message: null, citationRequest: defaultCitationRequest(), operations: [
          { kind: "insert_text", targetId: block.id, selectionIds: [], anchorId: null, position: "end", findText: null,
            mark: null, listType: null, count: 1, instruction: "Add the selected citation." }] };
      }
      if (args.systemPrompt.startsWith("Independently verify")) return { approved: true, reason: "valid", message: null };
      attempts += 1;
      // The model insists on the broken marked value on EVERY call.
      return { values: [{ operationId: input.tasks[0].operation.id,
        value: { text: citation, marks: [{ findText: "Publisher", mark: "italic" }] } }] };
    },
  });
  assert.equal(result.groups.length, 1);
  assert.equal(attempts, 1, "the fallback is deterministic: no repair re-call with the same broken anchor");
  assert.equal(typeof result.groups[0].changes.values[0].value, "string", "the marked value is normalized to a plain string");
});

test("a vague instruction on a references section recovers by whole-cell replacement when its anchor cannot resolve", async () => {
  const { runOperationUpdate } = require("../src/modules/ai/generation/operation-run");
  const { composeCatalogCitation } = require("../src/modules/ai/references/catalog-format");
  const { applyOperationGroup } = require("../src/modules/ai/generation/operation-executor");
  const book = { id: "vague-book", title: "Graph algorithms", publishYear: 2024,
    publisher: "Publisher", authors: [{ name: "A. Author" }], sourceTags: ["CSPC_LIBRARY"], sourceUrls: [] };
  const citation = composeCatalogCitation(book);
  const structure = { variables: [{ name: "suggested_additional_references", semantic: { id: "sar", role: "references", confirmed: true } }], loops: [] };
  const original = "<p>Publisher. Publisher.</p>";
  let valueCalls = 0;
  const result = await runOperationUpdate({
    instruction: "improve", keys: ["suggested_additional_references"],
    currentContents: { suggested_additional_references: original }, structure,
    course: { title: "Computing" }, planningContext: {},
    priorityBooks: [book], exclusiveBooks: true,
    callModel: async args => {
      const input = JSON.parse(args.syllabusPrompt.split("\n\nSHARED SYLLABUS CONTEXT")[0]);
      if (args.systemPrompt.startsWith("Resolve an instructor")) {
        const block = input.catalogue[0].targets.find(target => target.kind === "block");
        return { outcome: "plan", message: null, citationRequest: defaultCitationRequest(), operations: [
          { kind: "insert_text", targetId: block.id, selectionIds: [], anchorId: null, position: "end", findText: null,
            mark: null, listType: null, count: 1, instruction: "Improve the references text." }] };
      }
      if (args.systemPrompt.startsWith("Independently verify")) return { approved: true, reason: "valid", message: null };
      valueCalls += 1;
      // The marked phrase is repeated in the cell once inserted — the apply-time
      // uniqueness failure the vague live run hit.
      return { values: [{ operationId: input.tasks[0].operation.id,
        value: { text: citation, marks: [{ findText: "Publisher", mark: "italic" }] } }] };
    },
  });
  assert.equal(result.groups.length, 1, "the vague request recovers to a reviewable proposal");
  assert.equal(valueCalls, 1, "recovery is deterministic, not a repair re-call");
  const candidate = applyOperationGroup(original, result.groups[0].authorization, result.groups[0].changes, structure);
  assert.match(candidate, /Graph algorithms/, "the recovered candidate carries the new text");
});

test("a markup-bearing replace value on a references section recovers to plain whole-cell text", async () => {
  const { runOperationUpdate } = require("../src/modules/ai/generation/operation-run");
  const { applyOperationGroup } = require("../src/modules/ai/generation/operation-executor");
  const structure = { variables: [{ name: "suggested_additional_references", semantic: { id: "sar", role: "references", confirmed: true } }], loops: [] };
  const original = "<p>Publisher. Publisher.</p>";
  let valueCalls = 0;
  const result = await runOperationUpdate({
    instruction: "improve", keys: ["suggested_additional_references"],
    currentContents: { suggested_additional_references: original }, structure,
    course: { title: "Computing" }, planningContext: {},
    callModel: async args => {
      const input = JSON.parse(args.syllabusPrompt.split("\n\nSHARED SYLLABUS CONTEXT")[0]);
      if (args.systemPrompt.startsWith("Resolve an instructor")) {
        const block = input.catalogue[0].targets.find(target => target.kind === "block");
        return { outcome: "plan", message: null, citationRequest: defaultCitationRequest(), operations: [
          { kind: "replace_text", targetId: block.id, selectionIds: [], anchorId: null, position: "end", findText: null,
            mark: null, listType: null, count: 1, instruction: "Improve the references text." }] };
      }
      if (args.systemPrompt.startsWith("Independently verify")) return { approved: true, reason: "valid", message: null };
      valueCalls += 1;
      return { values: [{ operationId: input.tasks[0].operation.id,
        value: { text: "<p>Improved Publisher paragraph.</p>", marks: [{ findText: "Publisher", mark: "italic" }] } }] };
    },
  });
  assert.equal(result.groups.length, 1, "the markup-bearing value recovers to a reviewable proposal");
  assert.equal(valueCalls, 1, "recovery is deterministic, not a repair re-call");
  assert.equal(result.groups[0].changes.values[0].value, "Improved Publisher paragraph.", "the fallback value is plain text");
  const candidate = applyOperationGroup(original, result.groups[0].authorization, result.groups[0].changes, structure);
  assert.match(candidate, /Improved Publisher paragraph\./);
  // §60 normalization later rewrites the payload into the canonical whole-cell
  // HTML blob; proposal validation re-applies the group and must accept that
  // blob on a whole-cell replace, exactly as it does for insert.
  const { canonicalizeWholeReferenceCell } = require("../src/modules/ai/references/reference-html");
  const blob = canonicalizeWholeReferenceCell("Improved Publisher paragraph.");
  assert.ok(blob && blob !== "Improved Publisher paragraph.", "the canonical blob is formatted HTML");
  const blobGroup = structuredClone(result.groups[0]);
  blobGroup.changes.values[0].value = blob;
  const blobCandidate = applyOperationGroup(original, blobGroup.authorization, blobGroup.changes, structure);
  assert.match(blobCandidate, /Improved Publisher paragraph\./);
});

test("an unrecoverable anchor failure names the next action instead of a dead end", async () => {
  const { runOperationUpdate } = require("../src/modules/ai/generation/operation-run");
  const structure = { variables: [{ name: "authored", valueSource: "user" }], loops: [] };
  const original = "<p>Publisher. Publisher.</p>";
  await assert.rejects(runOperationUpdate({
    instruction: "improve", keys: ["authored"],
    currentContents: { authored: original }, structure, course: {}, planningContext: {},
    callModel: async args => {
      const input = JSON.parse(args.syllabusPrompt.split("\n\nSHARED SYLLABUS CONTEXT")[0]);
      if (args.systemPrompt.startsWith("Resolve an instructor")) {
        const block = input.catalogue[0].targets.find(target => target.kind === "block");
        return { outcome: "plan", message: null, citationRequest: defaultCitationRequest(), operations: [
          { kind: "insert_text", targetId: block.id, selectionIds: [], anchorId: null, position: "end", findText: null,
            mark: null, listType: null, count: 1, instruction: "Improve the text." }] };
      }
      if (args.systemPrompt.startsWith("Independently verify")) return { approved: true, reason: "valid", message: null };
      return { values: [{ operationId: input.tasks[0].operation.id,
        value: { text: "Improved paragraph. Publisher.", marks: [{ findText: "Publisher", mark: "italic" }] } }] };
    },
  }), error => {
    assert.match(error.message, /selected text range is missing or repeated/);
    assert.match(error.message, /Your saved content has not changed\./);
    assert.match(error.message, /more specific instruction that names the week or section/);
    assert.match(error.message, /improve the Week 8 objectives in the Learning Plan/);
    return true;
  });
});

// ---------------------------------------------------------------------------
// F2-BSCS value-gate fixes (§47). The retained-verbatim extension unblocked the
// exactness gate and exposed three independent upstream defects in operation-run.
// ---------------------------------------------------------------------------

test("a markup-bearing value on a non-references target ends with the named next action", async () => {
  const { runOperationUpdate } = require("../src/modules/ai/generation/operation-run");
  const structure = { variables: [{ name: "authored", valueSource: "user" }], loops: [] };
  const original = "<p>Alpha beta gamma.</p>";
  await assert.rejects(runOperationUpdate({
    instruction: "improve", keys: ["authored"],
    currentContents: { authored: original }, structure, course: {}, planningContext: {},
    callModel: async args => {
      const input = JSON.parse(args.syllabusPrompt.split("\n\nSHARED SYLLABUS CONTEXT")[0]);
      if (args.systemPrompt.startsWith("Resolve an instructor")) {
        const block = input.catalogue[0].targets.find(target => target.kind === "block");
        return { outcome: "plan", message: null, citationRequest: defaultCitationRequest(), operations: [
          { kind: "replace_text", targetId: block.id, selectionIds: [], anchorId: null, position: "end", findText: null,
            mark: null, listType: null, count: 1, instruction: "Improve the text." }] };
      }
      if (args.systemPrompt.startsWith("Independently verify")) return { approved: true, reason: "valid", message: null };
      return { values: [{ operationId: input.tasks[0].operation.id, value: "<p>Improved paragraph.</p>" }] };
    },
  }), error => {
    assert.match(error.message, /Text operations cannot introduce markup/);
    assert.match(error.message, /Your saved content has not changed\./);
    assert.match(error.message, /more specific instruction that names the week or section/);
    return true;
  });
});

test("F2-BSCS test 1: stale marks after citation normalization are dropped, not a formatting failure", async () => {
  const { runOperationUpdate } = require("../src/modules/ai/generation/operation-run");
  const { composeCatalogCitation } = require("../src/modules/ai/references/catalog-format");
  const { applyOperationGroup } = require("../src/modules/ai/generation/operation-executor");
  const bookA = { id: "book-a", title: "Alpha title book", publishYear: 2020, publisher: "Press A",
    authors: [{ name: "Alpha, A." }], sourceTags: ["CSPC_LIBRARY"], sourceUrls: [] };
  const bookB = { id: "book-b", title: "Beta title book", publishYear: 2021, publisher: "Press B",
    authors: [{ name: "Beta, B." }], sourceTags: ["CSPC_LIBRARY"], sourceUrls: [] };
  const citationA = composeCatalogCitation(bookA);
  const citationB = composeCatalogCitation(bookB);
  const structure = { variables: [], loops: [{ name: "learning_plan", semantic: { id: "plan-id", role: "learning_plan", confirmed: true }, fields: [
    { name: "week", binding: "week_range", semantic: { confirmed: true, role: "week_range" } },
    { name: "references", binding: "references", semantic: { confirmed: true, role: "references" } },
  ] }] };
  const original = [{ _rowId: "r1", week: "Weeks 1-2", references: "Existing line.", _sdgIds: "[]" }];
  const events = [];
  let valueCalls = 0;
  const result = await runOperationUpdate({
    instruction: "Add the selected books to Weeks 1-2 of the learning plan.",
    keys: ["learning_plan"], currentContents: { learning_plan: original }, structure,
    course: { title: "Computing" }, planningContext: {}, priorityBooks: [bookA, bookB],
    onEvent: (type, message) => events.push({ type, message }),
    callModel: async args => {
      const input = JSON.parse(args.syllabusPrompt.split("\n\nSHARED SYLLABUS CONTEXT")[0]);
      if (args.systemPrompt.startsWith("Resolve an instructor")) {
        const cell = input.catalogue[0].rows[0].cells[1];
        return { outcome: "plan", message: null, citationRequest: defaultCitationRequest(), operations: [
          { kind: "insert_text", targetId: cell.id, selectionIds: [], anchorId: null, position: "end", findText: null,
            mark: null, listType: null, count: 1, instruction: "Add the selected citations." }] };
      }
      if (args.systemPrompt.startsWith("Independently verify")) return { approved: true, reason: "valid", message: null };
      valueCalls += 1;
      // One selected citation is repeated. Normalization drops the repeat, so
      // the "title" mark's findText is no longer unique in the rebuilt text.
      return { values: [{ operationId: input.tasks[0].operation.id,
        value: { text: `${citationA}\n${citationB}\n${citationA}`, marks: [{ findText: "title", mark: "italic" }] } }] };
    },
  });
  assert.equal(valueCalls, 1, "the stale mark is repaired server-side, not by re-asking the model");
  assert.ok(events.some(event => event.type === "repaired"), "the repeated identity was normalized");
  assert.ok(!events.some(event => /Formatting must select a unique phrase/.test(String(event.message))), "no mark-anchoring error");
  const group = result.groups[0];
  assert.deepEqual(group.changes.values[0].value.marks, [], "the non-unique mark was dropped, not fabricated");
  const candidate = applyOperationGroup(original, group.authorization, group.changes, structure);
  assert.ok(candidate[0].references.includes(citationA), "the first selected citation is present");
  assert.ok(candidate[0].references.includes(citationB), "the second selected citation is present");
});

test("F2-BSCS test 2: partial-satisfaction repair names the missing selected book", async context => {
  const { runOperationUpdate } = require("../src/modules/ai/generation/operation-run");
  const { composeCatalogCitation } = require("../src/modules/ai/references/catalog-format");
  const { applyOperationGroup } = require("../src/modules/ai/generation/operation-executor");
  const bookLookup = require("../src/modules/book-lookup");
  context.mock.method(bookLookup, "resolveCatalogCandidates", async () => []);
  const verma = { id: "verma-id", title: "Introduction to Computing", publishYear: 2023, publisher: "Random Publications LLP",
    authors: [{ name: "Manoj Verma" }], sourceTags: ["CSPC_LIBRARY"], sourceUrls: [] };
  const patt = { id: "patt-id", title: "Introduction to computing systems", publishYear: 2020, publisher: "McGraw-Hill",
    authors: [{ name: "Patt, Yale N." }], sourceTags: ["CSPC_LIBRARY"], sourceUrls: [] };
  const vermaCitation = composeCatalogCitation(verma);
  const pattCitation = composeCatalogCitation(patt);
  const retained = `${vermaCitation}\nCampbell human line\nO'Leary human line\nIgnotofsky human line`;
  const structure = { variables: [], loops: [{ name: "learning_plan", semantic: { id: "plan-id", role: "learning_plan", confirmed: true }, fields: [
    { name: "week", binding: "week_range", semantic: { confirmed: true, role: "week_range" } },
    { name: "references", binding: "references", semantic: { confirmed: true, role: "references" } },
  ] }] };
  const original = [{ _rowId: "r1", week: "Weeks 1-2", references: retained, _sdgIds: "[]" }];
  let valueCalls = 0;
  const feedbackSeen = [];
  const result = await runOperationUpdate({
    instruction: "Use the selected books as core readings in the learning plan.",
    keys: ["learning_plan"], currentContents: { learning_plan: original }, structure,
    course: { title: "BSCS" }, planningContext: {}, priorityBooks: [verma, patt],
    callModel: async args => {
      const input = JSON.parse(args.syllabusPrompt.split("\n\nSHARED SYLLABUS CONTEXT")[0]);
      if (args.systemPrompt.startsWith("Resolve an instructor")) {
        const cell = input.catalogue[0].rows[0].cells[1];
        return { outcome: "plan", message: null, citationRequest: defaultCitationRequest(), operations: [
          { kind: "replace_text", targetId: cell.id, selectionIds: [], anchorId: null, position: "end", findText: null, mark: null,
            listType: null, count: 1, instruction: "Use the selected books as core readings." }] };
      }
      if (args.systemPrompt.startsWith("Independently verify")) return { approved: true, reason: "valid", message: null };
      valueCalls += 1;
      if (Array.isArray(input.feedback) && input.feedback.length) feedbackSeen.push(input.feedback.join(" "));
      // Attempt 1 keeps every retained line but omits Patt; attempt 2 adds Patt.
      return { values: [{ operationId: input.tasks[0].operation.id,
        value: valueCalls === 1 ? retained : `${retained}\n${pattCitation}` }] };
    },
  });
  assert.equal(valueCalls, 2, "the repair attempt ran");
  assert.ok(feedbackSeen.length >= 1, "attempt 2 carried repair feedback");
  assert.match(feedbackSeen[0], /Introduction to computing systems/, "the repair instruction names Patt's title as a required addition");
  assert.match(feedbackSeen[0], /ADD the missing selected book/, "the repair instruction frames Patt as an addition");
  const group = result.groups[0];
  const candidate = applyOperationGroup(original, group.authorization, group.changes, structure);
  assert.ok(candidate[0].references.includes(pattCitation), "Patt was added");
  assert.ok(candidate[0].references.includes(vermaCitation), "Verma was retained");
  for (const line of ["Campbell human line", "O'Leary human line", "Ignotofsky human line"]) {
    assert.ok(candidate[0].references.includes(line), `retained line kept: ${line}`);
  }
});

test("F2-BSCS test 3: retry exhaustion names the real error and week/row context, never a diff verdict", async () => {
  const { runOperationUpdate } = require("../src/modules/ai/generation/operation-run");
  const structure = { variables: [], loops: [{ name: "learning_plan", semantic: { id: "plan-id", role: "learning_plan", confirmed: true }, fields: [
    { name: "week", binding: "week_range", semantic: { confirmed: true, role: "week_range" } },
    { name: "references", binding: "references", semantic: { confirmed: true, role: "references" } },
  ] }] };
  const original = [{ _rowId: "r1", week: "Weeks 1-2", references: "Existing line.", _sdgIds: "[]" }];
  await assert.rejects(runOperationUpdate({
    instruction: "Add a source to Weeks 1-2 of the learning plan.",
    keys: ["learning_plan"], currentContents: { learning_plan: original }, structure,
    course: { title: "Computing" }, planningContext: {},
    callModel: async args => {
      const input = JSON.parse(args.syllabusPrompt.split("\n\nSHARED SYLLABUS CONTEXT")[0]);
      if (args.systemPrompt.startsWith("Resolve an instructor")) {
        const cell = input.catalogue[0].rows[0].cells[1];
        return { outcome: "plan", message: null, citationRequest: defaultCitationRequest(), operations: [
          { kind: "insert_text", targetId: cell.id, selectionIds: [], anchorId: null, position: "end", findText: null,
            mark: null, listType: null, count: 1, instruction: "Add a source." }] };
      }
      if (args.systemPrompt.startsWith("Independently verify")) return { approved: true, reason: "valid", message: null };
      throw new Error("upstream transport failure: 503");
    },
  }), error => {
    assert.match(error.message, /upstream transport failure: 503/, "the real cause is present");
    assert.match(error.message, /Weeks 1-2 \(row 1\)/, "week/row context is present");
    assert.doesNotMatch(error.message, /No content changed/, "no fabricated diff verdict");
    return true;
  });
});

test("F2-BSCS test 4: the genuine no-change diff verdict is unchanged", async () => {
  const { runOperationUpdate } = require("../src/modules/ai/generation/operation-run");
  const structure = { variables: [{ name: "authored", valueSource: "user" }], loops: [] };
  const original = "<p>Unchanged line.</p>";
  await assert.rejects(runOperationUpdate({
    instruction: "Rewrite this line.", keys: ["authored"],
    currentContents: { authored: original }, structure, course: {}, planningContext: {},
    callModel: async args => {
      const input = JSON.parse(args.syllabusPrompt.split("\n\nSHARED SYLLABUS CONTEXT")[0]);
      if (args.systemPrompt.startsWith("Resolve an instructor")) {
        const block = input.catalogue[0].targets.find(target => target.kind === "block");
        return { outcome: "plan", message: null, citationRequest: defaultCitationRequest(), operations: [
          { kind: "replace_text", targetId: block.id, selectionIds: [], anchorId: null, position: "end", findText: null, mark: null,
            listType: null, count: 1, instruction: "Rewrite the line." }] };
      }
      if (args.systemPrompt.startsWith("Independently verify")) return { approved: true, reason: "valid", message: null };
      return { values: [{ operationId: input.tasks[0].operation.id, value: "Unchanged line." }] };
    },
  }), error => {
    assert.match(error.message, /No content changed/, "genuine diff keeps the reserved verdict");
    assert.match(error.message, /did not change the selected content/, "genuine diff keeps the original message");
    return true;
  });
});

// ---------------------------------------------------------------------------
// F2-BSCS fix 4 (§47): the insert_text value-identity gate now exempts a line
// that is LITERALLY PRESENT in the pre-edit cell ("keep verbatim, verify only
// the new", mirroring the finalizer's retained partition). A retained human
// DOCX line that resolves to no catalog record passes; a NEW line still faces
// the full verifiedCitations exact-match requirement and the anti-fabrication
// guard, unchanged.
// ---------------------------------------------------------------------------

function planLearningPlanCellInsert(input, instruction = "Add the selected book to Weeks 1-2 of the learning plan.") {
  const cell = input.catalogue[0].rows[0].cells[1];
  return { outcome: "plan", message: null, citationRequest: defaultCitationRequest(), operations: [
    { kind: "insert_text", targetId: cell.id, selectionIds: [], anchorId: null, position: "end", findText: null,
      mark: null, listType: null, count: 1, instruction }] };
}

function planStructure() {
  return { variables: [], loops: [{ name: "learning_plan", semantic: { id: "plan-id", role: "learning_plan", confirmed: true }, fields: [
    { name: "week", binding: "week_range", semantic: { confirmed: true, role: "week_range" } },
    { name: "references", binding: "references", semantic: { confirmed: true, role: "references" } },
  ] }] };
}

test("F2-BSCS test 5: a retained human line passes the value gate while a new selected-book line is still verified", async context => {
  const { runOperationUpdate } = require("../src/modules/ai/generation/operation-run");
  const { composeCatalogCitation } = require("../src/modules/ai/references/catalog-format");
  const { applyOperationGroup } = require("../src/modules/ai/generation/operation-executor");
  const bookLookup = require("../src/modules/book-lookup");
  context.mock.method(bookLookup, "resolveCatalogCandidates", async () => []);
  const humanLine = "Human-authored reference, Jones, 1999. Some Press.";
  const bookB = { id: "book-b", title: "Beta title book", publishYear: 2021, publisher: "Press B",
    authors: [{ name: "Beta, B." }], sourceTags: ["CSPC_LIBRARY"], sourceUrls: [] };
  const betaCitation = composeCatalogCitation(bookB);
  const structure = planStructure();
  const original = [{ _rowId: "r1", week: "Weeks 1-2", references: humanLine, _sdgIds: "[]" }];
  const result = await runOperationUpdate({
    instruction: "Add the selected book to Weeks 1-2 of the learning plan.",
    keys: ["learning_plan"], currentContents: { learning_plan: original }, structure,
    course: { title: "Computing" }, planningContext: {}, priorityBooks: [bookB],
    callModel: async args => {
      const input = JSON.parse(args.syllabusPrompt.split("\n\nSHARED SYLLABUS CONTEXT")[0]);
      if (args.systemPrompt.startsWith("Resolve an instructor")) return planLearningPlanCellInsert(input);
      if (args.systemPrompt.startsWith("Independently verify")) return { approved: true, reason: "valid", message: null };
      return { values: [{ operationId: input.tasks[0].operation.id, value: `${humanLine}\n${betaCitation}` }] };
    },
  });
  const group = result.groups[0];
  const evidence = group.metadata.referenceEvidence ?? [];
  assert.equal(evidence.length, 1, "only the new selected book is recorded as verified evidence");
  assert.equal(evidence[0].bookId, bookB.id);
  assert.equal(evidence[0].renderedCitation, betaCitation);
  const candidate = applyOperationGroup(original, group.authorization, group.changes, structure);
  assert.ok(candidate[0].references.includes(humanLine), "retained human line kept verbatim");
  assert.ok(candidate[0].references.includes(betaCitation), "new selected book added");
});

test("F2-BSCS test 6: a NEW invented line still fails the value gate beside a retained line", async context => {
  const { runOperationUpdate } = require("../src/modules/ai/generation/operation-run");
  const bookLookup = require("../src/modules/book-lookup");
  context.mock.method(bookLookup, "resolveCatalogCandidates", async () => []);
  const humanLine = "Human-authored reference, Jones, 1999. Some Press.";
  const inventedLine = "Invented, A. (2024). A fabricated title. Nowhere Press.";
  const bookB = { id: "book-b", title: "Beta title book", publishYear: 2021, publisher: "Press B",
    authors: [{ name: "Beta, B." }], sourceTags: ["CSPC_LIBRARY"], sourceUrls: [] };
  const structure = planStructure();
  const original = [{ _rowId: "r1", week: "Weeks 1-2", references: humanLine, _sdgIds: "[]" }];
  await assert.rejects(runOperationUpdate({
    instruction: "Add the selected book to Weeks 1-2 of the learning plan.",
    keys: ["learning_plan"], currentContents: { learning_plan: original }, structure,
    course: { title: "Computing" }, planningContext: {}, priorityBooks: [bookB],
    callModel: async args => {
      const input = JSON.parse(args.syllabusPrompt.split("\n\nSHARED SYLLABUS CONTEXT")[0]);
      if (args.systemPrompt.startsWith("Resolve an instructor")) return planLearningPlanCellInsert(input);
      if (args.systemPrompt.startsWith("Independently verify")) return { approved: true, reason: "valid", message: null };
      // The retained human line is exempt; the invented NEW line is not.
      return { values: [{ operationId: input.tasks[0].operation.id, value: `${humanLine}\n${inventedLine}` }] };
    },
  }), error => {
    assert.match(error.message, /preserve verified catalog titles, years and bibliographic facts/, "anti-fabrication gate unchanged for new lines");
    assert.match(error.message, /A fabricated title/, "the invented entry is named for repair");
    return true;
  });
});

test("F2-BSCS test 7: retained-line exemption lets the missing-selected-book steering fire on an unchanged-cell re-emission", async context => {
  const { runOperationUpdate } = require("../src/modules/ai/generation/operation-run");
  const { composeCatalogCitation } = require("../src/modules/ai/references/catalog-format");
  const { applyOperationGroup } = require("../src/modules/ai/generation/operation-executor");
  const bookLookup = require("../src/modules/book-lookup");
  context.mock.method(bookLookup, "resolveCatalogCandidates", async () => []);
  const verma = { id: "verma-id", title: "Introduction to Computing", publishYear: 2023, publisher: "Random Publications LLP",
    authors: [{ name: "Manoj Verma" }], sourceTags: ["CSPC_LIBRARY"], sourceUrls: [] };
  const patt = { id: "patt-id", title: "Introduction to computing systems", publishYear: 2020, publisher: "McGraw-Hill",
    authors: [{ name: "Patt, Yale N." }], sourceTags: ["CSPC_LIBRARY"], sourceUrls: [] };
  const vermaCitation = composeCatalogCitation(verma);
  const pattCitation = composeCatalogCitation(patt);
  const retained = `${vermaCitation}\nCampbell human line\nO'Leary human line\nIgnotofsky human line`;
  const structure = planStructure();
  const original = [{ _rowId: "r1", week: "Weeks 1-2", references: retained, _sdgIds: "[]" }];
  let valueCalls = 0;
  const feedbackSeen = [];
  const result = await runOperationUpdate({
    instruction: "Add the selected books to Weeks 1-2 of the learning plan.",
    keys: ["learning_plan"], currentContents: { learning_plan: original }, structure,
    course: { title: "BSCS" }, planningContext: {}, priorityBooks: [verma, patt],
    callModel: async args => {
      const input = JSON.parse(args.syllabusPrompt.split("\n\nSHARED SYLLABUS CONTEXT")[0]);
      if (args.systemPrompt.startsWith("Resolve an instructor")) return planLearningPlanCellInsert(input, "Use the selected books as core readings.");
      if (args.systemPrompt.startsWith("Independently verify")) return { approved: true, reason: "valid", message: null };
      valueCalls += 1;
      if (Array.isArray(input.feedback) && input.feedback.length) feedbackSeen.push(input.feedback.join(" "));
      // Attempt 1 re-emits the cell verbatim (Patt still missing); attempt 2 adds Patt.
      return { values: [{ operationId: input.tasks[0].operation.id,
        value: valueCalls === 1 ? retained : `${retained}\n${pattCitation}` }] };
    },
  });
  assert.equal(valueCalls, 2, "the missing-selected-book repair ran");
  assert.ok(feedbackSeen.length >= 1, "attempt 2 carried repair feedback");
  assert.match(feedbackSeen[0], /Introduction to computing systems/, "repair names the missing Patt title");
  assert.match(feedbackSeen[0], /ADD the missing selected book/, "repair frames Patt as an addition");
  const group = result.groups[0];
  const candidate = applyOperationGroup(original, group.authorization, group.changes, structure);
  assert.ok(candidate[0].references.includes(pattCitation), "Patt was added");
  for (const line of [vermaCitation, "Campbell human line", "O'Leary human line", "Ignotofsky human line"]) {
    assert.ok(candidate[0].references.includes(line), `retained line kept: ${line}`);
  }
});

// Live Nov-2026 probes: "use it as reference" planned only content edits and
// the value stage failed with an opaque target error; a web value echoing the
// existing citation failed the one-source-per-line gate. Both are fixed at
// the planner/value contract, not by cleaning up a finished proposal.
const WEB_PLAN_LOOP = { name: "plan", label: "Learning Plan", semantic: { id: "plan-id", role: "learning_plan", confirmed: true }, fields: [
  { name: "topic", label: "Content Area", semantic: { role: "learning_content", confirmed: true } },
  { name: "resources_materials", label: "Resources", semantic: { role: "resources", confirmed: true } },
  { name: "refs", label: "References", semantic: { role: "references", confirmed: true } },
] };

function stubWebRecords(context, records) {
  const list = Array.isArray(records) ? records : records ? [records] : [];
  const webReferences = require("../src/modules/ai/references/web-reference-tools");
  context.mock.method(webReferences, "webReferenceCapability", () => true);
  context.mock.method(webReferences, "createWebReferenceTools", () => ({ tools: {}, records: new Map(list.map(record => [record.refId, record])) }));
  const modulePath = require.resolve("../src/modules/ai/generation/operation-run");
  const savedModule = require.cache[modulePath];
  delete require.cache[modulePath];
  context.after(() => { if (savedModule) require.cache[modulePath] = savedModule; else delete require.cache[modulePath]; });
  return require(modulePath).runOperationUpdate;
}

test("a web citation request cannot plan only resources/content edits", async context => {
  const runOperationUpdate = stubWebRecords(context);
  const structure = { variables: [], loops: [WEB_PLAN_LOOP] };
  const baseline = { plan: [{ topic: "Orientation", resources_materials: "<p>Slides</p>", refs: "<p>Existing. 2024. Book. Press.</p>" }] };
  let valueStageCalls = 0;
  await assert.rejects(() => runOperationUpdate({ instruction: "find the memorandum online and use it as reference for week 1", keys: ["plan"],
    currentContents: baseline, structure, course: { title: "IT" }, planningContext: {}, callModel: async args => {
      const input = JSON.parse(args.syllabusPrompt.split("\n\nSHARED SYLLABUS CONTEXT")[0]);
      if (args.systemPrompt.startsWith("Resolve an instructor")) {
        const cell = input.catalogue[0].rows[0].cells.find(candidate => candidate.label === "Resources");
        assert.ok(cell, "resources cell is present but is not a reference target");
        return { outcome: "plan", message: null, citationRequest: defaultCitationRequest(), webReferencesRequested: true,
          operations: [{ kind: "insert_text", targetId: cell.id, selectionIds: [], anchorId: null, position: "end", findText: null,
            mark: null, listType: null, count: 1, instruction: "Add the verified memorandum." }] };
      }
      if (args.systemPrompt.startsWith("Independently verify")) return { approved: true, reason: "valid", message: null };
      valueStageCalls++;
      return { values: [] };
    } }), /could not be planned as a citation insertion on the mapped references cell/);
  assert.equal(valueStageCalls, 0, "the bad target never reaches the value stage");
});

test("a web insert accepts one new line with one sourceId and strips an echoed existing citation", async context => {
  const { createHash } = require("node:crypto");
  const url = "https://ched.example.org/memo";
  const content = "CHED memorandum on responsible AI use and GAD policy for computing courses.";
  const record = { kind: "web", refId: `W${createHash("sha256").update(url).digest("hex")}`, title: "CHED memorandum", url,
    content, contentHash: createHash("sha256").update(content).digest("hex"), retrievedAt: "2026-11-29T00:00:00.000Z" };
  const citation = `${record.title}. (n.d.). ${record.url}`;
  const existing = "Existing. 2024. Book. Press.";
  const runOperationUpdate = stubWebRecords(context, record);
  const structure = { variables: [], loops: [WEB_PLAN_LOOP] };
  const baseline = { plan: [{ topic: "Orientation", resources_materials: "<p>Slides</p>", refs: `<p>${existing}</p>` }] };
  const result = await runOperationUpdate({ instruction: "find the memorandum online and use it as reference for week 1", keys: ["plan"],
    currentContents: baseline, structure, course: { title: "IT" }, planningContext: {}, callModel: async args => {
      const input = JSON.parse(args.syllabusPrompt.split("\n\nSHARED SYLLABUS CONTEXT")[0]);
      if (args.systemPrompt.startsWith("Resolve an instructor")) {
        const cell = input.catalogue[0].rows[0].cells.find(candidate => candidate.label === "References");
        return { outcome: "plan", message: null, citationRequest: defaultCitationRequest(), webReferencesRequested: true,
          operations: [{ kind: "insert_text", targetId: cell.id, selectionIds: [], anchorId: null, position: "end", findText: null,
            mark: null, listType: null, count: 1, instruction: "Add the verified memorandum as a new citation only." }] };
      }
      if (args.systemPrompt.startsWith("Independently verify")) return { approved: true, reason: "valid", message: null };
      const value = { text: `${existing}\n${citation}`, marks: [], sourceIds: [record.refId] };
      return { values: [{ operationId: input.tasks[0].operation.id, value }] };
    } });
  const value = result.groups[0].changes.values[0].value;
  assert.equal(value.text, citation, "the echoed existing citation is not treated as a new addition");
  assert.equal(result.groups[0].metadata.referenceEvidence[0].refId, record.refId);
});

test("a web insert still fails when its single line is only the existing citation", async context => {
  const { createHash } = require("node:crypto");
  const url = "https://ched.example.org/memo-fail";
  const content = "CHED memorandum on responsible AI use and GAD policy.";
  const record = { kind: "web", refId: `W${createHash("sha256").update(url).digest("hex")}`, title: "CHED memo", url,
    content, contentHash: createHash("sha256").update(content).digest("hex"), retrievedAt: "2026-11-29T00:00:00.000Z" };
  const runOperationUpdate = stubWebRecords(context, record);
  const structure = { variables: [], loops: [WEB_PLAN_LOOP] };
  const existing = "Existing. 2024. Book. Press.";
  const baseline = { plan: [{ topic: "Orientation", resources_materials: "<p>Slides</p>", refs: `<p>${existing}</p>` }] };
  await assert.rejects(() => runOperationUpdate({ instruction: "find the memorandum online and use it as reference for week 1", keys: ["plan"],
    currentContents: baseline, structure, course: { title: "IT" }, planningContext: {}, callModel: async args => {
      const input = JSON.parse(args.syllabusPrompt.split("\n\nSHARED SYLLABUS CONTEXT")[0]);
      if (args.systemPrompt.startsWith("Resolve an instructor")) {
        const cell = input.catalogue[0].rows[0].cells.find(candidate => candidate.label === "References");
        return { outcome: "plan", message: null, citationRequest: defaultCitationRequest(), webReferencesRequested: true,
          operations: [{ kind: "insert_text", targetId: cell.id, selectionIds: [], anchorId: null, position: "end", findText: null,
            mark: null, listType: null, count: 1, instruction: "Add the verified memorandum as a new citation only." }] };
      }
      if (args.systemPrompt.startsWith("Independently verify")) return { approved: true, reason: "valid", message: null };
      return { values: [{ operationId: input.tasks[0].operation.id, value: { text: existing, marks: [], sourceIds: [record.refId] } }] };
    } }), /adds exactly 1 new citation line/);
});

// Live Dec-2026 probe: asking for reference groups without book IDs ended in
// "Return exactly one verified source ID per new citation line" even though the
// model had fetched each page — it put the URL in the line and omitted or
// truncated sourceIds. The verified record, not the positional list, decides.
test("a web insert pairs citation lines to verified records by URL when sourceIds are omitted", async context => {
  const ched = webRecord("https://ched.example.org/memo-url", "CHED memorandum", "CHED memorandum on responsible AI use in computing courses.");
  const cope = webRecord("http://publicationethics.example.org/guidelines/", "COPE guidelines", "COPE guidelines on publication ethics for authors.");
  const runOperationUpdate = stubWebRecords(context, [ched, cope]);
  const structure = { variables: [], loops: [WEB_PLAN_LOOP] };
  const baseline = { plan: [{ topic: "Orientation", resources_materials: "<p>Slides</p>", refs: "<p>Existing. 2024. Book. Press.</p>" }] };
  const result = await runOperationUpdate({ instruction: "add the CHED memorandum and COPE guidelines as references for week 1", keys: ["plan"],
    currentContents: baseline, structure, course: { title: "IT" }, planningContext: {}, callModel: async args => {
      const input = JSON.parse(args.syllabusPrompt.split("\n\nSHARED SYLLABUS CONTEXT")[0]);
      if (args.systemPrompt.startsWith("Resolve an instructor")) {
        const cell = input.catalogue[0].rows[0].cells.find(candidate => candidate.label === "References");
        return { outcome: "plan", message: null, citationRequest: defaultCitationRequest(), webReferencesRequested: true,
          operations: [{ kind: "insert_text", targetId: cell.id, selectionIds: [], anchorId: null, position: "end", findText: null,
            mark: null, listType: null, count: 2, instruction: "Add both verified sources as new citation lines." }] };
      }
      if (args.systemPrompt.startsWith("Independently verify")) return { approved: true, reason: "valid", message: null };
      const text = `${ched.title}. (n.d.). ${ched.url}\n${cope.title}. (n.d.). ${cope.url}`;
      return { values: [{ operationId: input.tasks[0].operation.id, value: { text, marks: [] } }] };
    } });
  const value = result.groups[0].changes.values[0].value;
  assert.match(value.text, /CHED memorandum/);
  assert.match(value.text, /COPE guidelines/);
  assert.deepEqual(result.groups[0].metadata.referenceEvidence.map(entry => entry.refId).sort(), [ched.refId, cope.refId].sort());
});

test("a web insert recovers every verified record when sourceIds are misaligned", async context => {
  const ched = webRecord("https://ched.example.org/memo-short", "CHED memorandum", "CHED memorandum on responsible AI use in computing courses.");
  const cope = webRecord("https://publicationethics.example.org/guidelines-short", "COPE guidelines", "COPE guidelines on publication ethics for authors.");
  const runOperationUpdate = stubWebRecords(context, [ched, cope]);
  const structure = { variables: [], loops: [WEB_PLAN_LOOP] };
  const baseline = { plan: [{ topic: "Orientation", resources_materials: "<p>Slides</p>", refs: "<p>Existing. 2024. Book. Press.</p>" }] };
  const result = await runOperationUpdate({ instruction: "add the CHED memorandum and COPE guidelines as references for week 1", keys: ["plan"],
    currentContents: baseline, structure, course: { title: "IT" }, planningContext: {}, callModel: async args => {
      const input = JSON.parse(args.syllabusPrompt.split("\n\nSHARED SYLLABUS CONTEXT")[0]);
      if (args.systemPrompt.startsWith("Resolve an instructor")) {
        const cell = input.catalogue[0].rows[0].cells.find(candidate => candidate.label === "References");
        return { outcome: "plan", message: null, citationRequest: defaultCitationRequest(), webReferencesRequested: true,
          operations: [{ kind: "insert_text", targetId: cell.id, selectionIds: [], anchorId: null, position: "end", findText: null,
            mark: null, listType: null, count: 2, instruction: "Add both verified sources as new citation lines." }] };
      }
      if (args.systemPrompt.startsWith("Independently verify")) return { approved: true, reason: "valid", message: null };
      const text = `${cope.title}. (n.d.). ${cope.url}\n${ched.title}. (n.d.). ${ched.url}`;
      return { values: [{ operationId: input.tasks[0].operation.id, value: { text, marks: [], sourceIds: [cope.refId] } }] };
    } });
  const evidence = result.groups[0].metadata.referenceEvidence.map(entry => entry.refId).sort();
  assert.deepEqual(evidence, [ched.refId, cope.refId].sort());
});

// Live Dec-2026 probe: the model returned the requested subgroup heading as the
// first line of a bibliography insert and one verified line after it. The label
// names no source, so only citation lines carry the one-ID-per-line contract.
const REFS_SECTION = { name: "suggested_additional_references", label: "Suggested Additional References", valueSource: "user",
  resourceContent: "references", semantic: { id: "refs-id", role: "references", confirmed: true } };

test("a bibliography insert accepts the requested subgroup heading beside a verified citation", async context => {
  const ched = webRecord("https://ched.example.org/memo-heading", "CHED memorandum", "CHED memorandum on responsible AI use in computing courses.");
  const runOperationUpdate = stubWebRecords(context, ched);
  const structure = { variables: [REFS_SECTION], loops: [] };
  const result = await runOperationUpdate({ instruction: "add the Professional Organizations and Standards group with the CHED memorandum", keys: ["suggested_additional_references"],
    currentContents: { suggested_additional_references: "" }, structure, course: { title: "IT" }, planningContext: {}, callModel: async args => {
      const input = JSON.parse(args.syllabusPrompt.split("\n\nSHARED SYLLABUS CONTEXT")[0]);
      if (args.systemPrompt.startsWith("Resolve an instructor")) {
        return { outcome: "plan", message: null, citationRequest: defaultCitationRequest(), webReferencesRequested: true,
          operations: [{ kind: "insert_text", targetId: input.catalogue[0].id, selectionIds: [], anchorId: null, position: "end", findText: null,
            mark: null, listType: null, count: 1, instruction: "Add the group heading and the verified CHED citation." }] };
      }
      if (args.systemPrompt.startsWith("Independently verify")) return { approved: true, reason: "valid", message: null };
      const text = `Professional Organizations and Standards\n${webCitation(ched)}`;
      return { values: [{ operationId: input.tasks[0].operation.id, value: { text, marks: [], sourceIds: [ched.refId] } }] };
    } });
  const value = result.groups[0].changes.values[0].value;
  assert.match(value.text, /Professional Organizations and Standards/);
  assert.match(value.text, /CHED memorandum/);
  assert.deepEqual(result.groups[0].metadata.referenceEvidence.map(entry => entry.refId), [ched.refId],
    "the heading is not reported as a verified source");
});

test("a bibliography group block keeps several entries per named subgroup", async context => {
  const doaj = webRecord("https://doaj.example.org/about", "About DOAJ", "DOAJ is a community-curated directory of open access journals.");
  const eric = webRecord("https://eric.example.org/", "ERIC - Education Resources Information Center", "ERIC is an online library of education research and information.");
  const runOperationUpdate = stubWebRecords(context, [doaj, eric]);
  const structure = { variables: [REFS_SECTION], loops: [] };
  const groupThemes = [{ text: "Professional Organizations and Standards", role: "theme" },
    { text: "Scholarly Databases and Digital Libraries", role: "theme" }];
  const result = await runOperationUpdate({ instruction: "add the named reference groups", keys: ["suggested_additional_references"],
    currentContents: { suggested_additional_references: "" }, structure, course: { title: "IT" }, planningContext: {}, callModel: async args => {
      const input = JSON.parse(args.syllabusPrompt.split("\n\nSHARED SYLLABUS CONTEXT")[0]);
      if (args.systemPrompt.startsWith("Resolve an instructor")) {
        return { outcome: "plan", message: null, citationRequest: defaultCitationRequest(), webReferencesRequested: true, themes: groupThemes,
          operations: [{ kind: "insert_text", targetId: input.catalogue[0].id, selectionIds: [], anchorId: null, position: "end", findText: null,
            mark: null, listType: null, count: 1, instruction: "Add the named groups with one verified source each." }] };
      }
      if (args.systemPrompt.startsWith("Independently verify")) return { approved: true, reason: "valid", message: null };
      const text = `Scholarly Databases and Digital Libraries\n${webCitation(doaj)}\n${webCitation(eric)}`;
      return { values: [{ operationId: input.tasks[0].operation.id, value: { text, marks: [], sourceIds: [doaj.refId, eric.refId] } }] };
    } });
  const value = result.groups[0].changes.values[0].value;
  assert.match(value.text, /Scholarly Databases and Digital Libraries/);
  assert.deepEqual(result.groups[0].metadata.referenceEvidence.map(entry => entry.refId), [doaj.refId, eric.refId]);
});

// Live Dec-2026: three separate insert_text operations on the same bibliography
// cell cannot append — the second whole-cell value replaces the first group, and
// the executor reports the target as stale. One block insert instead.
test("a bibliography group request is planned as one block insert", async context => {
  const ched = webRecord("https://ched.example.org/coalesce", "CHED memorandum", "CHED memorandum on responsible AI use in computing courses.");
  const eric = webRecord("https://eric.example.org/coalesce", "ERIC - Education Resources Information Center", "ERIC is an online library of education research.");
  const runOperationUpdate = stubWebRecords(context, [ched, eric]);
  const structure = { variables: [REFS_SECTION], loops: [] };
  let taskCount = null;
  const result = await runOperationUpdate({ instruction: "add the Professional Organizations and Scholarly Databases groups", keys: ["suggested_additional_references"],
    currentContents: { suggested_additional_references: "" }, structure, course: { title: "IT" }, planningContext: {}, callModel: async args => {
      const input = JSON.parse(args.syllabusPrompt.split("\n\nSHARED SYLLABUS CONTEXT")[0]);
      if (args.systemPrompt.startsWith("Resolve an instructor")) {
        const targetId = input.catalogue[0].id;
        return { outcome: "plan", message: null, citationRequest: defaultCitationRequest(), webReferencesRequested: true,
          themes: [{ text: "Professional Organizations and Standards", role: "theme" }, { text: "Scholarly Databases and Digital Libraries", role: "theme" }],
          operations: ["Add the Professional Organizations group.", "Add the Scholarly Databases group.", "Add both group headings."].map(instruction => ({
            kind: "insert_text", targetId, selectionIds: [], anchorId: null, position: "after", findText: null,
            mark: null, listType: null, count: 1, instruction })) };
      }
      if (args.systemPrompt.startsWith("Independently verify")) return { approved: true, reason: "valid", message: null };
      taskCount = input.tasks.length;
      assert.ok(input.rules.some(rule => /organization, service or document name/.test(rule)),
        "the label rule steers entity names over page chrome");
      const text = `Professional Organizations and Standards\n${webCitation(ched)}\nScholarly Databases and Digital Libraries\n${webCitation(eric)}`;
      return { values: [{ operationId: input.tasks[0].operation.id, value: { text, marks: [], sourceIds: [ched.refId, eric.refId] } }] };
    } });
  assert.equal(taskCount, 1, "the three planned subgroup inserts are one authorized operation");
  assert.equal(result.groups[0].metadata.operations.length, 1);
  assert.deepEqual(result.groups[0].metadata.referenceEvidence.map(entry => entry.refId), [ched.refId, eric.refId]);
});

test("a rejected bibliography value is repaired on the retry", async context => {
  const ched = webRecord("https://ched.example.org/memo-retry", "CHED memorandum", "CHED memorandum on responsible AI use in computing courses.");
  const cope = webRecord("https://cope.example.org/retry", "COPE guidelines", "COPE guidelines on publication ethics for authors.");
  const runOperationUpdate = stubWebRecords(context, [ched, cope]);
  const { createCitationLedger } = require("../src/modules/ai/references/citation-ledger");
  const structure = { variables: [REFS_SECTION], loops: [] };
  let values = 0;
  const result = await runOperationUpdate({ instruction: "add reference subgroups from CHED and COPE", keys: ["suggested_additional_references"],
    citationLedger: createCitationLedger(),
    currentContents: { suggested_additional_references: "" }, structure, course: { title: "IT" }, planningContext: {}, callModel: async args => {
      const input = JSON.parse(args.syllabusPrompt.split("\n\nSHARED SYLLABUS CONTEXT")[0]);
      if (args.systemPrompt.startsWith("Resolve an instructor")) {
        return { outcome: "plan", message: null, citationRequest: defaultCitationRequest(), webReferencesRequested: true,
          themes: [{ text: "Professional Organizations and Standards", role: "theme" }, { text: "Scholarly Databases and Digital Libraries", role: "theme" }],
          operations: [{ kind: "insert_text", targetId: input.catalogue[0].id, selectionIds: [], anchorId: null, position: "end", findText: null,
            mark: null, listType: null, count: 2, instruction: "Add the verified CHED and COPE citations." }] };
      }
      if (args.systemPrompt.startsWith("Independently verify")) return { approved: true, reason: "valid", message: null };
      values++;
      const text = values === 1
        ? `${webCitation(ched)}\nUnverified placeholder line.`
        : `${webCitation(ched)}\n${webCitation(cope)}`;
      return { values: [{ operationId: input.tasks[0].operation.id, value: { text, marks: [], sourceIds: [ched.refId, cope.refId] } }] };
    } });
  assert.equal(values, 2, "the first attempt was rejected through the repair path");
  assert.deepEqual(result.groups[0].metadata.referenceEvidence.map(entry => entry.refId), [ched.refId, cope.refId]);
});

test("the subgroup-heading exemption never admits a fabricated citation line", async context => {
  const ched = webRecord("https://ched.example.org/memo-heading-fail", "CHED memorandum", "CHED memorandum on responsible AI use in computing courses.");
  const runOperationUpdate = stubWebRecords(context, ched);
  const structure = { variables: [REFS_SECTION], loops: [] };
  await assert.rejects(() => runOperationUpdate({ instruction: "add the Professional Organizations and Standards group", keys: ["suggested_additional_references"],
    currentContents: { suggested_additional_references: "" }, structure, course: { title: "IT" }, planningContext: {}, callModel: async args => {
      const input = JSON.parse(args.syllabusPrompt.split("\n\nSHARED SYLLABUS CONTEXT")[0]);
      if (args.systemPrompt.startsWith("Resolve an instructor")) {
        return { outcome: "plan", message: null, citationRequest: defaultCitationRequest(), webReferencesRequested: true,
          operations: [{ kind: "insert_text", targetId: input.catalogue[0].id, selectionIds: [], anchorId: null, position: "end", findText: null,
            mark: null, listType: null, count: 1, instruction: "Add the group heading and the verified CHED citation." }] };
      }
      if (args.systemPrompt.startsWith("Independently verify")) return { approved: true, reason: "valid", message: null };
      const text = `Professional Organizations and Standards\nInvented Journal. 2021. Fake Press.`;
      return { values: [{ operationId: input.tasks[0].operation.id, value: { text, marks: [], sourceIds: [ched.refId] } }] };
    } }), /Return exactly one verified source ID per new citation line|Use a verified source ID and a display name/);
});

test("a web insert still fails when a new citation line names no verified destination", async context => {
  const ched = webRecord("https://ched.example.org/memo-unpaired", "CHED memorandum", "CHED memorandum on responsible AI use in computing courses.");
  const runOperationUpdate = stubWebRecords(context, ched);
  const structure = { variables: [], loops: [WEB_PLAN_LOOP] };
  const baseline = { plan: [{ topic: "Orientation", resources_materials: "<p>Slides</p>", refs: "<p>Existing. 2024. Book. Press.</p>" }] };
  await assert.rejects(() => runOperationUpdate({ instruction: "add the CHED memorandum and another reference for week 1", keys: ["plan"],
    currentContents: baseline, structure, course: { title: "IT" }, planningContext: {}, callModel: async args => {
      const input = JSON.parse(args.syllabusPrompt.split("\n\nSHARED SYLLABUS CONTEXT")[0]);
      if (args.systemPrompt.startsWith("Resolve an instructor")) {
        const cell = input.catalogue[0].rows[0].cells.find(candidate => candidate.label === "References");
        return { outcome: "plan", message: null, citationRequest: defaultCitationRequest(), webReferencesRequested: true,
          operations: [{ kind: "insert_text", targetId: cell.id, selectionIds: [], anchorId: null, position: "end", findText: null,
            mark: null, listType: null, count: 2, instruction: "Add both verified sources as new citation lines." }] };
      }
      if (args.systemPrompt.startsWith("Independently verify")) return { approved: true, reason: "valid", message: null };
      const text = `${ched.title}. (n.d.). ${ched.url}\nInvented source without a verified page.`;
      return { values: [{ operationId: input.tasks[0].operation.id, value: { text, marks: [] } }] };
    } }), /Return exactly one verified source ID per new citation line/);
});

test("a bare based-on-guidelines request with no citation insert clears the web flag", async context => {
  const runOperationUpdate = stubWebRecords(context);
  const structure = { variables: [], loops: [WEB_PLAN_LOOP] };
  const baseline = { plan: [{ topic: "Orientation", resources_materials: "<p>Slides</p>", refs: "<p>Existing. 2024. Book. Press.</p>" }] };
  let valueRules = "";
  const result = await runOperationUpdate({ instruction: "based on CHED guidelines", keys: ["plan"],
    currentContents: baseline, structure, course: { title: "IT" }, planningContext: {}, callModel: async args => {
      const input = JSON.parse(args.syllabusPrompt.split("\n\nSHARED SYLLABUS CONTEXT")[0]);
      if (args.systemPrompt.startsWith("Resolve an instructor")) {
        const cell = input.catalogue[0].rows[0].cells.find(candidate => candidate.label === "Content Area");
        return { outcome: "plan", message: null, citationRequest: defaultCitationRequest(), webReferencesRequested: true,
          operations: [{ kind: "insert_text", targetId: cell.id, selectionIds: [], anchorId: null, position: "end", findText: null,
            mark: null, listType: null, count: 1, instruction: "Add responsible AI use to the topic." }] };
      }
      if (args.systemPrompt.startsWith("Independently verify")) return { approved: true, reason: "valid", message: null };
      valueRules = args.syllabusPrompt;
      return { values: [{ operationId: input.tasks[0].operation.id, value: "Orientation with responsible AI use" }] };
    } });
  assert.doesNotMatch(valueRules, /explicitly authorizes ONLINE reference additions/);
  assert.equal(result.groups.length, 1, "the authorized content edit still produces a proposal");
});

// Web-only planner semantics: counts and themes come from the model plan, not
// from a global concept regex. Issuer/document entries never become themes.
const WEB_THEMES = [
  { text: "Responsible AI use", role: "theme" },
  { text: "GAD policy", role: "theme" },
  { text: "CHED", role: "issuer" },
  { text: "memorandum", role: "document" },
];
function webRecord(url, title, content) {
  const { createHash } = require("node:crypto");
  return { kind: "web", refId: `W${createHash("sha256").update(url).digest("hex")}`, title, url,
    content, contentHash: createHash("sha256").update(content).digest("hex"), retrievedAt: "2026-11-29T00:00:00.000Z" };
}
function webCitation(record) { return `${record.title}. (n.d.). ${record.url}`; }

function runWebScenario(context, { instruction, themes = [], intent = "find_online", request = {}, records = [], count = 1, value }) {
  const runOperationUpdate = stubWebRecords(context, records);
  const structure = { variables: [], loops: [WEB_PLAN_LOOP] };
  const baseline = { plan: [{ topic: "Orientation", resources_materials: "<p>Slides</p>", refs: "<p>Existing. 2024. Book. Press.</p>" }] };
  let plannedCount = null;
  const run = runOperationUpdate({ instruction, keys: ["plan"], currentContents: baseline, structure,
    course: { title: "IT" }, planningContext: {}, callModel: async args => {
      const input = JSON.parse(args.syllabusPrompt.split("\n\nSHARED SYLLABUS CONTEXT")[0]);
      if (args.systemPrompt.startsWith("Resolve an instructor")) {
        const cell = input.catalogue[0].rows[0].cells.find(candidate => candidate.label === "References");
        return { outcome: "plan", message: null, citationRequest: { ...defaultCitationRequest(), ...request },
          webReferencesRequested: true, themes, citationIntent: intent,
          operations: [{ kind: "insert_text", targetId: cell.id, selectionIds: [], anchorId: null, position: "end", findText: null,
            mark: null, listType: null, count, instruction: "Add verified sources for the requested themes." }] };
      }
      if (args.systemPrompt.startsWith("Independently verify")) return { approved: true, reason: "valid", message: null };
      plannedCount = input.tasks[0].operation.count;
      return { values: [{ operationId: input.tasks[0].operation.id, value: value(input, plannedCount) }] };
    } });
  return { run, plannedCount: () => plannedCount };
}

const TWO_THEME_PROMPT = "add Responsible AI use and GAD policy based on CHED latest guidelines and memorandum  for learning plan week 1, find its memorandum online and use it as reference";

test("two planner themes with no explicit count plan two verified web insertions", async context => {
  const ai = webRecord("https://ched.example.org/ai", "Responsible AI use guidelines", "Responsible AI use in higher education.");
  const gad = webRecord("https://ched.example.org/gad", "GAD policy guidelines", "Gender and development policy in higher education.");
  const harness = runWebScenario(context, { instruction: TWO_THEME_PROMPT, themes: WEB_THEMES, intent: "find_online",
    records: [ai, gad], value: () => ({ text: `${webCitation(ai)}\n\n${webCitation(gad)}`, marks: [], sourceIds: [ai.refId, gad.refId] }) });
  const result = await harness.run;
  assert.equal(harness.plannedCount(), 2, "count comes from theme entries, not a regex");
  assert.deepEqual(result.groups[0].metadata.webThemes, ["Responsible AI use", "GAD policy"]);
  assert.equal(result.groups[0].metadata.webCitationIntent, "find_online");
  assert.deepEqual(result.groups[0].metadata.referenceEvidence.map(entry => entry.refId), [ai.refId, gad.refId]);
});

test("one planner theme with no explicit count plans one verified web insertion", async context => {
  const ai = webRecord("https://ched.example.org/ai-one", "Responsible AI use guidelines", "Responsible AI use in higher education.");
  const harness = runWebScenario(context, { instruction: "find the responsible AI memorandum online and use it as reference",
    themes: [WEB_THEMES[0], WEB_THEMES[2], WEB_THEMES[3]], intent: "find_online", records: [ai],
    value: () => ({ text: webCitation(ai), marks: [], sourceIds: [ai.refId] }) });
  await harness.run;
  assert.equal(harness.plannedCount(), 1);
});

test("an explicit model-parsed count wins over the number of themes", async context => {
  const ai = webRecord("https://ched.example.org/explicit", "Responsible AI use guidelines", "Responsible AI use in higher education.");
  const other = webRecord("https://ched.example.org/explicit2", "GAD policy guidelines", "Gender and development policy.");
  for (const [instruction, requestedCount] of [["add two sources", 2], ["add a couple of references", 2]]) {
    const harness = runWebScenario(context, { instruction, themes: [WEB_THEMES[0]], intent: "add_online_reference",
      request: { requestedCount }, count: requestedCount, records: [ai, other],
      value: () => ({ text: `${webCitation(ai)}\n\n${webCitation(other)}`, marks: [], sourceIds: [ai.refId, other.refId] }) });
    await harness.run;
    assert.equal(harness.plannedCount(), requestedCount, instruction);
  }
});

test("one verifiable theme among two yields fewer lines and no invented citation", async context => {
  const ai = webRecord("https://ched.example.org/partial", "Responsible AI use guidelines", "Responsible AI use in higher education.");
  const harness = runWebScenario(context, { instruction: TWO_THEME_PROMPT, themes: WEB_THEMES, intent: "find_online",
    records: [ai], value: () => ({ text: webCitation(ai), marks: [], sourceIds: [ai.refId] }) });
  const result = await harness.run;
  assert.equal(harness.plannedCount(), 2, "the plan still prefers one source per theme");
  assert.deepEqual(result.groups[0].metadata.referenceEvidence.map(entry => entry.refId), [ai.refId]);
  assert.equal(result.groups[0].changes.values[0].value.text.split("\n").filter(Boolean).length, 1);
});

test("an explicit find-online instruction repairs a content-only plan into a references insert", async context => {
  const ai = webRecord("https://ched.example.org/find-online", "CHED memorandum", "Responsible AI use memorandum.");
  const runOperationUpdate = stubWebRecords(context, ai);
  const structure = { variables: [], loops: [WEB_PLAN_LOOP] };
  const baseline = { plan: [{ topic: "Orientation", resources_materials: "<p>Slides</p>", refs: "<p>Existing. 2024. Book. Press.</p>" }] };
  let planCalls = 0;
  const result = await runOperationUpdate({ instruction: "find the memorandum online", keys: ["plan"],
    currentContents: baseline, structure, course: { title: "IT" }, planningContext: {}, callModel: async args => {
      const input = JSON.parse(args.syllabusPrompt.split("\n\nSHARED SYLLABUS CONTEXT")[0]);
      if (args.systemPrompt.startsWith("Resolve an instructor")) {
        planCalls++;
        const label = planCalls === 1 ? "Content Area" : "References";
        const cell = input.catalogue[0].rows[0].cells.find(candidate => candidate.label === label);
        return { outcome: "plan", message: null, citationRequest: defaultCitationRequest(), webReferencesRequested: true,
          citationIntent: "find_online",
          operations: [{ kind: "insert_text", targetId: cell.id, selectionIds: [], anchorId: null, position: "end", findText: null,
            mark: null, listType: null, count: 1, instruction: planCalls === 1 ? "Add responsible AI use to the topic." : "Add the verified memorandum." }] };
      }
      if (args.systemPrompt.startsWith("Independently verify")) return { approved: true, reason: "valid", message: null };
      return { values: [{ operationId: input.tasks[0].operation.id,
        value: { text: webCitation(ai), marks: [], sourceIds: [ai.refId] } }] };
    } });
  assert.equal(planCalls, 2, "the content-only plan is repaired once");
  assert.equal(result.groups[0].metadata.webCitationIntent, "find_online");
  assert.equal(result.groups[0].metadata.referenceEvidence[0].refId, ai.refId);
});

test("a book-only catalog request is never forced into web discovery", async context => {
  const webReferences = require("../src/modules/ai/references/web-reference-tools");
  context.mock.method(webReferences, "webReferenceCapability", () => true);
  let webToolsCreated = 0;
  context.mock.method(webReferences, "createWebReferenceTools", () => { webToolsCreated++; return { tools: {}, records: new Map() }; });
  const modulePath = require.resolve("../src/modules/ai/generation/operation-run");
  const savedModule = require.cache[modulePath];
  delete require.cache[modulePath];
  context.after(() => { if (savedModule) require.cache[modulePath] = savedModule; else delete require.cache[modulePath]; });
  const { runOperationUpdate } = require(modulePath);
  const { composeCatalogCitation } = require("../src/modules/ai/references/catalog-format");
  const books = [1, 2].map(index => ({ id: `testing-${index}`, title: `Software testing ${index}`,
    publishYear: 2024, publisher: "Publisher", authors: [{ name: `Author ${index}` }],
    sourceTags: ["CSPC_LIBRARY"], sourceUrls: [] }));
  const structure = { variables: [{ name: "references", semantic: { id: "ref", role: "references", confirmed: true } }], loops: [] };
  const baseline = { references: "<p>Existing source.</p>" };
  for (const intent of ["none", "add_online_reference"]) {
    const result = await runOperationUpdate({ instruction: "add two references about software testing to week 4 of the learning plan",
      keys: ["references"], currentContents: baseline, structure, course: { title: "IT" }, planningContext: {},
      priorityBooks: books, exclusiveBooks: true, callModel: async args => {
        if (args.systemPrompt.startsWith("Resolve an instructor")) {
          const block = JSON.parse(args.syllabusPrompt).catalogue[0].targets.find(target => target.kind === "block");
          return { outcome: "plan", message: null, citationRequest: defaultCitationRequest(),
            webReferencesRequested: false, citationIntent: intent,
            operations: [{ kind: "insert_text", targetId: block.id, selectionIds: [], anchorId: null, position: "after", findText: null,
              mark: null, listType: null, count: 2, instruction: "Add two verified software testing books." }] };
        }
        if (args.systemPrompt.startsWith("Independently verify")) return { approved: true, reason: "valid", message: null };
        const input = JSON.parse(args.syllabusPrompt.split("\n\nSHARED SYLLABUS CONTEXT")[0]);
        return { values: [{ operationId: input.tasks[0].operation.id,
          value: `${composeCatalogCitation(books[0])}\n\n${composeCatalogCitation(books[1])}` }] };
      } });
    assert.deepEqual(result.groups[0].metadata.referenceEvidence.map(entry => entry.bookId), ["testing-1", "testing-2"], intent);
    assert.equal(result.groups[0].metadata.webThemes, undefined, "no web metadata on a book-only proposal");
    assert.equal(webToolsCreated, 0, "no web tools were created for a book/catalog request");
  }
});

test("reference-insert counts are not rebalanced across mixed book/web inserts", async context => {
  const records = [1, 2, 3].map(index => webRecord(`https://example.org/count-${index}`, `Source ${index}`,
    `Verified content for source ${index}.`));
  const runOperationUpdate = stubWebRecords(context, records);
  const structure = { variables: [
    { name: "refsA", semantic: { id: "ref-a", role: "references", confirmed: true } },
    { name: "refsB", semantic: { id: "ref-b", role: "references", confirmed: true } },
  ], loops: [] };
  const baseline = { refsA: "<p>Existing A.</p>", refsB: "<p>Existing B.</p>" };
  const result = await runOperationUpdate({ instruction: "find the responsible AI memorandum online and cite it",
    keys: ["refsA", "refsB"], currentContents: baseline, structure, course: { title: "IT" }, planningContext: {},
    callModel: async args => {
      if (args.systemPrompt.startsWith("Resolve an instructor")) {
        const input = JSON.parse(args.syllabusPrompt);
        const targets = ["refsA", "refsB"].map(label =>
          input.catalogue.find(entry => entry.label === label).targets.find(target => target.kind === "block"));
        const counts = [2, 1];
        return { outcome: "plan", message: null, citationRequest: defaultCitationRequest(), webReferencesRequested: true,
          themes: [WEB_THEMES[0]], citationIntent: "find_online",
          operations: targets.map((target, index) => ({ kind: "insert_text", targetId: target.id, selectionIds: [], anchorId: null,
            position: "after", findText: null, mark: null, listType: null, count: counts[index],
            instruction: `Add verified sources to ${input.catalogue[index].label}.` })) };
      }
      if (args.systemPrompt.startsWith("Independently verify")) return { approved: true, reason: "valid", message: null };
      const input = JSON.parse(args.syllabusPrompt.split("\n\nSHARED SYLLABUS CONTEXT")[0]);
      const values = input.tasks.map(task => ({ operationId: task.operation.id,
        value: task.operation.count === 2
          ? { text: `${webCitation(records[0])}\n\n${webCitation(records[1])}`, marks: [], sourceIds: [records[0].refId, records[1].refId] }
          : { text: webCitation(records[2]), marks: [], sourceIds: [records[2].refId] } }));
      return { values };
    } });
  const counts = result.groups.flatMap(group => group.authorization.operations.map(operation => operation.count));
  assert.deepEqual(counts, [2, 1], "planner counts stay authoritative across multiple reference inserts");
  assert.equal(result.groups.flatMap(group => group.metadata.referenceEvidence ?? []).length, 3);
});

// Supplied-URL reporting: an explicit dead URL must be called out, not silently
// replaced by a searched alternative. All fetches are mocked here.
function stubWebFetch(context, fetchImpl, records = []) {
  const webReferences = require("../src/modules/ai/references/web-reference-tools");
  context.mock.method(webReferences, "webReferenceCapability", () => true);
  const recordMap = new Map(records.map(record => [record.refId, record]));
  context.mock.method(webReferences, "createWebReferenceTools", () => ({
    tools: { readReferencePage: { execute: async ({ url }) => fetchImpl(url, recordMap) } },
    records: recordMap,
  }));
  const modulePath = require.resolve("../src/modules/ai/generation/operation-run");
  const savedModule = require.cache[modulePath];
  delete require.cache[modulePath];
  context.after(() => { if (savedModule) require.cache[modulePath] = savedModule; else delete require.cache[modulePath]; });
  return require(modulePath).runOperationUpdate;
}

function suppliedUrlParams({ instruction, liveRecord, onEvent, events }) {
  const structure = { variables: [], loops: [WEB_PLAN_LOOP] };
  const baseline = { plan: [{ topic: "Orientation", resources_materials: "<p>Slides</p>", refs: "<p>Existing. 2024. Book. Press.</p>" }] };
  return { instruction, keys: ["plan"], currentContents: baseline, structure,
    course: { title: "IT" }, planningContext: {}, onEvent: (type, message) => {
      events.push({ type, message });
      onEvent?.(type, message);
    },
    callModel: async args => {
      const input = JSON.parse(args.syllabusPrompt.split("\n\nSHARED SYLLABUS CONTEXT")[0]);
      if (args.systemPrompt.startsWith("Resolve an instructor")) {
        const cell = input.catalogue[0].rows[0].cells.find(candidate => candidate.label === "References");
        return { outcome: "plan", message: null, citationRequest: defaultCitationRequest(), webReferencesRequested: true,
          themes: [{ text: "Responsible AI use", role: "theme" }], citationIntent: "find_online",
          operations: [{ kind: "insert_text", targetId: cell.id, selectionIds: [], anchorId: null, position: "end", findText: null,
            mark: null, listType: null, count: 1, instruction: "Add the verified online source." }] };
      }
      if (args.systemPrompt.startsWith("Independently verify")) return { approved: true, reason: "valid", message: null };
      const citation = `${liveRecord.title}. (n.d.). ${liveRecord.url}`;
      return { values: [{ operationId: input.tasks[0].operation.id,
        value: { text: citation, marks: [], sourceIds: [liveRecord.refId] } }] };
    } };
}

test("a dead supplied URL is reported and never silently substituted", async context => {
  const dead = "https://legacy.ched.gov.ph/wp-content/uploads/CMO-NO.-1-S.-2015.pdf";
  const live = webRecord("https://pia.gov.ph/news/luzon/ncr/ched-sets-guidelines-for-responsible-ai-use-in-higher-education/",
    "CHED sets guidelines for responsible AI use in higher education", "Responsible AI use guidelines in higher education.");
  const fetched = [];
  const runOperationUpdate = stubWebFetch(context, url => {
    fetched.push(url);
    return url === dead ? { error: "DeepSeek could not read this page. No unverified references will be added." } : live;
  }, [live]);
  const events = [];
  const result = await runOperationUpdate(suppliedUrlParams({
    instruction: `cite the memorandum at ${dead}, period`, liveRecord: live, events,
  }));
  assert.deepEqual(fetched, [dead], "the supplied URL is pre-read exactly once");
  const failure = events.find(event => event.type === "web_fetch_failed");
  assert.ok(failure, JSON.stringify(events));
  assert.match(failure.message, /The supplied URL https:\/\/legacy\.ched\.gov\.ph\//);
  assert.match(failure.message, /could not be read/);
  assert.match(failure.message, /It was not cited\./);
  assert.deepEqual(result.groups[0].metadata.suppliedUrlFailures, [{ url: dead, reason: "DeepSeek could not read this page. No unverified references will be added." }]);
  assert.deepEqual(result.groups[0].metadata.webThemes, ["Responsible AI use"]);
  assert.equal(result.groups[0].metadata.webCitationIntent, "find_online");
  assert.equal(result.groups[0].metadata.referenceEvidence[0].refId, live.refId,
    "the run still proposes a reviewable citation from a live source");
});

test("a live supplied URL is pre-read, cached, and cited without a failure event", async context => {
  const url = "https://pia.gov.ph/news/luzon/ncr/ched-sets-guidelines-for-responsible-ai-use-in-higher-education/";
  const live = webRecord(url, "CHED sets guidelines for responsible AI use in higher education",
    "Responsible AI use guidelines in higher education.");
  const fetched = [];
  const runOperationUpdate = stubWebFetch(context, value => {
    fetched.push(value);
    return live;
  }, [live]);
  const events = [];
  const result = await runOperationUpdate(suppliedUrlParams({
    instruction: `use ${url} as reference`, url, liveRecord: live, events,
  }));
  assert.deepEqual(fetched, [url]);
  assert.equal(events.some(event => event.type === "web_fetch_failed"), false);
  assert.equal(result.groups[0].metadata.suppliedUrlFailures, undefined);
  assert.equal(result.groups[0].metadata.referenceEvidence[0].refId, live.refId);
});

test("a request with no supplied URL performs no pre-read and emits no failure event", async context => {
  const live = webRecord("https://ched.gov.ph/gender-and-development", "Commission on Higher Education",
    "Gender and development policy.");
  const fetched = [];
  const runOperationUpdate = stubWebFetch(context, value => {
    fetched.push(value);
    return live;
  }, [live]);
  const events = [];
  await runOperationUpdate(suppliedUrlParams({
    instruction: "find the memorandum online and use it as reference", liveRecord: live, events,
  }));
  assert.deepEqual(fetched, []);
  assert.equal(events.some(event => event.type === "web_fetch_failed"), false);
});

test("a structured bibliography group block with several labels and entries round-trips into canonical HTML", async context => {
  const { BOOKS_HEADING, LIST_OPEN, LIST_CLOSE, bookItem, groupHeading } = require("../src/modules/ai/references/reference-html");
  const { applyOperationGroup } = require("../src/modules/ai/generation/operation-executor");
  const ched = webRecord("https://ched.example.org/structured-group", "CHED memorandum", "CHED memorandum on computing standards.");
  const cope = webRecord("https://cope.example.org/structured-group", "COPE guidelines", "COPE guidelines on publication ethics.");
  const eric = webRecord("https://eric.example.org/structured-group", "ERIC", "ERIC education resources.");
  const runOperationUpdate = stubWebRecords(context, [ched, cope, eric]);
  const structure = { variables: [REFS_SECTION], loops: [] };
  const existingBook = "Author. 2020. Existing Book. Press.";
  const existingCell =
    `${BOOKS_HEADING}\n${LIST_OPEN}${bookItem(existingBook)}${LIST_CLOSE}\n` +
    `${groupHeading("Professional Organizations and Standards")}\n${LIST_OPEN}${bookItem(webCitation(ched))}${LIST_CLOSE}`;
  const result = await runOperationUpdate({
    instruction: "add COPE to Professional Organizations and Standards and add Scholarly Databases with ERIC",
    keys: ["suggested_additional_references"],
    currentContents: { suggested_additional_references: existingCell },
    structure,
    course: { title: "IT" },
    planningContext: {},
    callModel: async args => {
      const input = JSON.parse(args.syllabusPrompt.split("\n\nSHARED SYLLABUS CONTEXT")[0]);
      if (args.systemPrompt.startsWith("Resolve an instructor")) {
        return {
          outcome: "plan",
          message: null,
          citationRequest: defaultCitationRequest(),
          webReferencesRequested: true,
          themes: [
            { text: "Professional Organizations and Standards", role: "theme" },
            { text: "Scholarly Databases and Digital Libraries", role: "theme" },
          ],
          operations: [{
            kind: "insert_text",
            targetId: input.catalogue[0].id,
            selectionIds: [],
            anchorId: null,
            position: "end",
            findText: null,
            mark: null,
            listType: null,
            count: 2,
            instruction: "Add COPE to Professional Organizations and Standards and add Scholarly Databases with ERIC.",
          }],
        };
      }
      if (args.systemPrompt.startsWith("Independently verify")) return { approved: true, reason: "valid", message: null };
      return {
        values: [{
          operationId: input.tasks[0].operation.id,
          value: {
            groups: [
              { label: "Professional Organizations and Standards", entries: [webCitation(cope)] },
              { label: "Scholarly Databases and Digital Libraries", entries: [webCitation(eric)] },
            ],
            marks: [{ findText: "ERIC", mark: "italic" }],
            sourceIds: [cope.refId, eric.refId],
          },
        }],
      };
    },
  });
  const group = result.groups[0];
  assert.equal(group.changes.values[0].value.sourceIds, undefined);
  assert.deepEqual(group.metadata.referenceEvidence.map(entry => entry.refId), [cope.refId, eric.refId]);
  const updated = applyOperationGroup(existingCell, group.authorization, group.changes, structure);
  const lists = [...updated.matchAll(/<ul\b[^>]*>[\s\S]*?<\/ul>/g)].map(m => m[0]);
  assert.equal(lists.length, 3, "Books + Professional Organizations + new Scholarly Databases");
  assert.equal(lists[0], `${LIST_OPEN}${bookItem(existingBook)}${LIST_CLOSE}`, "Books list is untouched");
  assert.ok(lists[1].includes(webCitation(ched)) && lists[1].includes(webCitation(cope)), "COPE appended to existing category");
  assert.ok(updated.includes(groupHeading("Scholarly Databases and Digital Libraries")));
  assert.ok(lists[2].includes("<em>ERIC</em>"), "italic mark applied inside new category list");
  assert.ok(
    updated.indexOf("Professional Organizations and Standards") < updated.indexOf("Scholarly Databases and Digital Libraries"),
    "new category appears after existing categories",
  );
});

test("a structured bibliography group payload still rejects a fabricated or unsourced entry", async context => {
  const ched = webRecord("https://ched.example.org/structured-fail", "CHED memorandum", "CHED memorandum on responsible AI.");
  const runOperationUpdate = stubWebRecords(context, ched);
  const structure = { variables: [REFS_SECTION], loops: [] };
  await assert.rejects(() => runOperationUpdate({
    instruction: "add the Professional Organizations and Standards group",
    keys: ["suggested_additional_references"],
    currentContents: { suggested_additional_references: "" },
    structure,
    course: { title: "IT" },
    planningContext: {},
    callModel: async args => {
      const input = JSON.parse(args.syllabusPrompt.split("\n\nSHARED SYLLABUS CONTEXT")[0]);
      if (args.systemPrompt.startsWith("Resolve an instructor")) {
        return {
          outcome: "plan",
          message: null,
          citationRequest: defaultCitationRequest(),
          webReferencesRequested: true,
          operations: [{
            kind: "insert_text",
            targetId: input.catalogue[0].id,
            selectionIds: [],
            anchorId: null,
            position: "end",
            findText: null,
            mark: null,
            listType: null,
            count: 1,
            instruction: "Add the group heading and verified citation.",
          }],
        };
      }
      if (args.systemPrompt.startsWith("Independently verify")) return { approved: true, reason: "valid", message: null };
      return {
        values: [{
          operationId: input.tasks[0].operation.id,
          value: {
            groups: [{ label: "Professional Organizations and Standards", entries: ["Invented Journal. 2021. Fake Press."] }],
            marks: [],
            sourceIds: [ched.refId],
          },
        }],
      };
    },
  }), /Return exactly one verified source ID per new citation line|Use a verified source ID and a display name/);
});
