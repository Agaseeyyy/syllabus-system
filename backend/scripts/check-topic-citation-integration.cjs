"use strict";

// Bounded, read-only catalog/contract gate. No model, embedding, fetch,
// proposal persistence or apply writes. This is not semantic calibration or
// a database rollback test; it validates the live identity/contract boundary.
const assert = require("node:assert/strict");
const { prisma } = require("../src/shared/lib/db");
const { resolveCitationRegistry, canonicalCitation } = require("../src/modules/ai/references/citation-registry");
const { citationPolicy, defaultCitationRequest } = require("../src/modules/ai/references/citation-policy");
const { planWeeklyCitations } = require("../src/modules/ai/references/topic-citation-planner");
const { materializeCitationState, validateCitationCatalog } = require("../src/modules/ai/references/topic-citation-state");

const expectedDatabase = "syllabus_catalog_prod_clone_20261103";

async function main() {
  const url = new URL(process.env.DATABASE_URL);
  if (decodeURIComponent(url.pathname.slice(1)) !== expectedDatabase || !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) {
    throw new Error("Integration gate refused: configure the approved local catalog clone. No queries were run.");
  }
  return prisma.$transaction(async client => {
    await client.$executeRawUnsafe("SET TRANSACTION READ ONLY");
    const [connection] = await client.$queryRawUnsafe("SELECT current_database() AS database, current_setting('transaction_read_only') AS read_only");
    assert.equal(connection.database, expectedDatabase);
    assert.equal(connection.read_only, "on");
    await client.$executeRawUnsafe("SET LOCAL statement_timeout = '8s'");
    const candidates = await client.$queryRawUnsafe(`SELECT id FROM book WHERE "sourceTags"::jsonb ? 'CSPC_LIBRARY'
      AND title ILIKE '%comput%' AND length(title) BETWEEN 20 AND 100
      AND title !~ '[()"/;,&]' AND title !~* '\\mand\\M' ORDER BY id LIMIT 5`);
    assert.ok(candidates.length, "No eligible fixture-shaped campus title was found; gate stopped.");
    const book = await client.book.findUnique({ where: { id: candidates[0].id }, include: { authors: true } });
    const citation = canonicalCitation(book);
    const registry = await resolveCitationRegistry(citation, [book], client, [{ bookId: book.id, renderedCitation: citation }]);
    assert.equal(registry.books[0]?.id, book.id);
    const rows = [{ _rowId: "integration-row", topic: book.title, refs: "" }];
    const result = await planWeeklyCitations(rows, { topicField: "topic", referencesField: "refs" }, {
      referenceText: citation, bibliographyBooks: [book], selectedBooks: [book], allowBibliographyAdditions: false,
      citationPolicy: citationPolicy(defaultCitationRequest()), client,
    });
    assert.equal(result.mappings[0].status, "complete");
    assert.equal(result.mappings[0].assignments[0].basis, "catalog_title");
    const structure = { variables: [{ name: "bibliography", resourceContent: "references" }], loops: [{ name: "plan", semantic: { role: "learning_plan", confirmed: true }, fields: [
      { name: "topic", semantic: { role: "learning_content", confirmed: true } }, { name: "refs", semantic: { role: "references", confirmed: true } },
    ] }] };
    const groups = [{ targetSection: "plan", metadata: { referenceMapping: result.mappings } }];
    const contents = { bibliography: citation, plan: rows };
    const installed = materializeCitationState(contents, groups, structure);
    await validateCitationCatalog(installed, client);
    assert.equal(installed.length, 1);
    assert.throws(() => materializeCitationState({ bibliography: "", plan: structuredClone(rows) }, groups, structure), /absent from the selected bibliography/);
    assert.throws(() => materializeCitationState({ bibliography: citation, plan: [{ ...rows[0], topic: "Different topic" }] }, groups, structure), /selected topic differs/);
    return { database: connection.database, readOnly: true, records: 1, mappings: installed.length,
      basis: installed[0].assignments[0].basis, missingBibliographyRejected: true, changedTopicRejected: true, writes: 0,
      limitation: "Exact-title catalog plumbing only; not a saved-plan semantic replay, real apply transaction or browser save/reload." };
  }, { timeout: 20000 });
}

main().then(result => console.log(JSON.stringify(result))).catch(error => {
  console.error(`Citation integration gate failed (${error.code ?? error.name}). No writes were requested.`);
  process.exitCode = 1;
}).finally(() => prisma.$disconnect());
