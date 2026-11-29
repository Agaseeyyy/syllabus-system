"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { evaluateTopicEvidence, assessPlanEvidence, normalizeQuotedText, uncoveredTopicTerms } = require("../src/modules/ai/references/evaluate-topic-evidence");
const fixture = require("./fixtures/grounding-evaluation.json");

const EXCERPT = fixture.cases[0].evidence;
// The excerpt lists "Operating systems: an introduction"; the topic's only
// content term ("operating"; "systems" is a stopword) is present.
const SUPPORTED_QUOTE = "Operating systems: an introduction";

test("supported requires a verbatim quote contained in the excerpt", async () => {
  const result = await evaluateTopicEvidence([{ topic: "Operating systems", evidence: EXCERPT }], async options => {
    const payload = JSON.parse(options.syllabusPrompt).cases;
    assert.equal(payload.length, 1);
    assert.equal(payload[0].topic, "Operating systems");
    assert.match(options.systemPrompt, /Return only the fields in the output schema/);
    assert.doesNotMatch(options.systemPrompt, /Return sameInstructionalMeaning and substantiveCoverage separately/);
    return { decisions: [{ id: 0, verdict: "supported", quote: SUPPORTED_QUOTE }] };
  });
  assert.deepEqual(result, [{ verdict: "supported", quote: SUPPORTED_QUOTE }]);
});

test("a paraphrased or missing quote fails closed to unsupported", async () => {
  const paraphrased = await evaluateTopicEvidence([{ topic: "Operating systems", evidence: EXCERPT }], async () =>
    ({ decisions: [{ id: 0, verdict: "supported", quote: "covers operating system components in detail" }] }));
  assert.deepEqual(paraphrased, [{ verdict: "unsupported", reason: "quote_unverified" }]);
  const missing = await evaluateTopicEvidence([{ topic: "Operating systems", evidence: EXCERPT }], async () =>
    ({ decisions: [{ id: 0, verdict: "supported" }] }));
  assert.deepEqual(missing, [{ verdict: "unsupported", reason: "quote_unverified" }]);
});

test("trivial or off-topic quotes do not anchor an acceptance", async () => {
  const trivial = await evaluateTopicEvidence([{ topic: "Operating systems", evidence: EXCERPT }], async () =>
    ({ decisions: [{ id: 0, verdict: "supported", quote: "Components of OS" }] }));
  assert.equal(trivial[0].verdict, "unsupported");
  const short = await evaluateTopicEvidence([{ topic: "Operating systems", evidence: EXCERPT }], async () =>
    ({ decisions: [{ id: 0, verdict: "supported", quote: "OS" }] }));
  assert.equal(short[0].verdict, "unsupported");
});

test("a short concept topic accepts its exact short span; policy/policies gate as one term", async () => {
  const evidence = "Gender and Development (GAD) policies for higher education institutions.";
  const gad = await evaluateTopicEvidence([{ topic: "GAD", evidence }], async () =>
    ({ decisions: [{ id: 0, verdict: "supported", quote: "GAD" }] }));
  assert.deepEqual(gad, [{ verdict: "supported", quote: "GAD" }]);
  assert.deepEqual(uncoveredTopicTerms("GAD policy", evidence), []);
});

test("evidence missing a topic term is refused without a model call", async () => {
  // Regression for the reviewer's finding: a ToC covering CPU but never
  // mentioning the motherboard cannot authorize "CPU and motherboard".
  const evidence = "Table of Contents: Concept of computer -- Central processing unit (CPU) -- Control unit -- Focus on memory -- Input and output device -- Microprocessor architecture -- Parallel processing. Subjects: Computer architecture";
  let called = 0;
  const result = await evaluateTopicEvidence([{ topic: "Central processing unit and motherboard", evidence }], async () => { called++; return { decisions: [] }; });
  assert.equal(called, 0);
  assert.deepEqual(result, [{ verdict: "unsupported", reason: "topic_term_absent" }]);
});

test("topic-term matching stems plurals and ignores stopwords", () => {
  assert.deepEqual(uncoveredTopicTerms("Programming languages", "Introduction of programming language"), []);
  assert.deepEqual(uncoveredTopicTerms("Number systems", "Table of Contents: number system conversions"), []);
  assert.deepEqual(uncoveredTopicTerms("Central processing unit and motherboard", "CPU and central processing coverage"), ["unit", "motherboard"]);
  assert.deepEqual(uncoveredTopicTerms("Data types", "Explicit data types evidence"), []);
});

