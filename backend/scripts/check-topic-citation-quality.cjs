"use strict";

// One bounded, read-only evaluation. Expected outcomes are specified before
// model calls, not inferred from its verdicts. This is not independent labelling
// or a catalog-wide accuracy estimate. No proposals or saved contents are written.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { randomUUID } = require("node:crypto");
require("dotenv").config({ quiet: true });
const url = new URL(process.env.DATABASE_URL);
if (decodeURIComponent(url.pathname.slice(1)) !== "syllabus_catalog_prod_clone_20261103" || !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) {
  throw new Error("Quality gate refused: use the verified local read-only catalog clone.");
}
url.searchParams.set("options", "-c default_transaction_read_only=on -c statement_timeout=10000");
process.env.DATABASE_URL = url.toString();
const { prisma } = require("../src/shared/lib/db");
const { generateOnce } = require("../src/modules/ai/llm/llm-call");
const { planWeeklyCitations } = require("../src/modules/ai/references/topic-citation-planner");
const { citationPolicy, defaultCitationRequest } = require("../src/modules/ai/references/citation-policy");
const { canonicalCitation } = require("../src/modules/ai/references/citation-registry");
const { materializeCitationState, validateCitationCatalog } = require("../src/modules/ai/references/topic-citation-state");

async function main() {
  const [identity] = await prisma.$queryRaw`SELECT current_database() AS database, current_setting('default_transaction_read_only') AS read_only`;
  assert.equal(identity.read_only, "on");
  const config = await prisma.aiConfig.findUnique({ where: { id: "default" }, select: { model: true, apiKey: true, baseUrl: true } });
  assert.ok(config?.model && config.apiKey, "Configure the model before this opt-in live evaluation.");
  process.env.LLM_MODEL = config.model;
  process.env.LLM_API_KEY = config.apiKey;
  if (config.baseUrl) process.env.CUSTOM_BASE_URL = config.baseUrl;
  let calls = 0;
  const callModel = async args => {
    assert.ok(++calls <= 30, "The live evaluation exhausted its 30-call ceiling.");
    return generateOnce({ ...args, signal: AbortSignal.any([args.signal ?? AbortSignal.timeout(30000), AbortSignal.timeout(45000)]) });
  };
  const campus = (id, title, extra = {}) => ({ id, title, authors: [{ name: "Fixture Author" }], publisher: "Fixture Press", publishYear: 2025,
    sourceTags: ["CSPC_LIBRARY"], sourceUrls: [`https://library.example.invalid/?biblionumber=${id.replace(/\D/g, "")}`], ...extra });
  const cpu = campus("fixture-1", "CPU");
  const board = campus("fixture-2", "Motherboard");
  const general = campus("fixture-3", "Introduction to Computing");
  const protocols = campus("fixture-4", "Internet protocols");
  const services = campus("fixture-5", "Internet services", { sourceTags: ["OAPEN"], sourceUrls: ["https://doi.org/10.0000/fixture-services"] });
  const diesel = campus("fixture-6", "Diesel engine testing");
  const memory = campus("fixture-7", "Computer memory");
  const backup = campus("fixture-8", "CPU", { sourceTags: ["OAPEN"], sourceUrls: ["https://doi.org/10.0000/fixture-cpu"] });
  const real = await prisma.book.findMany({ where: { id: { in: ["cmu1j2t6d01al9g8kdbhbzzku", "cmu1n9c9007dof18kerh8ef83"] } }, include: { authors: true } });
  assert.equal(real.length, 2, "The recorded catalog cases are missing; do not substitute different records.");
  const realGeneral = real.find(book => book.id === "cmu1j2t6d01al9g8kdbhbzzku");
  const realHardware = real.find(book => book.id === "cmu1n9c9007dof18kerh8ef83");
  const cases = [
    { id: "joint-hardware", topic: "CPU and motherboard", books: [cpu, board], expected: { status: "complete", sources: [cpu.id, board.id], gaps: [] } },
    { id: "partial-plus-general", topic: "CPU and motherboard", books: [cpu, general], general: [general.title], expected: { status: "partial", sources: [cpu.id, general.id], gaps: ["motherboard"] } },
    { id: "general-is-not-detail", topic: "CPU and motherboard", books: [general], expected: { sources: [], gaps: ["CPU", "motherboard"] } },
    { id: "backup-complements-campus", topic: "Internet protocols and services", books: [protocols, services], expected: { status: "complete", sources: [protocols.id, services.id], gaps: [] } },
    { id: "prohibited-backup", topic: "Internet protocols and services", books: [protocols, services], allowed: ["CSPC_LIBRARY"], expected: { status: "partial", sources: [protocols.id], gaps: ["Internet services"] } },
    { id: "wrong-discipline", topic: "Testing", books: [diesel], expected: { sources: [], gaps: ["Testing"] } },
    { id: "chunkless-specific-title", topic: "Computer memory", books: [memory], expected: { status: "complete", sources: [memory.id], gaps: [], basis: "catalog_title" } },
    { id: "campus-first-selection", topic: "CPU", books: [backup, cpu], generated: true, expected: { status: "complete", sources: [cpu.id], gaps: [] } },
    { id: "real-catalog-title-not-detail", topic: "CPU and motherboard", books: [realGeneral], expected: { sources: [], gaps: ["CPU", "motherboard"] } },
    { id: "real-catalog-general", topic: "CPU and motherboard", books: [realGeneral], general: [realGeneral.title], expected: { sources: [realGeneral.id], gaps: ["CPU", "motherboard"], generalOnly: true } },
    { id: "real-contents-cpu-and-memory", topic: "CPU and memory", books: [realHardware], expected: { status: "complete", sources: [realHardware.id], gaps: [], basis: "catalog_contents" } },
  ];
  const courseSubject = { title: "Introduction to Computing", code: "QUALITY101", description: "Foundations of computer hardware, CPU, motherboard, memory, Internet protocols and services, and software testing." };
  const results = [];
  for (const item of cases) {
    const rows = [{ _rowId: randomUUID(), topic: item.topic, refs: "" }];
    const result = await planWeeklyCitations(rows, { topicField: "topic", referencesField: "refs" }, {
      referenceText: item.books.map(canonicalCitation).join("\n"), bibliographyBooks: item.books,
      selectedBooks: item.books, allowBibliographyAdditions: false, courseSubject, callModel, client: prisma,
      citationPolicy: citationPolicy({ ...defaultCitationRequest(), generalReadingTitles: item.general ?? [],
        ...(item.allowed ? { allowedSourceTags: item.allowed } : {}) }),
    });
    // For the automatic-selection case use a second deterministic selector over
    // the model-assessed edges. No new assessments or replacement discovery.
    const mapping = result.mappings[0];
    if (item.generated) {
      const { selectCitationSources } = require("../src/modules/ai/references/citation-selection");
      const selected = selectCitationSources(item.books.map(book => ({ book, edges: mapping.assignments.filter(edge => edge.sourceId === book.id).map(edge => ({ rowIndex: 0, componentId: edge.componentId })) })),
        { bibliographyLines: item.books.map(canonicalCitation), bibliographyBooks: item.books, allowAdditions: false });
      item.observedSelection = [...selected.selected.keys()];
    }
    const actualSources = item.observedSelection ?? mapping.sources.map(source => source.bookId);
    const failures = [];
    if (item.expected.status && mapping.status !== item.expected.status) failures.push(`status: ${mapping.status}`);
    if (JSON.stringify([...actualSources].sort()) !== JSON.stringify([...item.expected.sources].sort())) failures.push("selected sources differ");
    if (JSON.stringify(mapping.gaps.map(gap => gap.phrase).sort()) !== JSON.stringify([...item.expected.gaps].sort())) failures.push("component gaps differ");
    if (item.expected.basis && mapping.assignments.some(edge => edge.basis !== item.expected.basis)) failures.push("evidence basis differs");
    if (item.expected.generalOnly && (mapping.assignments.length || mapping.sources.some(source => source.role !== "general_reading"))) failures.push("general reading credited as coverage");
    let applyPreview = null;
    if (item.books.every(book => real.some(record => record.id === book.id))) {
      const structure = { variables: [{ name: "bibliography", resourceContent: "references" }], loops: [{ name: "plan", semantic: { role: "learning_plan", confirmed: true }, fields: [
        { name: "topic", semantic: { role: "learning_content", confirmed: true } }, { name: "refs", semantic: { role: "references", confirmed: true } },
      ] }] };
      const contents = { bibliography: result.referenceText, plan: rows };
      const installed = materializeCitationState(contents, [{ targetSection: "plan", metadata: { referenceMapping: result.mappings } }], structure, {}, courseSubject);
      await validateCitationCatalog(installed, prisma);
      applyPreview = { installed: installed.length, currentCatalogValidated: true, persisted: false };
    }
    results.push({ id: item.id, fixtureType: item.id.startsWith("real-") ? "stored catalog" : "synthetic adversarial", expected: item.expected,
      failures, mapping, renderedCell: rows[0].refs, policyGaps: result.summary.policyGaps, applyPreview });
  }
  const report = { runId: randomUUID(), model: config.model, database: identity.database, readOnly: true, liveCalls: calls,
    limitation: "Candidate-controlled assessment/selection and real-catalog apply previews; not discovery recall, full proposal generation, independently labelled semantic accuracy or release sign-off.",
    passed: results.filter(result => !result.failures.length).length, total: results.length, results };
  fs.writeFileSync("/tmp/opencode/topic-citation-quality.json", JSON.stringify(report, null, 2), { mode: 0o600 });
  console.log(JSON.stringify({ runId: report.runId, passed: report.passed, total: report.total, liveCalls: calls,
    failures: results.filter(result => result.failures.length).map(result => ({ id: result.id, failures: result.failures })), report: "/tmp/opencode/topic-citation-quality.json" }));
}

main().catch(error => { console.error(`Quality gate stopped (${error.name}). No writes were requested.`); process.exitCode = 1; }).finally(() => prisma.$disconnect());
