"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { extractAcademicSubtopics, isAcademicTopic, selectRepairTopics, contextualTopicQueries, mergeTopicDescriptionMatches } = require("../src/modules/ai/references/plan-topics");
const { collectPlanTopics, deriveTopicQueries } = require("../src/modules/ai/generation/chunk-planner");

test("academic content survives administrative words and nested lists", () => {
  assert.equal(isAcademicTopic("Integration of quantitative and qualitative data"), true);
  assert.equal(isAcademicTopic("Orientation"), false);
  assert.equal(isAcademicTopic("Final exam"), false);
  assert.equal(isAcademicTopic("Institutional VMGO and course policies"), false);
  assert.equal(isAcademicTopic("VMGO and institutional policies"), false);
  assert.equal(isAcademicTopic("VMG and institutional policies"), false);
  assert.equal(isAcademicTopic("VMG and institutional policy analysis in computing"), true);
  assert.equal(isAcademicTopic("Course syllabus and institutional policies"), false);
  assert.equal(isAcademicTopic("Course overview and institutional policies"), false);
  assert.equal(isAcademicTopic("Course overview and institutional policies in software engineering"), true);
  assert.equal(isAcademicTopic("Course requirements and grading system"), false);
  assert.equal(isAcademicTopic("Grading system design"), true);
  assert.equal(isAcademicTopic("Grading system overview"), false);
  assert.equal(isAcademicTopic("VMGO and classroom policies"), false);
  assert.equal(isAcademicTopic("Consultation sessions"), false);
  assert.equal(isAcademicTopic("Comprehensive written assessment"), false);
  assert.equal(isAcademicTopic("Grading system overview in software engineering"), true);
  assert.equal(isAcademicTopic("Consultation sessions on algorithms"), true);
  assert.equal(isAcademicTopic("Comprehensive written assessment of network security"), true);
  assert.equal(isAcademicTopic("Institutional VMGO and course policies in computing research"), true);
  assert.deepEqual(extractAcademicSubtopics("<p>CARE Week</p><ul><li>Academic consultation and support</li><li>Assessment review and improvement</li><li>Course requirement completion</li></ul>"), []);
  assert.deepEqual(extractAcademicSubtopics("<p>CARE Week</p><ul><li>Academic consultation and support</li><li>Graph algorithms</li></ul>"), ["Graph algorithms"]);
  assert.deepEqual(extractAcademicSubtopics("<p>CARE WEEK</p><ul><li>Consultation sessions</li><li>Progress review</li><li>Academic support</li><li>Graph algorithms</li></ul>"), ["Graph algorithms"]);
  assert.deepEqual(extractAcademicSubtopics("<h3>CARE Week</h3><ul><li>Final consultation</li><li>Grade review</li><li>Completion procedures</li><li>Academic support for graph algorithms</li></ul>"), ["Academic support for graph algorithms"]);
  assert.deepEqual(extractAcademicSubtopics("<p>Software project</p><ul><li>Progress review</li><li>Grade review</li></ul>"), ["Progress review", "Grade review"]);
  assert.deepEqual(extractAcademicSubtopics("<ul><li>Institutional VMGO and course policies</li><li>Introduction to computing research</li></ul>"), ["Introduction to computing research"]);
  assert.deepEqual(extractAcademicSubtopics("<p>Orientation</p><ul><li>Course orientation</li><li>Research methods<ul><li>Mixed-method integration</li></ul></li><li>Final exam</li></ul>"), ["Research methods", "Mixed-method integration"]);
  assert.equal(extractAcademicSubtopics(`<ul>${Array.from({ length: 10 }, (_, i) => `<li>Topic ${i}</li>`).join("")}</ul>`).length, 10);
  assert.deepEqual(extractAcademicSubtopics("Orientation\nIntroduction to research"), ["Introduction to research"]);
  assert.deepEqual(extractAcademicSubtopics("<p>Introduction to research</p><ul><li>Course orientation</li></ul>"), ["Introduction to research"]);
  assert.deepEqual(extractAcademicSubtopics("Academic content", "care_week"), ["Academic content"]);
});