test("normalization tolerates case, curly quotes and whitespace, not rewording", () => {
  assert.ok(normalizeQuotedText(EXCERPT).includes(normalizeQuotedText("  COMPONENTS   of OS ")));
  assert.ok(!normalizeQuotedText(EXCERPT).includes(normalizeQuotedText("operating system components are classified")));
});

test("binary verdicts: unsupported needs no quote and partial is rejected", async () => {
  const result = await evaluateTopicEvidence([{ topic: "Operating systems", evidence: EXCERPT }], async () =>
    ({ decisions: [{ id: 0, verdict: "unsupported" }] }));
  assert.deepEqual(result, [{ verdict: "unsupported" }]);
  assert.deepEqual(await evaluateTopicEvidence([{ topic: "Operating systems", evidence: EXCERPT }], async () =>
    ({ decisions: [{ id: 0, verdict: "partial", quote: SUPPORTED_QUOTE }] })), [{ verdict: "unavailable", reason: "invalid_decision" }]);
});

test("evaluator abstains on missing or duplicate decisions", async () => {
  // Guard-passing cases: the fixture's compound topics are refused before the
  // model runs, so abstention is exercised on explicit single-term topics.
  const cases = [
    { topic: "Operating systems", evidence: EXCERPT },
    { topic: "Operating systems", evidence: EXCERPT },
    { topic: "Operating systems", evidence: EXCERPT },
    { topic: "Research ethics", evidence: "" },
  ];
  const result = await evaluateTopicEvidence(cases, async () =>
    ({ decisions: [{ id: 0, verdict: "unsupported" }, { id: 1, verdict: "supported", quote: "x" }, { id: 1, verdict: "unsupported" }] }));
  assert.deepEqual(result.map(decision => decision.verdict), ["unsupported", "unavailable", "unavailable", "unavailable"]);
});

test("advisory assessment preserves citations and records verdicts separately", async () => {
  const rows = [
    { topic: "<p>Hardware</p>", references: "Book A", referenceReview: { status: "needs_review", evidenceStatus: "candidate", chunkExcerpt: "Hardware components and devices" } },
    { topic: "Other", references: "Book B", referenceReview: { status: "needs_review", evidenceStatus: "unavailable" } },
  ];
  await assessPlanEvidence(rows, "topic", async ({ syllabusPrompt }) => {
    assert.equal(JSON.parse(syllabusPrompt).cases[0].topic, "Hardware");
    return { decisions: [{ id: 0, verdict: "unsupported" }] };
  });
  assert.equal(rows[0].referenceReview.advisoryVerdict, "unsupported");
  assert.equal(rows[0].referenceReview.status, "needs_review");
  assert.equal(rows[0].references, "Book A");
  assert.equal(rows[1].referenceReview.advisoryVerdict, undefined);
});

test("provider failure leaves candidate explicitly unavailable", async () => {
  const rows = [{ topic: "Hardware", referenceReview: { evidenceStatus: "candidate", chunkExcerpt: "Hardware components and devices" } }];
  await assessPlanEvidence(rows, "topic", async () => { throw new Error("provider down"); });
  assert.equal(rows[0].referenceReview.advisoryVerdict, "unavailable");
});

test("evaluator leaves malformed decisions unavailable and propagates provider errors", async () => {
  assert.deepEqual(await evaluateTopicEvidence([{ topic: "Operating systems", evidence: EXCERPT }], async () =>
    ({ decisions: [{ id: 0, verdict: "certain" }] })), [{ verdict: "unavailable", reason: "invalid_decision" }]);
  await assert.rejects(evaluateTopicEvidence([{ topic: "Operating systems", evidence: EXCERPT }], async () => { throw new Error("provider unavailable"); }), /provider unavailable/);
});

test("short content words gate the verdict (CPU and RAM hole)", async () => {
  // Regression for the second review: acronyms under five characters are real
  // topic components; a CPU-only excerpt must not authorize "CPU and RAM".
  const evidence = "Table of Contents: Central processing unit (CPU) -- Control unit -- Registers.";
  let called = 0;
  const result = await evaluateTopicEvidence([{ topic: "CPU and RAM", evidence }], async () => { called++; return { decisions: [] }; });
  assert.equal(called, 0);
  assert.deepEqual(result, [{ verdict: "unsupported", reason: "topic_term_absent" }]);
  assert.deepEqual(uncoveredTopicTerms("CPU and RAM", "CPU and RAM overview"), []);
});