test("observed inline CARE and orientation boilerplate is excluded without dropping academic remainder", () => {
  const { buildTopicRequirements } = require("../src/modules/ai/references/plan-topics");
  const administrative = [
    "CARE WEEK - Consultation, Assessment, Reflection, Engagement",
    "CARE WEEK - Final Consultation and Grade Resolution",
    "Course requirements, grading policies, and classroom rules",
    "Course requirements and grading policies",
    "Institutional vision, mission, goals",
    "VMG, classroom policies, grading system, and course requirements",
    "Flexible learning arrangement: 70% onsite, 30% offsite",
  ];
  for (const topic of administrative) {
    assert.deepEqual(extractAcademicSubtopics(topic), [], topic);
    const [requirement] = buildTopicRequirements([{ topic }], { topicField: "topic" });
    assert.equal(requirement.classification, "administrative", topic);
    assert.deepEqual(requirement.topics, [], topic);
  }
  const mixed = [
    ["CARE WEEK - Consultation and graph algorithms", "Consultation and graph algorithms"],
    ["CARE WEEK - Assessment of network security", "Assessment of network security"],
    ["VMG and institutional policies in computing research", "VMG and institutional policies in computing research"],
    ["Course requirements and research ethics", "research ethics"],
    ["Institutional vision, mission, and analysis of institutional policy", "analysis of institutional policy"],
    ["Assessment methods and institutional ethics", "Assessment methods and institutional ethics"],
    ["Grading system design and classroom policy analysis", "Grading system design and classroom policy analysis"],
    ["Mission and trajectory planning", "Mission and trajectory planning"],
    ["Goals and objectives of software testing", "Goals and objectives of software testing"],
    ["Goals and objectives", "Goals and objectives"],
  ];
  for (const [topic, expected] of mixed) {
    assert.deepEqual(extractAcademicSubtopics(topic), [expected]);
    const [requirement] = buildTopicRequirements([{ topic }], { topicField: "topic" });
    assert.equal(requirement.classification, "instructional");
    assert.deepEqual(requirement.topics.map(item => item.text), [expected]);
  }
});

test("administrative conjuncts and headless fragments never become citation requirements", () => {
  const { buildTopicRequirements, decomposeTopicPhrase } = require("../src/modules/ai/references/plan-topics");
  assert.deepEqual(extractAcademicSubtopics("<ul><li>VMG of the institution, classroom policies, grading system</li></ul>", null), []);
  assert.deepEqual(extractAcademicSubtopics("<ul><li>Course overview, requirements, and deliverables</li></ul>", null), []);
  for (const topic of ["<ul><li>VMG of the institution, classroom policies, grading system</li></ul>", "<ul><li>Course overview, requirements, and deliverables</li></ul>"]) {
    const [requirement] = buildTopicRequirements([{ topic }], { topicField: "topic" });
    assert.equal(requirement.classification, "administrative", topic);
    assert.deepEqual(requirement.topics, [], topic);
  }
  assert.equal(isAcademicTopic("VMG and classroom policies for analysis"), true, "a scoped administrative conjunct stays academic");
  assert.deepEqual(decomposeTopicPhrase("Mechanical and electromechanical computing devices").components.map(component => component.phrase),
    ["Mechanical and electromechanical computing devices"]);
  assert.deepEqual(decomposeTopicPhrase("Computer generations and their defining technologies").components.map(component => component.phrase),
    ["Computer generations and their defining technologies"]);
});

test("generic shared heads inherit while multi-token conjuncts keep their own scope", () => {
  const { decomposeTopicPhrase } = require("../src/modules/ai/references/plan-topics");
  const conversions = decomposeTopicPhrase("Binary, octal, decimal, and hexadecimal conversions").components;
  assert.deepEqual(conversions.map(component => component.phrase), ["Binary conversions", "octal conversions", "decimal conversions", "hexadecimal conversions"]);
  assert.deepEqual(conversions.map(component => component.inherited), [true, true, true, false]);
  assert.deepEqual(decomposeTopicPhrase("Sequence, selection, and iteration structures").components.map(component => component.phrase),
    ["Sequence structures", "selection structures", "iteration structures"]);
  assert.deepEqual(decomposeTopicPhrase("Organizing, formatting, and sharing productivity outputs").components.map(component => component.phrase),
    ["Organizing productivity outputs", "formatting productivity outputs", "sharing productivity outputs"]);
  assert.deepEqual(decomposeTopicPhrase("Hardware standards and specifications").components.map(component => component.phrase),
    ["Hardware standards", "Hardware specifications"]);
  // Multi-token conjuncts never inherit a qualifier: the safe-practices
  // compound keeps its own scope instead of becoming "Security safe practices".
  assert.deepEqual(decomposeTopicPhrase("Security threats, safeguards, and safe practices").components.map(component => component.phrase),
    ["Security threats", "safeguards", "safe practices"]);
  assert.deepEqual(decomposeTopicPhrase("File systems, user accounts, and resource management").components.map(component => component.phrase),
    ["File systems", "user accounts", "resource management"]);
  assert.deepEqual(decomposeTopicPhrase("object-oriented and event-driven programming").components.map(component => component.phrase),
    ["object-oriented and event-driven programming"]);
  assert.deepEqual(decomposeTopicPhrase("Binary arithmetic").components.map(component => component.phrase), ["Binary arithmetic"]);
});

test("mixed orientation rows classify instructional and keep only the academic components", () => {
  const { buildTopicRequirements } = require("../src/modules/ai/references/plan-topics");
  const topic = "<p>Orientation</p><ul><li>VMG of the institution, classroom policies, grading system</li><li>Mechanical and electromechanical computing devices</li></ul>";
  const [requirement] = buildTopicRequirements([{ topic }], { topicField: "topic" });
  assert.equal(requirement.classification, "instructional");
  assert.deepEqual(requirement.topics.map(item => item.text), ["Mechanical and electromechanical computing devices"]);
  assert.deepEqual(requirement.topics[0].components.map(component => component.phrase), ["Mechanical and electromechanical computing devices"]);
});

test("planner uses declared CARE marker rather than hard-coded row_type", () => {
  const structure = { loops: [{ name: "plan", semantic: { confirmed: true, role: "learning_plan" }, fields: [
    { name: "topic", semantic: { confirmed: true, role: "learning_content" } },
    { name: "week_kind", binding: "care_week_flag", semantic: { confirmed: true, role: "care_week_flag" } },
  ] }] };
  const topics = collectPlanTopics({ plan: [{ topic: "CARE Week", week_kind: "care_week" }, { topic: "Mixed method integration", week_kind: "normal" }] }, structure);
  assert.equal(topics[0].rowType, "care_week");
  assert.deepEqual(deriveTopicQueries({}, structure, topics), ["Mixed method integration"]);
});

test("repair budget prioritizes missing candidates and rotates fairly across rows", () => {
  const rows = [
    { referenceReview: { diagnostics: [{ subtopic: "Partial A", status: "partial" }, { subtopic: "Flowchart", status: "no_usable_candidates" }, { subtopic: "Outage", status: "no_usable_candidates", search: { descriptionFailed: true } }] } },
    { referenceReview: { diagnostics: [{ subtopic: "Missing B", status: "no_usable_candidates" }, { subtopic: "Second B", status: "unsupported" }] } },
    { referenceReview: { diagnostics: [{ subtopic: "Partial C", status: "partial" }, { subtopic: "Unknown", status: "confirmation_unavailable" }] } },
  ];
  assert.deepEqual(selectRepairTopics(rows, 4), ["Flowchart", "Missing B", "Partial C", "Partial A"]);
  assert.deepEqual(selectRepairTopics(rows, 10), ["Flowchart", "Missing B", "Partial C", "Partial A", "Second B"]);
});

test("generic CARE activities do not consume a repair slot needed by academic content", () => {
  const content = [
    "<p>CARE WEEK</p><ul><li>Progress review</li><li>Academic support</li></ul>",
    "<p>Networks</p><ul><li>Network architectures</li><li>Internet protocols</li></ul>",
  ];
  const rows = content.map(topic => ({ referenceReview: { diagnostics: extractAcademicSubtopics(topic).map(subtopic => ({ subtopic, status: "unsupported" })) } }));
  assert.deepEqual(selectRepairTopics(rows, 2), ["Network architectures", "Internet protocols"]);
});