test("component acceptance requires same-meaning and substantive-treatment checks, not a valid quote alone", async () => {
  const cases = [
    { topic: "Binary systems", parentTopic: "Binary, decimal, hexadecimal systems", headingContext: "Number Systems and Data Representation", evidence: "Binary search locates an element in a sorted array." },
    { topic: "Historical evolution of computers", parentTopic: "Historical evolution of computers", evidence: "The historical evolution of mathematical logic traces back to ancient philosophies." },
    { topic: "peripherals", parentTopic: "Input/output devices and peripherals", headingContext: "Computer Hardware Components", evidence: "Monitoring and checking of laboratory peripherals improves student satisfaction." },
    { topic: "Binary systems", parentTopic: "Binary, decimal, hexadecimal systems", headingContext: "Number Systems and Data Representation", evidence: "Binary number systems represent numbers using base two." },
  ];
  const decisions = await evaluateTopicEvidence(cases, async ({ syllabusPrompt, zodSchema, systemPrompt }) => {
    assert.match(systemPrompt, /Return sameInstructionalMeaning and substantiveCoverage separately/);
    const input = JSON.parse(syllabusPrompt).cases;
    assert.equal(input[0].parentTopic, cases[0].parentTopic);
    assert.equal(input[0].headingContext, cases[0].headingContext);
    return zodSchema.parse({ decisions: input.map((item, index) => ({ id: item.id, verdict: "supported", quote: item.evidence,
      sameInstructionalMeaning: index >= 2, substantiveCoverage: index !== 2, coverageRelation: "full_component", reason: "Explicit per-case scope assessment." })) });
  }, { termGate: false });
  assert.deepEqual(decisions.map(decision => decision.verdict), ["unsupported", "unsupported", "unsupported", "supported"]);
  assert.equal(decisions[0].reason, "different_instructional_meaning");
  assert.equal(decisions[2].reason, "incidental_mention");
  assert.deepEqual(await evaluateTopicEvidence([cases[3]], async () => ({ decisions: [{ id: 0, verdict: "supported", quote: cases[3].evidence }] }),
    { termGate: false }), [{ verdict: "unavailable", reason: "invalid_decision" }]);
});

test("partial or related treatment cannot authorize an entire component even with true meaning/treatment checks", async () => {
  const relations = ["partial_component", "related_only", "none", "full_component"];
  const cases = relations.map(() => ({ topic: "Network configuration basics", evidence: "Network configuration covers setting IP addresses, subnets, gateways and DNS." }));
  const results = await evaluateTopicEvidence(cases, async ({ syllabusPrompt }) => ({ decisions: JSON.parse(syllabusPrompt).cases.map(item => ({
    id: item.id, verdict: "supported", quote: item.evidence, sameInstructionalMeaning: true, substantiveCoverage: true,
    coverageRelation: relations[item.id], reason: "Assess whether the passage establishes the entire configuration task.",
  })) }), { termGate: false });
  assert.deepEqual(results.map(result => result.verdict), ["unsupported", "unsupported", "unsupported", "supported"]);
  assert.deepEqual(results.slice(0, 3).map(result => result.reason), relations.slice(0, 3));
  assert.deepEqual(await evaluateTopicEvidence([cases[0]], async () => ({ decisions: [{ id: 0, verdict: "supported", quote: cases[0].evidence,
    sameInstructionalMeaning: true, substantiveCoverage: true, reason: "Missing coverage relation must invalidate the decision." }] }),
    { termGate: false }), [{ verdict: "unavailable", reason: "invalid_decision" }]);
});