test("contextual search skips ambiguous headings and preserves academic CARE content", () => {
  const topics = [
    { text: "<p>Number Systems and Conversions</p><ul><li>Conversion methods</li></ul>" },
    { text: "<p>Network Security</p><ul><li>Conversion methods</li></ul>" },
    { text: "<p>CARE Week</p><ul><li>Graph algorithms</li></ul>", rowType: "care_week" },
    { text: "<p>Hardware Components</p><ul><li>Internal system components</li></ul>" },
  ];
  const queries = contextualTopicQueries(topics);
  assert.equal(queries.has("Conversion methods"), false);
  assert.equal(queries.get("Graph algorithms"), "CARE Week algorithms");
  assert.equal(queries.get("Internal system components"), "Hardware Components Internal");
});

test("bounded description search retains top literal and contextual matches without duplicates", () => {
  const literal = [{ id: "explicit" }, { id: "shared" }, { id: "literal" }];
  const contextual = [{ id: "shared" }, ...Array.from({ length: 10 }, (_, i) => ({ id: `context-${i}` }))];
  assert.deepEqual(mergeTopicDescriptionMatches(contextual, literal, 4).map(book => book.id), ["shared", "explicit", "context-0", "context-1"]);
});

test("ambiguous decomposition uses bounded source spans and refuses missing qualifiers", async () => {
  const { buildTopicRequirements, resolveAmbiguousTopics } = require("../src/modules/ai/references/plan-topics");
  const requirements = buildTopicRequirements([{ topic: "Programming (CPU and memory)", refs: "" }], { topicField: "topic" });
  assert.equal(requirements[0].topics[0].decompositionPending, true);
  const response = components => async () => ({ topics: [{ rowId: requirements[0].rowId, topicId: "t1", outcome: "resolved", components }] });
  await resolveAmbiguousTopics(requirements, response([{ spans: [{ start: 13, end: 16 }] }]));
  assert.equal(requirements[0].topics[0].decompositionPending, true, "dropping programming/memory must not resolve the requirement");
  await resolveAmbiguousTopics(requirements, response([
    { spans: [{ start: 0, end: 11 }, { start: 13, end: 16 }] },
    { spans: [{ start: 0, end: 11 }, { start: 21, end: 27 }] },
  ]));
  assert.equal(requirements[0].topics[0].decompositionPending, false);
  assert.deepEqual(requirements[0].topics[0].components.map(component => component.phrase), ["Programming CPU", "Programming memory"]);
});

test("only explicitly scoped earlier weeks supply assessment requirements", () => {
  const { buildTopicRequirements } = require("../src/modules/ai/references/plan-topics");
  const rows = [{ week: "1", topic: "CPU" }, { week: "2", topic: "Memory" }, { week: "3", topic: "Review weeks 1-2" }, { week: "4", topic: "Comprehensive concept review" }];
  const requirements = buildTopicRequirements(rows, { topicField: "topic", weekField: "week" });
  assert.equal(requirements[2].classification, "assessment");
  assert.deepEqual(requirements[2].topics.map(topic => topic.text), ["CPU", "Memory"]);
  assert.equal(requirements[2].assessmentScope.length, 2);
  assert.equal(requirements[3].assessmentScope, undefined);
  assert.equal(requirements[3].topics.length, 0);
  const missingWeek = buildTopicRequirements([rows[0], { week: "3", topic: "Review weeks 1-2" }], { topicField: "topic", weekField: "week" });
  assert.equal(missingWeek[1].assessmentScope, undefined);
});

test("requirements retain shared domain qualifiers and classify headed exam/CARE rows without searching their boilerplate", () => {
  const { buildTopicRequirements, decomposeTopicPhrase } = require("../src/modules/ai/references/plan-topics");
  assert.deepEqual(decomposeTopicPhrase("Binary, decimal, hexadecimal systems").components.map(component => component.phrase), ["Binary systems", "decimal systems", "hexadecimal systems"]);
  assert.deepEqual(decomposeTopicPhrase("OS functions and architecture").components.map(component => component.phrase), ["OS functions", "OS architecture"]);
  assert.deepEqual(decomposeTopicPhrase("Software installation and configuration").components.map(component => component.phrase), ["Software installation", "Software configuration"]);
  const rows = [
    { topic: "<p>Midterm Examination</p><ul><li>Written examination coverage</li><li>Practical assessment components</li></ul>" },
    { topic: "<p>CARE Week</p><ul><li>Consultation and academic support</li><li>Assessment review and completion</li></ul>" },
    { topic: "<p>CARE Week</p><ul><li>Final consultation and grade resolution</li><li>Course completion procedures</li></ul>" },
    { topic: "<p>CARE Week</p><ul><li>Academic support</li><li>Graph algorithms</li></ul>" },
    { topic: "<p>Course Orientation and Introduction to Computing</p><ul><li>Course requirements and classroom policies</li><li>Historical evolution of computers</li></ul>" },
  ];
  const requirements = buildTopicRequirements(rows, { topicField: "topic" });
  assert.deepEqual(requirements.slice(0, 3).map(item => item.classification), ["assessment", "administrative", "administrative"]);
  assert.ok(requirements.slice(0, 3).every(item => item.topics.length === 0));
  assert.equal(requirements[0].assessmentScope, undefined, "an exam heading cannot invent earlier-week scope");
  assert.deepEqual(requirements[3].topics.map(topic => topic.text), ["Graph algorithms"], "CARE headings do not hide real instructional content");
  assert.deepEqual(requirements[4].topics.map(topic => topic.text), ["Historical evolution of computers"]);
});

test("observed CARE administration is exempt in both discovery and requirement planning without hiding academic variants", () => {
  const { buildTopicRequirements } = require("../src/modules/ai/references/plan-topics");
  const rows = [
    { topic: "<p><strong>CARE Week</strong></p><ul><li>Academic consultation</li><li>Performance review</li><li>Requirement resolution</li></ul>" },
    { topic: "<p>CARE Week</p><ul><li>Final grade consultation</li><li>Academic performance review</li><li>Course completion procedures</li></ul>" },
    { topic: "<p>CARE Week</p><ul><li>Performance review of processor architectures</li><li>Requirement resolution in software engineering</li></ul>" },
    { topic: "<p>CARE WEEK</p><ul><li>Academic consultation</li><li>Assessment review</li><li>Requirement completion</li></ul>" },
    { topic: "<p>CARE WEEK and Final Examination</p><ul><li>Final consultation</li><li>Comprehensive assessment</li><li>Course evaluation</li></ul>" },
  ];
  const requirements = buildTopicRequirements(rows, { topicField: "topic" });
  assert.ok(requirements.slice(0, 2).every(row => row.classification === "administrative" && row.topics.length === 0));
  assert.ok(rows.slice(0, 2).every(row => extractAcademicSubtopics(row.topic).length === 0));
  assert.equal(requirements[2].classification, "instructional");
  assert.equal(requirements[2].topics.length, 2);
  assert.equal(extractAcademicSubtopics(rows[2].topic).length, 2);
  assert.ok(requirements.slice(3).every(row => row.classification === "administrative" && !row.topics.length));
});

test("Oxford commas preserve shared heads and qualifiers instead of producing conjunction fragments", () => {
  const { decomposeTopicPhrase } = require("../src/modules/ai/references/plan-topics");
  for (const [phrase, expected] of [
    ["Binary, decimal, and hexadecimal number systems", ["Binary number systems", "decimal number systems", "hexadecimal number systems"]],
    ["Network types, topologies, and protocols", ["Network types", "Network topologies", "Network protocols"]],
    ["CPU, memory, storage devices, and peripheral components", ["CPU", "memory", "storage devices", "peripheral components"]],
    ["OS functions, types, and user interfaces", ["OS functions", "OS types", "user interfaces"]],
  ]) assert.deepEqual(decomposeTopicPhrase(phrase).components.map(component => component.phrase), expected, phrase);
});