test("week scope accepts a substantive part of the scheduled block and still refuses adjacent or incidental treatment", async () => {
  const scope = "Computer Hardware; Processor, memory, and motherboard; Storage devices";
  const evidence = [
    "This chapter explains how processors and memory work together on the motherboard.",
    "Storage devices include hard drives and solid-state drives.",
    "A motherboard is a printed circuit board.",
    "A shopping list includes memory cards and storage boxes.",
    "The history of computer hardware spans several decades.",
  ];
  const cases = evidence.map(text => ({ topic: scope, headingContext: "Computer Hardware", evidence: text }));
  const relations = [
    { sameInstructionalMeaning: true, substantiveCoverage: true, coverageRelation: "partial_component" },
    { sameInstructionalMeaning: true, substantiveCoverage: true, coverageRelation: "full_component" },
    { sameInstructionalMeaning: false, substantiveCoverage: true, coverageRelation: "partial_component" },
    { sameInstructionalMeaning: true, substantiveCoverage: true, coverageRelation: "related_only" },
    { sameInstructionalMeaning: true, substantiveCoverage: false, coverageRelation: "partial_component" },
  ];
  const results = await evaluateTopicEvidence(cases, async ({ syllabusPrompt, systemPrompt }) => {
    assert.match(systemPrompt, /scheduled week's scope/);
    assert.match(systemPrompt, /partial_component when it establishes a substantive part/);
    return { decisions: JSON.parse(syllabusPrompt).cases.map(item => ({ id: item.id, verdict: "supported", quote: item.evidence,
      ...relations[item.id], reason: "Assess the scheduled week as a whole." })) };
  }, { termGate: false, scope: "week" });
  assert.deepEqual(results.map(result => result.verdict), ["supported", "supported", "unsupported", "unsupported", "unsupported"]);
  assert.equal(results[2].reason, "different_instructional_meaning");
  assert.equal(results[3].reason, "related_only");
  assert.equal(results[4].reason, "incidental_mention");
  // Component scope keeps its stricter rule on the same partial decision.
  assert.equal((await evaluateTopicEvidence([cases[0]], async ({ syllabusPrompt }) => ({
    decisions: [{ id: 0, verdict: "supported", quote: JSON.parse(syllabusPrompt).cases[0].evidence,
      ...relations[0], reason: "Only part of the component." }],
  }), { termGate: false }))[0].verdict, "unsupported");
});

test("a 361-char related_only refusal is truncated and stays unsupported/related_only (not unavailable)", async context => {
  const warnings = [];
  context.mock.method(console, "warn", message => warnings.push(message));
  const scope = "Evaluating research and critical appraisal of scholarly works in computing";
  const evidence = "This book teaches research design, sampling and measurement for scholarly studies.";
  const base = "The excerpt teaches adjacent research evaluation and sampling but omits the required critical appraisal of scholarly works and the stakeholder needs assessment instrumentation in computing. ";
  const longReason = base.repeat(4).slice(0, 361);
  assert.equal(longReason.length, 361);
  const result = await evaluateTopicEvidence([{ topic: scope, evidence }], async () => ({
    decisions: [{ id: 0, verdict: "unsupported", sameInstructionalMeaning: false, substantiveCoverage: false,
      coverageRelation: "related_only", reason: longReason }],
  }), { termGate: false, scope: "week" });
  assert.deepEqual(result, [{ verdict: "unsupported", reason: "related_only", explanation: result[0].explanation,
    coverageRelation: "related_only", substantiveCoverage: false, sameInstructionalMeaning: false }]);
  assert.equal(typeof result[0].explanation, "string");
  assert.ok(result[0].explanation.length <= 350, `reason not capped: ${result[0].explanation.length}`);
  assert.ok(longReason.startsWith(result[0].explanation), "the truncated reason is a verbatim prefix, not a rewrite");
  assert.equal(warnings.filter(line => line.includes("invalid_decision")).length, 0, "a valid refusal is never mislabeled invalid_decision");
  const repairs = warnings.filter(line => line.startsWith("[ai/references] repaired_reason "))
    .map(line => JSON.parse(line.slice("[ai/references] repaired_reason ".length)));
  assert.equal(repairs.length, 1);
  assert.deepEqual({ originalLength: repairs[0].originalLength, verdict: repairs[0].verdict, coverageRelation: repairs[0].coverageRelation,
    repairedLength: repairs[0].repairedLength }, { originalLength: 361, verdict: "unsupported", coverageRelation: "related_only", repairedLength: result[0].explanation.length });
});

test("only genuinely malformed week decisions stay unavailable; a transport error is not masked", async context => {
  const warnings = [];
  context.mock.method(console, "warn", message => warnings.push(message));
  const cases = [{ topic: "Evaluating research", evidence: "Evaluating research design and sampling." }];
  const badRelation = await evaluateTopicEvidence(cases, async () => ({ decisions: [{ id: 0, verdict: "unsupported",
    sameInstructionalMeaning: false, substantiveCoverage: false, coverageRelation: "not_a_relation", reason: "Bad relation." }] }),
  { termGate: false, scope: "week" });
  assert.deepEqual(badRelation, [{ verdict: "unavailable", reason: "invalid_decision" }]);
  const missingReason = await evaluateTopicEvidence(cases, async () => ({ decisions: [{ id: 0, verdict: "unsupported",
    sameInstructionalMeaning: false, substantiveCoverage: false, coverageRelation: "related_only" }] }),
  { termGate: false, scope: "week" });
  assert.deepEqual(missingReason, [{ verdict: "unavailable", reason: "invalid_decision" }]);
  await assert.rejects(evaluateTopicEvidence(cases, async () => { throw new Error("provider unavailable"); },
    { termGate: false, scope: "week" }), /provider unavailable/, "a real transport failure still propagates");
});

test("transport retains malformed decisions for strict validation; only over-long reasons are repaired at the boundary", async () => {
  const { z } = require("zod");
  const { parseAndValidate } = require("../src/modules/ai/llm/parse-validate");
  const cases = Array.from({ length: 6 }, () => ({ topic: "CPU", evidence: "CPU instruction execution and memory transfers.", evidenceBasis: "catalog_description" }));
  const valid = id => ({ id, verdict: "supported", quote: cases[id].evidence, sameInstructionalMeaning: true,
    substantiveCoverage: true, coverageRelation: "full_component", reason: "Explicit treatment." });
  const results = await evaluateTopicEvidence(cases, async options => {
    const decisions = [valid(0), { ...valid(1), reason_short: "Extra field" }, { ...valid(2), reason: "x".repeat(351) },
      { ...valid(3), sameInstructionalMeaning: "true" }, { ...valid(4), quote: "CPU quote belonging to another source." }, valid(5)];
    const requested = z.toJSONSchema(options.zodSchema);
    assert.equal(requested.properties.decisions.items.additionalProperties, false);
    assert.equal(options.zodSchema.safeParse({ decisions }).success, false);
    // The requested schema still enforces the 350-char cap; §75 only repairs the
    // raw decision at the transport boundary before strict per-decision parsing.
    assert.equal(options.zodSchema.safeParse({ decisions: [{ ...valid(0), reason: "x".repeat(351) }] }).success, false);
    assert.deepEqual(Object.keys(JSON.parse(options.syllabusPrompt).formatExample.decisions[0]).sort(),
      ["id", "verdict", "sameInstructionalMeaning", "substantiveCoverage", "coverageRelation", "reason"].sort());
    return parseAndValidate(JSON.stringify({ decisions }), options.responseSchema, undefined, options.schemaOptions);
  }, { termGate: false });
  assert.deepEqual(results.map(result => result.verdict), ["supported", "supported", "supported", "unavailable", "unsupported", "supported"]);
  // §136 — an extra key no longer discards a complete decision.
  assert.equal(results[1].quote, cases[1].evidence);
  assert.equal(results[3].reason, "invalid_decision");
  assert.equal(results[4].reason, "quote_unverified");
});

test("malformed duplicates cannot authorize a valid sibling with the same ID", async () => {
  const cases = Array.from({ length: 4 }, () => ({ topic: "CPU", evidence: "CPU instruction execution and memory transfers." }));
  const decision = id => ({ id, verdict: "supported", quote: cases[0].evidence, sameInstructionalMeaning: true,
    substantiveCoverage: true, coverageRelation: "full_component", reason: "Explicit treatment." });
  const results = await evaluateTopicEvidence(cases, async () => ({ decisions: [decision(0), { ...decision(0), reason_short: "Invalid duplicate" },
    decision(2), { ...decision(1), id: 99 }] }), { termGate: false });
  assert.equal(results[0].verdict, "unavailable");
  assert.equal(results[1].verdict, "unavailable");
  assert.equal(results[2].verdict, "supported");
  assert.equal(results[3].verdict, "unavailable");
  // §136 — an extra key no longer invalidates a complete decision; duplicate
  // IDs are still rejected by the count guard, and a missing field still fails.
  assert.deepEqual(await evaluateTopicEvidence(cases.slice(0, 2), async () => ({ decisions: [0, 1].map(id => ({ ...decision(id), reason_short: "Invalid" })) }),
    { termGate: false }), cases.slice(0, 2).map(item => ({ verdict: "supported", quote: item.evidence })));
  assert.deepEqual(await evaluateTopicEvidence(cases.slice(0, 2), async () => ({ decisions: [0, 1].map(id => ({ ...decision(id), reason: undefined })) }),
    { termGate: false }), [{ verdict: "unavailable", reason: "invalid_decision" }, { verdict: "unavailable", reason: "invalid_decision" }]);
  await assert.rejects(evaluateTopicEvidence(cases, async () => ({ decisions: [], unexpected: true }), { termGate: false }));
});

test("syllabus text normalization cannot rewrite quotes; over-long reasons are repaired at the word boundary", async () => {
  const { parseAndValidate } = require("../src/modules/ai/llm/parse-validate");
  const evidence = "CPU instruction execution in Prelim/Midterm laboratory activities.";
  const cases = [{ topic: "CPU", evidence }, { topic: "CPU", evidence }];
  const results = await evaluateTopicEvidence(cases, async options => {
    const raw = { decisions: cases.map((item, id) => ({ id, verdict: "supported", quote: item.evidence,
      sameInstructionalMeaning: true, substantiveCoverage: true, coverageRelation: "full_component",
      reason: id === 0 ? "Explicit treatment." : "Midterm/".repeat(50) + "Prelim" })) };
    const parsed = parseAndValidate(JSON.stringify(raw), options.responseSchema, undefined, options.schemaOptions);
    assert.deepEqual(parsed, raw, "preserve raw values until strict per-decision validation");
    return parsed;
  }, { termGate: false });
  // The long reason is truncated (not rewritten by syllabus normalization) and
  // the otherwise valid supported decision stands on its own verbatim quote.
  assert.deepEqual(results, [{ verdict: "supported", quote: evidence }, { verdict: "supported", quote: evidence }]);
});

test("invalid decision diagnostics and the reason-repair log identify fields/limits without leaking context", async context => {
  const warnings = [];
  context.mock.method(console, "warn", message => warnings.push(message));
  const cases = Array.from({ length: 5 }, () => ({ topic: "CPU", evidence: "CPU instruction execution and memory transfers. PRIVATE_EVIDENCE",
    rowContext: "PRIVATE_ROW", courseContext: "PRIVATE_COURSE" }));
  const valid = id => ({ id, verdict: "supported", quote: "CPU instruction execution and memory transfers.",
    sameInstructionalMeaning: true, substantiveCoverage: true, coverageRelation: "full_component", reason: "Explicit treatment." });
  const decisions = [
    { ...valid(0), sameInstructionalMeaning: "true", apiKey: "PRIVATE_API_KEY" },
    { ...valid(1), reason: "x".repeat(351) },
    { ...valid(2), sameInstructionalMeaning: "true", reason_short: "PRIVATE_EXTRA_VALUE" },
    { ...valid(3), reason: "Bearer credential-value sk-secret-value token=private-token owner@example.com\nDO_NOT_SPLIT_LOG" },
    valid(4),
  ];
  delete decisions[3].coverageRelation;
  const result = await evaluateTopicEvidence(cases, async () => ({ decisions }), { termGate: false });
  assert.deepEqual(result.map(item => item.verdict), ["unavailable", "supported", "unavailable", "unavailable", "supported"]);
  assert.equal(decisions[0].sameInstructionalMeaning, "true", "logging cannot mutate or repair the response");
  assert.equal(decisions[2].reason_short, "PRIVATE_EXTRA_VALUE", "unknown keys are stripped from a COPY, not the response");
  const diagnostics = warnings.filter(line => line.startsWith("[ai/references] invalid_decision "))
    .map(line => JSON.parse(line.slice("[ai/references] invalid_decision ".length)));
  assert.equal(diagnostics.length, 6, "the repaired reason is not logged; the single re-ask logs the same three again");
  assert.equal(new Set(diagnostics.map(item => item.batchId)).size, 1);
  assert.deepEqual(diagnostics.map(item => item.caseId), [0, 2, 3, 0, 2, 3]);
  assert.deepEqual(diagnostics.map(item => item.attempt), ["initial", "initial", "initial", "reask", "reask", "reask"]);
  assert.ok(diagnostics.slice(3).every(item => item.initialRawJson && item.rawJson),
    "the re-ask diagnostic preserves both the first and the retry payload");
  assert.deepEqual(diagnostics[0].issues[0], { code: "invalid_type", path: ["sameInstructionalMeaning"], expected: "boolean" });
  assert.deepEqual(diagnostics[1].issues[0], { code: "invalid_type", path: ["sameInstructionalMeaning"], expected: "boolean" });
  // reason_short is stripped BEFORE Zod, so issues name only the genuinely
  // invalid field; the invented key itself survives in rawJson below.
  assert.equal(diagnostics[1].received.sameInstructionalMeaning.type, "string");
  assert.deepEqual(diagnostics[2].issues[0].path, ["coverageRelation"]);
  assert.match(diagnostics[1].rawJson, /reason_short/, "the invented key name survives in the masked raw preview");
  assert.doesNotMatch(diagnostics[1].rawJson, /PRIVATE_EXTRA_VALUE/, "but its value never does");
  const repairs = warnings.filter(line => line.startsWith("[ai/references] repaired_reason "))
    .map(line => JSON.parse(line.slice("[ai/references] repaired_reason ".length)));
  assert.equal(repairs.length, 1);
  assert.deepEqual({ caseId: repairs[0].caseId, originalLength: repairs[0].originalLength, repairedLength: repairs[0].repairedLength,
    verdict: repairs[0].verdict, coverageRelation: repairs[0].coverageRelation },
    { caseId: 1, originalLength: 351, repairedLength: 350, verdict: "supported", coverageRelation: "full_component" });
  const text = warnings.join("\n");
  for (const secret of ["PRIVATE_EVIDENCE", "PRIVATE_ROW", "PRIVATE_COURSE", "PRIVATE_UNEXPECTED_VALUE", "PRIVATE_API_KEY",
    "PRIVATE_EXTRA_VALUE", "credential-value", "sk-secret-value", "private-token", "owner@example.com"]) assert.ok(!text.includes(secret), secret);
  assert.ok(warnings.every(line => !line.includes("\n") && Buffer.byteLength(line) <= 8300));
  assert.match(text, /\[REDACTED\]/);
});

test("diagnostics stay bounded for hostile field names and handle primitive decisions and concurrent batches", async context => {
  const warnings = [];
  context.mock.method(console, "warn", message => warnings.push(message));
  const cases = Array.from({ length: 12 }, () => ({ topic: "CPU", evidence: "CPU instruction execution and memory transfers." }));
  await Promise.all([
    evaluateTopicEvidence(cases, async () => ({ decisions: cases.map(() => null) }), { termGate: false }),
    evaluateTopicEvidence(cases.slice(0, 1), async () => ({ decisions: [Object.fromEntries(Array.from({ length: 30 }, (_, index) =>
      [`${index}"${"😀".repeat(1000)}\n`, "PRIVATE_NESTED_VALUE"]))] }), { termGate: false }),
  ]);
  const lines = warnings.filter(line => line.startsWith("[ai/references] invalid_decision "));
  const diagnostics = lines.map(line => JSON.parse(line.slice("[ai/references] invalid_decision ".length)));
  assert.equal(lines.length, 11, "at most ten detailed diagnostics per batch");
  assert.equal(new Set(diagnostics.map(item => item.batchId)).size, 2);
  assert.ok(lines.every(line => Buffer.byteLength(line) <= 8300 && !line.includes("\n")));
  assert.ok(!warnings.join(" ").includes("PRIVATE_NESTED_VALUE"));
  assert.equal(diagnostics[0].receivedType, "null");
  assert.match(warnings.join(" "), /diagnostics=10/);
});

test("a supported verdict with a broken quote is re-anchored once and re-validated with the same guard", async () => {
  const calls = [];
  const result = await evaluateTopicEvidence([{ topic: "Operating systems", evidence: EXCERPT }], async options => {
    calls.push(JSON.parse(options.syllabusPrompt));
    if (calls.length === 1) return { decisions: [{ id: 0, verdict: "supported", quote: "covers operating system components in detail",
      sameInstructionalMeaning: true, substantiveCoverage: true, coverageRelation: "full_component", reason: "Explicit treatment." }] };
    const requote = calls[1];
    assert.equal(requote.spans.length, 1);
    assert.equal(requote.spans[0].id, 0);
    assert.ok(requote.spans[0].rejectedSpan.length > 0, "the rejected span is shown so the model can correct course");
    return { requotes: [{ id: 0, quote: SUPPORTED_QUOTE }] };
  }, { termGate: false });
  assert.deepEqual(result, [{ verdict: "supported", quote: SUPPORTED_QUOTE }], "the re-anchored span passes the identical guard");
  assert.equal(calls.length, 2, "exactly one bounded re-quote call");
});

test("a re-quote that still fails stays quote_unverified; clean quotes never trigger the extra call", async () => {
  let calls = 0;
  const failed = await evaluateTopicEvidence([{ topic: "Operating systems", evidence: EXCERPT }], async options => {
    calls += 1;
    const parsed = JSON.parse(options.syllabusPrompt);
    if (parsed.cases) return { decisions: [{ id: 0, verdict: "supported", quote: "covers operating system components in detail",
      sameInstructionalMeaning: true, substantiveCoverage: true, coverageRelation: "full_component", reason: "Explicit treatment." }] };
    return { requotes: [{ id: 0, quote: "still a paraphrase of the excerpt" }] };
  }, { termGate: false });
  assert.deepEqual(failed, [{ verdict: "unsupported", reason: "quote_unverified" }]);
  assert.equal(calls, 2);

  calls = 0;
  const clean = await evaluateTopicEvidence([{ topic: "Operating systems", evidence: EXCERPT }], async options => {
    calls += 1;
    if (JSON.parse(options.syllabusPrompt).cases) return { decisions: [{ id: 0, verdict: "supported", quote: SUPPORTED_QUOTE,
      sameInstructionalMeaning: true, substantiveCoverage: true, coverageRelation: "full_component", reason: "Explicit treatment." }] };
    calls = 99;
    return { requotes: [] };
  }, { termGate: false });
  assert.deepEqual(clean, [{ verdict: "supported", quote: SUPPORTED_QUOTE }]);
  assert.equal(calls, 1, "no re-quote call when every quote anchors");
});

// Concept-match tier (compound weeks). A candidate is supported when it
// substantively shares a constituent concept of the week, even through a
// different named technology; broad-field adjacency alone stays refused.
test("concept-match: different technology with a shared constituent concept is supported, broad-field-only is refused", async () => {
  const scope = "HTML/CSS/EJS templates; Node.js and Express server-side app; MySQL integration";
  const cases = [
    { topic: scope, headingContext: "Web Systems and Technologies",
      bookContext: "PHP & MySQL: web applications using PHP and MySQL",
      evidence: "This chapter covers server-side dynamic pages generated from templates and database CRUD with SQL, including getting and updating data in a MySQL database." },
    { topic: scope, headingContext: "Web Systems and Technologies", bookContext: "Web development: a broad survey",
      evidence: "This book is a broad survey of web development topics." },
  ];
  const results = await evaluateTopicEvidence(cases, async ({ syllabusPrompt, systemPrompt }) => {
    assert.match(systemPrompt, /shared constituent concept/);
    assert.match(systemPrompt, /Broader field adjacency is not concept overlap/);
    const input = JSON.parse(syllabusPrompt).cases;
    return { decisions: input.map(item => item.id === 0 ? {
      id: item.id, verdict: "supported", quote: "server-side dynamic pages generated from templates and database CRUD with SQL",
      sameInstructionalMeaning: true, substantiveCoverage: true, coverageRelation: "partial_component",
      reason: "Evidences server-side dynamic pages with SQL database CRUD; uses PHP rather than Node/Express.",
    } : {
      id: item.id, verdict: "supported", quote: "broad survey of web development topics",
      sameInstructionalMeaning: true, substantiveCoverage: true, coverageRelation: "related_only",
      reason: "Only broad web-development field adjacency; no EJS, Express or MySQL constituent concept is evidenced.",
    }) };
  }, { termGate: false, scope: "week" });
  assert.equal(results[0].verdict, "supported");
  assert.match(results[0].quote, /server-side dynamic pages generated from templates and database CRUD with SQL/);
  assert.equal(results[1].verdict, "unsupported");
  assert.equal(results[1].reason, "related_only");
});

test("concept-match keeps adjacent-only research/needs-assessment candidates refused", async () => {
  const scope = "Evaluating research and critical appraisal of scholarly works; stakeholder needs assessment instrumentation";
  const evidence = "This book teaches research design, sampling and measurement for scholarly studies and reviews literature on evaluation practice.";
  const results = await evaluateTopicEvidence([{ topic: scope, evidence }], async ({ systemPrompt }) => {
    assert.match(systemPrompt, /broad discipline title/);
    assert.match(systemPrompt, /Researching information systems and computing/);
    return { decisions: [{ id: 0, verdict: "supported", quote: "research design, sampling and measurement",
      sameInstructionalMeaning: true, substantiveCoverage: true, coverageRelation: "related_only",
      reason: "Broad research-field adjacency: reviews literature; no needs-assessment instrumentation or critical appraisal is evidenced." }] };
  }, { termGate: false, scope: "week" });
  assert.equal(results[0].verdict, "unsupported");
  assert.equal(results[0].reason, "related_only");
  assert.equal(results[0].coverageRelation, "related_only");
});
