"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const { applyAiUpdate } = require("../src/modules/syllabus/services/ai-update-apply.service");
const { proposalService, contentNodes } = require("../src/modules/ai");
const { prisma } = require("../src/shared/lib/db");
const { resolveTopicSdgs } = require("../src/modules/sdg");
const { COURSE_SDG_SELECTION, TOPIC_ROW_ID, TOPIC_SDG_IDS } = require("@syllabus-system/shared");
const { persistFreshGenerationProposal } = require("../src/modules/ai/generation/fresh-generation-proposal");

const BASE_UPDATED_AT = new Date("2026-10-11T10:00:00.000Z");
const SAVED_UPDATED_AT = new Date("2026-10-11T10:05:00.000Z");

test("full generation creates durable field-review proposals and preserves fixed cells", async () => {
  const syllabus = createMockSyllabus();
  syllabus.template.structure.loops[1].fields[0].locked = true;
  const db = withDb(syllabus);
  try {
    const proposal = await persistFreshGenerationProposal({
      suggestion: { course_outcomes: [{ code: "WRONG", description: "Generated outcome" }] },
      structure: syllabus.template.structure, currentContents: syllabus.contents,
      syllabusId: syllabus.id, actorId: "user_instructor", baseUpdatedAt: BASE_UPDATED_AT.toISOString(),
      standardsRevision: "rev_1", course: syllabus.courses,
    });
    assert.ok(db.aiUpdates.has(proposal.proposalId));
    assert.equal(proposal.groups[0].authorization.mode, "section_rows");
    assert.equal(proposal.groups[0].changes[0].code, "CO1");
    const result = await db.apply({ syllabusId: syllabus.id, proposalId: proposal.proposalId,
      groupIds: [proposal.groups[0].id], fieldDecisions: [{ groupId: proposal.groups[0].id,
        rowIndex: 0, field: "description", decision: "accept" }],
      user: { id: "user_instructor", role: "INSTRUCTOR" } });
    assert.equal(result.contents.course_outcomes[0].description, "Generated outcome");
    assert.equal(result.contents.course_outcomes[0].code, "CO1");
    assert.deepEqual(result.contents.learning_plan, syllabus.contents.learning_plan);
  } finally { db.restore(); }
});

for (const order of [["learning_plan", "course_outcomes"], ["course_outcomes", "learning_plan"]]) {
  test(`full generation accepts sections separately in order ${order.join(", ")}`, async () => {
    const syllabus = createMockSyllabus();
    const db = withDb(syllabus);
    try {
      const suggestion = {
        learning_plan: syllabus.contents.learning_plan.map(row => ({ ...row, topic: row.row_type === "care_week" ? row.topic : "Updated topic" })),
        course_outcomes: [{ code: "CO1", description: "Updated outcome" }],
      };
      const proposal = await persistFreshGenerationProposal({ suggestion,
        structure: syllabus.template.structure, currentContents: syllabus.contents,
        syllabusId: syllabus.id, actorId: "user_instructor", course: syllabus.courses });
      for (const section of order) {
        const group = proposal.groups.find(entry => entry.targetSection === section);
        await db.apply({ syllabusId: syllabus.id, proposalId: proposal.proposalId,
          groupIds: [group.id], user: { id: "user_instructor", role: "INSTRUCTOR" } });
        assert.deepEqual(db.state.contents[section], suggestion[section]);
      }
      assert.equal(db.aiUpdates.get(proposal.proposalId).status, "APPLIED");
    } finally { db.restore(); }
  });
}

test("full generation keeps intervening manual dependency edits stale", async () => {
  const syllabus = createMockSyllabus();
  const db = withDb(syllabus);
  try {
    const proposal = await persistFreshGenerationProposal({
      suggestion: { learning_plan: syllabus.contents.learning_plan,
        course_outcomes: [{ code: "CO1", description: "Generated outcome" }] },
      structure: syllabus.template.structure, currentContents: syllabus.contents,
      syllabusId: syllabus.id, actorId: "user_instructor", course: syllabus.courses });
    db.state.contents.learning_plan[0].topic = "Manual change";
    const group = proposal.groups.find(entry => entry.targetSection === "course_outcomes");
    await assert.rejects(db.apply({ syllabusId: syllabus.id, proposalId: proposal.proposalId,
      groupIds: [group.id], user: { id: "user_instructor", role: "INSTRUCTOR" } }), error => error.status === 409);
    assert.equal(db.state.contents.course_outcomes[0].description, "Outcome 1");
  } finally { db.restore(); }
});

test("groups reading the same context can be accepted separately", async () => {
  const db = withDb(createMockSyllabus());
  try {
    const proposal = appendProposal(db.state, { groups: [
      { id: "A", operation: "APPEND", targetSection: "learning_plan",
        metadata: { contextReadKeys: ["course_outcomes"] },
        changes: [{ week: "Week 10", topic: "Graphs", row_type: "normal" }] },
      { id: "B", operation: "APPEND", targetSection: "notes",
        metadata: { contextReadKeys: ["course_outcomes"] }, changes: "<p>New note.</p>" },
    ] });
    await proposalService.persistProposal(proposal);
    for (const id of ["A", "B"]) await db.apply({ syllabusId: db.state.id,
      proposalId: proposal.proposalId, groupIds: [id], user: { id: "user_instructor", role: "INSTRUCTOR" } });
    assert.equal(db.aiUpdates.get(proposal.proposalId).status, "APPLIED");
  } finally { db.restore(); }
});

test("a schedule bundle is accepted only as one decision", async () => {
  const db = withDb(createMockSyllabus());
  try {
    const bundle = [{ sectionKey: "learning_plan" }, { sectionKey: "notes" }];
    const metadata = { scheduleBundle: bundle, contextReadKeys: ["learning_plan", "notes"] };
    const proposal = appendProposal(db.state, { groups: [
      { id: "plan", operation: "APPEND", targetSection: "learning_plan", metadata,
        changes: [{ week: "Week 10", topic: "Graphs", row_type: "normal" }] },
      { id: "outline", operation: "APPEND", targetSection: "notes", metadata,
        changes: "<p>Projected outline.</p>" },
    ] });
    await proposalService.persistProposal(proposal);
    const baseline = structuredClone(db.state.contents);
    const request = { syllabusId: db.state.id, proposalId: proposal.proposalId,
      user: { id: "user_instructor", role: "INSTRUCTOR" } };

    await assert.rejects(db.apply({ ...request, groupIds: ["plan"] }),
      error => error.status === 400 && /accepted together/.test(error.message));
    await assert.rejects(db.apply({ ...request, groupIds: ["plan"], rejectedGroupIds: ["outline"] }),
      error => error.status === 400 && /accepted together/.test(error.message));
    assert.deepEqual(db.state.contents, baseline, "a refused joint decision writes nothing");

    const result = await db.apply({ ...request, groupIds: ["plan", "outline"] });
    assert.equal(result.contents.learning_plan.length, 4);
    assert.match(result.contents.notes, /Projected outline\./);
    assert.equal(db.aiUpdates.get(proposal.proposalId).status, "APPLIED");
  } finally { db.restore(); }
});

test("full generation refuses an empty required table without storing a destructive proposal", async () => {
  const syllabus = createMockSyllabus();
  const db = withDb(syllabus);
  try {
    await assert.rejects(persistFreshGenerationProposal({
      suggestion: { course_outcomes: [] }, structure: syllabus.template.structure,
      currentContents: syllabus.contents, syllabusId: syllabus.id,
      actorId: "user_instructor", course: syllabus.courses,
    }), error => error.status === 422 && error.message.includes("empty or incomplete"));
    assert.equal(db.aiUpdates.size, 0);
    assert.deepEqual(db.state.contents, syllabus.contents);
  } finally { db.restore(); }
});

// Mock syllabus data, Prisma-shaped: the row persists `standardsSnapshot`
// (there is no standardsRevision column) and the template declares the actual
// columns each loop owns.
function createMockSyllabus(overrides = {}) {
  return {
    id: "syl_test_1",
    status: "DRAFT",
    archived: false,
    courseId: "course_1",
    curriculumId: "curr_1",
    templateId: "tmpl_1",
    creatorId: "user_instructor",
    standardsSnapshot: { revision: "rev_1", selectedProgramOutcomes: [], managedValues: {} },
    updatedAt: BASE_UPDATED_AT,
    createdAt: BASE_UPDATED_AT,
    contents: {
      learning_plan: [
        { week: "Week 1", topic: "Orientation", row_type: "normal" },
        { week: "Weeks 2-8", topic: "Algorithms", row_type: "normal" },
        { week: "Week 9", topic: "CARE Week", row_type: "care_week" },
      ],
      course_outcomes: [
        { code: "CO1", description: "Outcome 1" },
      ],
      notes: "<p>Original notes.</p>",
    },
    template: {
      id: "tmpl_1",
      structure: {
        loops: [
          {
            name: "learning_plan",
            semantic: { id: "learning-plan-id", role: "learning_plan", confirmed: true },
            binding: "table_instruction",
            fields: [
              { name: "week", binding: "week_range" },
              { name: "topic", binding: "learning_content" },
              { name: "row_type", binding: "care_week_flag" },
            ],
          },
          {
            name: "course_outcomes",
            semantic: { id: "outcomes-id", role: "course_outcomes", confirmed: true },
            binding: "course_outcomes",
            fields: [{ name: "code", binding: "outcome_code" }, { name: "description", binding: "course_outcomes" }],
          },
        ],
      },
    },
    courses: { courseCode: "CS101", title: "Introduction to Algorithms" },
    instructors: [{ id: "user_instructor", name: "Dr. Instructor" }],
    ...overrides,
  };
}

/**
 * The apply path runs inside a Serializable transaction, so it reads the
 * proposal from `syllabus_ai_update` and writes the draft with a conditional
 * update — there is no in-memory apply fallback to fake. This harness stands
 * in for those delegates: `$transaction` hands back the same client, the
 * syllabus row is a mutable in-memory record, and `updateMany` only matches
 * while `updatedAt` still agrees (real optimistic concurrency).
 *
 * `syllabusAiUpdate` is installed as a fake delegate: the checked-in Prisma
 * client in this worktree predates the new model, so the real delegate is
 * undefined until `prisma generate` runs.
 */
function withDb(initialSyllabus, options = {}) {
  const state = {
    ...initialSyllabus,
    contents: structuredClone(initialSyllabus.contents),
    updatedAt: initialSyllabus.updatedAt ?? BASE_UPDATED_AT,
  };
  const aiUpdates = new Map();
  const patches = [];
  let rowLockCount = 0;
  const assign = (target, key, value) => {
    patches.push([target, key, Object.prototype.hasOwnProperty.call(target, key), target[key]]);
    target[key] = value;
  };
  const restore = () => {
    for (const [target, key, existed, original] of patches.reverse()) {
      if (existed) target[key] = original;
      else delete target[key];
    }
    patches.length = 0;
  };

  assign(prisma, "$transaction", async (fn) => fn(prisma));
  assign(prisma, "$queryRaw", async (query) => {
    if (query.join("").includes("FOR UPDATE")) rowLockCount += 1;
    return [];
  });
  assign(prisma.syllabus, "findUnique", async () => ({
    ...state,
    contents: structuredClone(state.contents),
  }));
  assign(prisma.syllabus, "updateMany", async ({ where, data }) => {
    const expected = where?.updatedAt;
    if (expected && new Date(expected).getTime() !== state.updatedAt.getTime()) {
      return { count: 0 };
    }
    Object.assign(state, structuredClone(data), { updatedAt: SAVED_UPDATED_AT });
    return { count: 1 };
  });
  assign(prisma.syllabus, "update", async ({ data }) => {
    Object.assign(state, structuredClone(data), {
      updatedAt: new Date("2026-10-11T10:10:00.000Z"),
    });
    return { ...state, contents: structuredClone(state.contents) };
  });
  assign(prisma.curriculumCourse, "findFirst", async () => null);
  assign(prisma, "syllabusAiUpdate", {
    create: async ({ data }) => {
      const record = { ...data, createdAt: new Date(), updatedAt: new Date() };
      if (options.failCreate) throw Object.assign(new Error("db down"), { code: "P1001" });
      aiUpdates.set(record.id, record);
      return record;
    },
    findUnique: async ({ where }) => {
      if (where.id) return aiUpdates.get(where.id) ?? null;
      if (where.requestId) {
        return [...aiUpdates.values()].find((r) => r.requestId === where.requestId) ?? null;
      }
      return null;
    },
    update: async ({ where, data }) => {
      const record = aiUpdates.get(where.id);
      if (!record) throw Object.assign(new Error("Record not found"), { code: "P2025" });
      Object.assign(record, data);
      return record;
    },
  });

  return { state, aiUpdates, apply: applyAiUpdate, restore, getRowLockCount: () => rowLockCount };
}

test("cell review accepts one field, rejects another, then accepts only remaining changes", async () => {
  const syllabus = createMockSyllabus();
  syllabus.template.structure.loops.push({ name: "review_table", fields: [
    { name: "a" }, { name: "b" }, { name: "fixed", locked: true },
  ] });
  syllabus.contents.review_table = [
    { a: "A", b: "B", fixed: "Institutional value", [TOPIC_ROW_ID]: "stable-a" },
    { a: "C", b: "D", fixed: "Institutional value", [TOPIC_ROW_ID]: "stable-b" },
  ];
  const db = withDb(syllabus);
  try {
    const proposal = await proposalService.persistProposal(proposalService.createProposal({
      syllabusId: syllabus.id, actorId: "user_instructor", baseUpdatedAt: BASE_UPDATED_AT.toISOString(),
      standardsRevision: "rev_1", template: syllabus.template.structure, course: syllabus.courses,
      baselineContents: syllabus.contents,
      groups: [{ id: "cells", operation: "REFINE", targetSection: "review_table",
        authorization: { mode: "cells", cells: ["0:a", "0:b", "1:b"] },
        changes: { 0: { a: "New A", b: "New B" }, 1: { b: "New D" } } }],
    }));
    const request = { syllabusId: syllabus.id, proposalId: proposal.proposalId, groupIds: ["cells"],
      user: { id: "user_instructor", role: "INSTRUCTOR" } };
    const decide = (field, decision, rowIndex = 0) => db.apply({ ...request,
      fieldDecisions: [{ groupId: "cells", rowIndex, field, decision }] });
    await decide("a", "accept");
    assert.equal(db.state.contents.review_table[0].a, "New A");
    assert.equal(db.state.contents.review_table[0].b, "B");
    assert.equal(db.state.contents.review_table[1].b, "D");
    await decide("a", "accept"); // replay never expands the selection
    await decide("b", "reject");
    assert.equal(db.state.contents.review_table[0].b, "B");
    const beforeInvalid = structuredClone(db.state.contents);
    await assert.rejects(decide("fixed", "accept"), error => error.status === 400);
    assert.deepEqual(db.state.contents, beforeInvalid);
    await assert.rejects(decide("a", "reject"), error => error.status === 409);
    const result = await db.apply(request);
    assert.deepEqual(result.contents.review_table, [
      { ...syllabus.contents.review_table[0], a: "New A" },
      { ...syllabus.contents.review_table[1], b: "New D" },
    ]);
    assert.equal(result.contents.notes, syllabus.contents.notes);
    assert.equal(db.aiUpdates.get(proposal.proposalId).status, "APPLIED");
    await db.apply(request);
    assert.deepEqual(db.state.contents, result.contents);
  } finally { db.restore(); }
});

test("content-range field review supports sequential decisions and retains original rich-text formatting", async () => {
  const syllabus = createMockSyllabus();
  syllabus.template.structure.loops.push({ name: "opaque_richtext_table", fields: [{ name: "a" }, { name: "b" }] });
  syllabus.contents.opaque_richtext_table = [
    { a: '<p style="text-align:justify"><strong>Original A</strong></p>', b: '<p><em>Original B</em></p>' },
    { a: '<p>Original C</p>', b: '<p>Unchanged D</p>' },
  ];
  const nodes = contentNodes(syllabus.contents.opaque_richtext_table);
  const targets = [[0, "a", "Selected A"], [0, "b", "Rejected B"], [1, "a", "Selected C"]].map(([rowIndex, field, replaceText]) => {
    const node = nodes.find(entry => entry.rowIndex === rowIndex && entry.field === field);
    return { nodeId: node.id, findText: node.text, replaceText };
  });
  const db = withDb(syllabus);
  try {
    const proposal = await proposalService.persistProposal(proposalService.createProposal({
      syllabusId: syllabus.id, actorId: "user_instructor", baseUpdatedAt: BASE_UPDATED_AT.toISOString(),
      standardsRevision: "rev_1", template: syllabus.template.structure, course: syllabus.courses,
      baselineContents: syllabus.contents,
      groups: [{ id: "ranges", operation: "REFINE", targetSection: "opaque_richtext_table",
        authorization: { mode: "content_ranges", ranges: targets.map(({ nodeId, findText }) => ({ nodeId, findText })) },
        changes: { edits: targets } }],
    }));
    const request = { syllabusId: syllabus.id, proposalId: proposal.proposalId, groupIds: ["ranges"],
      user: { id: "user_instructor", role: "INSTRUCTOR" } };
    await db.apply({ ...request, fieldDecisions: [{ groupId: "ranges", rowIndex: 0, field: "a", decision: "accept" }] });
    assert.equal(db.state.contents.opaque_richtext_table[0].a, '<p style="text-align:justify"><strong>Selected A</strong></p>');
    assert.equal(db.aiUpdates.get(proposal.proposalId).groups[0].authorization.ranges.length, 2);
    await db.apply({ ...request, fieldDecisions: [{ groupId: "ranges", rowIndex: 0, field: "b", decision: "reject" }] });
    assert.equal(db.state.contents.opaque_richtext_table[0].b, syllabus.contents.opaque_richtext_table[0].b);
    assert.equal(db.aiUpdates.get(proposal.proposalId).groups[0].authorization.ranges.length, 1);
    const result = await db.apply(request);
    assert.equal(result.contents.opaque_richtext_table[1].a, '<p>Selected C</p>');
    assert.equal(result.contents.opaque_richtext_table[1].b, '<p>Unchanged D</p>');
    assert.equal(result.contents.notes, syllabus.contents.notes);
  } finally { db.restore(); }
});

test("cell review rejects stale targets and invalid selections without modifying content", async () => {
  for (const scenario of ["stale", "unknown", "duplicate"]) {
    const syllabus = createMockSyllabus();
    const db = withDb(syllabus);
    try {
      const proposal = await proposalService.persistProposal(proposalService.createProposal({
        syllabusId: syllabus.id, actorId: "user_instructor", baseUpdatedAt: BASE_UPDATED_AT.toISOString(),
        standardsRevision: "rev_1", template: syllabus.template.structure, course: syllabus.courses,
        baselineContents: syllabus.contents,
        groups: [{ id: "cells", targetSection: "course_outcomes",
          operation: scenario === "structural" ? "REGENERATE" : "REFINE",
          authorization: scenario === "structural" ? { mode: "section_rows" }
            : { mode: "cells", rowIndex: 0, cells: ["0:description"] },
          targetRowIndex: scenario === "structural" ? undefined : 0,
          changes: scenario === "structural" ? [
            { code: "CO1", description: "Changed" }, { code: "CO2", description: "Added" },
          ] : { patch: { description: "Changed" } },
        }],
      }));
      if (scenario === "stale") db.state.contents.course_outcomes[0].description = "Concurrent manual edit";
      const before = structuredClone(db.state.contents);
      const decision = { groupId: "cells", rowIndex: 0, field: scenario === "unknown" ? "not_a_field" : "description", decision: "accept" };
      await assert.rejects(db.apply({ syllabusId: syllabus.id, proposalId: proposal.proposalId,
        groupIds: ["cells"], fieldDecisions: scenario === "duplicate" ? [decision, decision] : [decision],
        user: { id: "user_instructor", role: "INSTRUCTOR" },
      }), error => error.status === (scenario === "stale" ? 409 : 400));
      assert.deepEqual(db.state.contents, before);
    } finally { db.restore(); }
  }
});

test("new-row field choices are staged and section acceptance preserves rejected fields", async () => {
  const syllabus = createMockSyllabus();
  const db = withDb(syllabus);
  try {
    const rows = [{ code: "CO1", description: "Changed first outcome" }, { code: "CO2", description: "Added second outcome" }];
    const proposal = await proposalService.persistProposal(proposalService.createProposal({
      syllabusId: syllabus.id, actorId: "user_instructor", baseUpdatedAt: BASE_UPDATED_AT.toISOString(),
      standardsRevision: "rev_1", template: syllabus.template.structure, course: syllabus.courses,
      baselineContents: syllabus.contents,
      groups: [{ id: "new-rows", operation: "REGENERATE", targetSection: "course_outcomes",
        authorization: { mode: "section_rows" }, changes: rows }],
    }));
    const request = { syllabusId: syllabus.id, proposalId: proposal.proposalId, groupIds: ["new-rows"],
      user: { id: "user_instructor", role: "INSTRUCTOR" } };
    const before = structuredClone(db.state.contents);
    const accepted = await db.apply({ ...request, fieldDecisions: [{ groupId: "new-rows", rowIndex: 0, field: "description", decision: "accept" }] });
    assert.equal(accepted.fieldReviewStaged, true);
    assert.deepEqual(db.state.contents, before);
    await db.apply({ ...request, fieldDecisions: [{ groupId: "new-rows", rowIndex: 1, field: "description", decision: "reject" }] });
    assert.deepEqual(db.state.contents, before);
    const result = await db.apply(request);
    assert.equal(result.contents.course_outcomes[0].description, "Changed first outcome");
    assert.equal(result.contents.course_outcomes[1].description, "");
    assert.equal(result.contents.course_outcomes[1].code, "CO2");
    assert.equal(result.contents.notes, before.notes);
  } finally { db.restore(); }
});

test("empty generation supports staged field rejection before applying new rows", async () => {
  const syllabus = createMockSyllabus();
  syllabus.contents.course_outcomes = [];
  const db = withDb(syllabus);
  try {
    const proposal = await proposalService.persistProposal(proposalService.createProposal({
      syllabusId: syllabus.id, actorId: "user_instructor", baseUpdatedAt: BASE_UPDATED_AT.toISOString(),
      standardsRevision: "rev_1", template: syllabus.template.structure, course: syllabus.courses,
      baselineContents: syllabus.contents,
      groups: [{ id: "empty-generation", operation: "REGENERATE", targetSection: "course_outcomes",
        authorization: { mode: "section_rows" }, changes: [{ code: "CO1", description: "Generated outcome" }] }],
    }));
    const request = { syllabusId: syllabus.id, proposalId: proposal.proposalId, groupIds: ["empty-generation"],
      user: { id: "user_instructor", role: "INSTRUCTOR" } };
    const decision = await db.apply({ ...request, fieldDecisions: [{ groupId: "empty-generation", rowIndex: 0, field: "description", decision: "reject" }] });
    assert.equal(decision.fieldReviewStaged, true);
    assert.deepEqual(db.state.contents.course_outcomes, []);
    const result = await db.apply(request);
    assert.deepEqual(result.contents.course_outcomes, [{ code: "CO1", description: "" }]);
  } finally { db.restore(); }
});

test("linked proposals stage field choices and apply together without restoring rejected cells", async () => {
  const syllabus = createMockSyllabus();
  const db = withDb(syllabus);
  try {
    const proposal = await proposalService.persistProposal(proposalService.createProposal({
      syllabusId: syllabus.id, actorId: "user_instructor", baseUpdatedAt: BASE_UPDATED_AT.toISOString(),
      standardsRevision: "rev_1", template: syllabus.template.structure, course: syllabus.courses,
      baselineContents: syllabus.contents,
      groups: [
        { id: "outcome", operation: "REFINE", targetSection: "course_outcomes", targetRowIndex: 0,
          authorization: { mode: "cells", rowIndex: 0, cells: ["0:description", "0:code"] },
          changes: { patch: { code: "Wrong code", description: "Selected description" } } },
        { id: "notes", operation: "APPEND", targetSection: "notes", changes: "<p>Related note.</p>",
          metadata: { contextReadKeys: ["course_outcomes"] } },
      ],
    }));
    const request = { syllabusId: syllabus.id, proposalId: proposal.proposalId,
      user: { id: "user_instructor", role: "INSTRUCTOR" } };
    for (const [field, decision] of [["description", "accept"], ["code", "reject"]]) {
      const result = await db.apply({ ...request, groupIds: ["outcome"],
        fieldDecisions: [{ groupId: "outcome", rowIndex: 0, field, decision }] });
      assert.equal(result.fieldReviewStaged, true);
      assert.deepEqual(db.state.contents, syllabus.contents);
    }
    const result = await db.apply({ ...request, groupIds: ["outcome", "notes"] });
    assert.deepEqual(result.contents.course_outcomes, [{ code: "CO1", description: "Selected description" }]);
    assert.equal(result.contents.notes, "<p>Original notes.</p><p>Related note.</p>");
  } finally { db.restore(); }
});

function appendProposal(state, overrides = {}) {
  return proposalService.createProposal({
    syllabusId: "syl_test_1",
    actorId: "user_instructor",
    baseUpdatedAt: state.updatedAt.toISOString(),
    standardsRevision: "rev_1",
    template: state.template.structure,
    course: state.courses,
    baselineContents: state.contents,
    constraints: { termWeeks: 18, careWeeks: [9] },
    requestId: `req_${Math.random().toString(36).slice(2)}`,
    intent: {
      operation: "APPEND",
      targetSection: "learning_plan",
      minimumAdditions: 1,
    },
    changes: [{ week: "Week 10", topic: "Graph Traversal", row_type: "normal" }],
    ...overrides,
  });
}

for (const sdg of ["SDG4", "SDG17"]) test(`AI apply enforces topic scope for ${sdg} after canonical rendering`, async () => {
  const syllabus = createMockSyllabus();
  syllabus.template.structure.variables = [{ name: "courseScope", binding: "sdg_focus", valueSource: "user" }];
  syllabus.template.structure.loops[0].fields[1].semantic = { id: "topic-content-id", role: "learning_content", confirmed: true };
  syllabus.contents.courseScope = "SDG4";
  syllabus.choiceSelections = { [COURSE_SDG_SELECTION]: ["SDG4"] };
  const canonical = resolveTopicSdgs(syllabus.contents, syllabus.template.structure, ["SDG4"], syllabus.id).contents;
  const db = withDb(syllabus);
  try {
    const proposal = await proposalService.persistProposal(appendProposal({ ...db.state, contents: canonical }, {
      intent: { operation: "REFINE", targetSection: "learning_plan" },
      groups: [{ id: "topic", operation: "REFINE", targetSection: "learning_plan", targetRowIndex: 0,
        authorization: { mode: "cells", rowIndex: 0, cells: ["0:topic"] }, changes: { patch: { topic: `Orientation — ${sdg}` } },
        metadata: { sdgMappings: [{ section: "learning_plan", rowIndex: 0, field: "topic", sourceText: `Orientation — ${sdg}`,
          content: '<p>Orientation</p>' + require("@syllabus-system/shared").renderTopicSdgAnnotation([sdg]), ids: [sdg],
          metadata: JSON.stringify({ version: 1, status: "mapped", content: '<p>Orientation</p>' + require("@syllabus-system/shared").renderTopicSdgAnnotation([sdg]), ids: [sdg] }),
        }] } }],
    }));
    const request = { syllabusId: syllabus.id, proposalId: proposal.proposalId, groupIds: ["topic"],
      user: { id: "user_instructor", name: "Dr. Instructor", role: "INSTRUCTOR" } };
    if (sdg === "SDG17") {
      await assert.rejects(db.apply(request), error => error.status === 422 && error.message.includes("must belong"));
      assert.deepEqual(db.state.contents, syllabus.contents);
    } else {
      const result = await db.apply(request);
      assert.equal(result.contents.learning_plan[0][TOPIC_SDG_IDS], '["SDG4"]');
      assert.equal(result.contents.learning_plan[0][TOPIC_ROW_ID], canonical.learning_plan[0][TOPIC_ROW_ID]);
      assert.equal(result.contents.notes, syllabus.contents.notes);
      assert.deepEqual(result.contents.learning_plan.slice(1), canonical.learning_plan.slice(1));
    }
  } finally { db.restore(); }
});

test("applyAiUpdate: independent groups apply separately and replay without duplicate additions", async () => {
  const db = withDb(createMockSyllabus());
  try {
    const proposal = appendProposal(db.state, { groups: [
      { id: "A", operation: "APPEND", targetSection: "learning_plan", minimumAdditions: 1, changes: [{ week: "Week 10", topic: "Graphs", row_type: "normal" }] },
      { id: "B", operation: "APPEND", targetSection: "notes", changes: "<p>Bring a laptop.</p>" },
    ] });
    await proposalService.persistProposal(proposal);
    const user = { id: "user_instructor", role: "INSTRUCTOR" };
    await db.apply({ syllabusId: db.state.id, proposalId: proposal.proposalId, groupIds: ["A"], user });
    assert.equal(db.aiUpdates.get(proposal.proposalId).status, "PARTIALLY_APPLIED");
    assert.equal(db.state.contents.notes, "<p>Original notes.</p>");
    await db.apply({ syllabusId: db.state.id, proposalId: proposal.proposalId, groupIds: ["B"], user });
    assert.equal(db.aiUpdates.get(proposal.proposalId).status, "APPLIED");
    const saved = structuredClone(db.state.contents);
    for (const groupIds of [["A"], ["B"], ["A", "B"]]) {
      await db.apply({ syllabusId: db.state.id, proposalId: proposal.proposalId, groupIds, user });
      assert.deepEqual(db.state.contents, saved);
    }
    assert.equal(saved.learning_plan.length, 4);
    assert.equal(saved.notes, "<p>Original notes.</p><p>Bring a laptop.</p>");
  } finally { db.restore(); }
});

test("accepting remaining groups records section rejections without applying their changes", async () => {
  const db = withDb(createMockSyllabus());
  try {
    const proposal = appendProposal(db.state, { groups: [
      { id: "A", operation: "APPEND", targetSection: "course_outcomes", changes: [{ code: "CO2", description: "Rejected outcome" }] },
      { id: "B", operation: "APPEND", targetSection: "learning_plan", changes: [{ week: "Week 10", topic: "Graphs", row_type: "normal" }] },
      { id: "C", operation: "APPEND", targetSection: "notes", metadata: { contextReadKeys: ["learning_plan"] }, changes: "<p>Rejected note.</p>" },
    ] });
    await proposalService.persistProposal(proposal);
    const original = structuredClone(db.state.contents);
    const request = { syllabusId: db.state.id, proposalId: proposal.proposalId, groupIds: ["B"], rejectedGroupIds: ["A", "C"], user: { id: "user_instructor", role: "INSTRUCTOR" } };
    const result = await db.apply(request);
    assert.deepEqual(result.contents.course_outcomes, original.course_outcomes);
    assert.deepEqual(result.contents.notes, original.notes);
    assert.equal(result.contents.learning_plan.length, original.learning_plan.length + 1);
    assert.deepEqual(result.receipt.appliedGroupIds, ["B"]);
    assert.deepEqual(result.receipt.rejectedGroupIds, ["A", "C"]);
    assert.deepEqual(result.proposal.groups, []);
    const record = db.aiUpdates.get(proposal.proposalId);
    assert.equal(record.status, "APPLIED");
    assert.equal(record.groups.find(group => group.id === "A").metadata.reviewDecision, "reject");
    const saved = structuredClone(db.state.contents);
    const replay = await db.apply(request);
    assert.equal(replay.message, "AI update already applied.");
    assert.deepEqual(db.state.contents, saved);
    await assert.rejects(db.apply({ ...request, groupIds: ["A"], rejectedGroupIds: [] }), error => error.status === 400);
    await assert.rejects(db.apply({ ...request, rejectedGroupIds: ["B"] }), error => error.status === 400 || error.status === 409);
    assert.deepEqual(db.state.contents, saved);
  } finally { db.restore(); }
});

test("group rejection cannot bypass stale dependencies or accept invalid rejection IDs", async () => {
  const db = withDb(createMockSyllabus());
  try {
    const proposal = appendProposal(db.state, { groups: [
      { id: "A", operation: "APPEND", targetSection: "course_outcomes", changes: [{ code: "CO2", description: "Rejected outcome" }] },
      { id: "B", operation: "APPEND", targetSection: "learning_plan", changes: [{ week: "Week 10", topic: "Graphs", row_type: "normal" }] },
    ] });
    await proposalService.persistProposal(proposal);
    const request = { syllabusId: db.state.id, proposalId: proposal.proposalId, groupIds: ["B"], user: { id: "user_instructor", role: "INSTRUCTOR" } };
    const original = structuredClone(db.state.contents);
    for (const rejectedGroupIds of [["unknown"], ["A", "A"], ["B"]]) {
      await assert.rejects(db.apply({ ...request, rejectedGroupIds }), error => error.status === 400);
      assert.deepEqual(db.state.contents, original);
    }
    db.state.contents.course_outcomes[0].description = "Manual intervening edit";
    const manual = structuredClone(db.state.contents);
    await assert.rejects(db.apply({ ...request, rejectedGroupIds: ["A"] }), error => error.status === 409);
    assert.deepEqual(db.state.contents, manual);
    assert.equal(db.aiUpdates.get(proposal.proposalId).groups[0].metadata?.reviewDecision, undefined);
  } finally { db.restore(); }
});

test("applyAiUpdate: incomplete dependent selection and invalid IDs reject without writes", async () => {
  const db = withDb(createMockSyllabus());
  try {
    const proposal = appendProposal(db.state, { groups: [
      { id: "A", operation: "APPEND", targetSection: "learning_plan", changes: [{ week: "Week 10", topic: "Graphs", row_type: "normal" }] },
      { id: "B", operation: "APPEND", targetSection: "course_outcomes", changes: [{ code: "CO2", description: "Analyze graphs" }] },
    ] });
    await proposalService.persistProposal(proposal);
    const original = structuredClone(db.state.contents);
    for (const groupIds of [["A"], ["unknown"], ["A", "A"]]) {
      await assert.rejects(db.apply({ syllabusId: db.state.id, proposalId: proposal.proposalId, groupIds, user: { id: "user_instructor", role: "INSTRUCTOR" } }), (error) => error.status === 400);
      assert.deepEqual(db.state.contents, original);
    }
  } finally { db.restore(); }
});

test("Proposal request reuse binds actor, syllabus and the exact instruction", async () => {
  const db = withDb(createMockSyllabus());
  try {
    const options = { requestId: "fixed-id", instruction: "Add one graph lesson." };
    const original = appendProposal(db.state, options);
    await proposalService.persistProposal(original);
    for (const changed of [{ actorId: "other" }, { syllabusId: "other-course" }, { instruction: "Add a sorting lesson." }]) {
      await assert.rejects(proposalService.persistProposal(appendProposal(db.state, { ...options, ...changed })), (error) => error.status === 409);
    }
    const replay = await proposalService.persistProposal(appendProposal(db.state, options));
    assert.equal(replay.proposalId, original.proposalId);
  } finally { db.restore(); }
});

test("applyAiUpdate: rejects unauthenticated request with 401", async () => {
  // Authorization precedes every database touch, so no delegate is needed.
  await assert.rejects(
    async () => {
      await applyAiUpdate({ syllabusId: "syl_test_1", proposalId: "prop_1", user: null });
    },
    (err) => {
      assert.equal(err.status, 401);
      return true;
    },
  );
});

test("applyAiUpdate: rejects unauthorized actor with 403", async () => {
  const db = withDb(createMockSyllabus());
  try {
    await assert.rejects(
      async () => {
        await db.apply({
          syllabusId: "syl_test_1",
          proposalId: "prop_1",
          user: { id: "unrelated_user", role: "INSTRUCTOR" },
        });
      },
      (err) => {
        assert.equal(err.status, 403);
        assert.match(err.message, /syllabus owner/);
        return true;
      },
    );
  } finally {
    db.restore();
  }
});

test("applyAiUpdate: assigned co-instructor can edit another owner's syllabus", async () => {
  const db = withDb(createMockSyllabus({ instructors: [{ id: "co_instructor", name: "Co Instructor" }] }));
  try {
    const proposal = await proposalService.persistProposal(
      appendProposal(db.state, { actorId: "co_instructor" }),
    );
    const result = await db.apply({
      syllabusId: "syl_test_1",
      proposalId: proposal.proposalId,
      user: { id: "co_instructor", role: "INSTRUCTOR" },
    });

    assert.equal(result.contents.learning_plan.at(-1).topic, "Graph Traversal");
  } finally {
    db.restore();
  }
});

test("applyAiUpdate (CC04): rejects submitted or approved draft with 400", async () => {
  const db = withDb(createMockSyllabus({ status: "APPROVED" }));
  try {
    await assert.rejects(
      async () => {
        await db.apply({
          syllabusId: "syl_test_1",
          proposalId: "prop_1",
          user: { id: "user_instructor", role: "INSTRUCTOR" },
        });
      },
      (err) => {
        assert.equal(err.status, 400);
        assert.match(err.message, /AI updates can only be applied to editable drafts/);
        return true;
      },
    );
  } finally {
    db.restore();
  }
});

test("applyAiUpdate (CC06): foreign edit lock rejects with 423", async () => {
  const db = withDb(
    createMockSyllabus({
      editLockUserId: "other_user",
      editLockUserName: "Prof. Other",
      editLockExpiresAt: new Date(Date.now() + 60000),
    }),
  );
  try {
    await assert.rejects(
      async () => {
        await db.apply({
          syllabusId: "syl_test_1",
          proposalId: "prop_1",
          user: { id: "user_instructor", role: "INSTRUCTOR" },
        });
      },
      (err) => {
        assert.equal(err.status, 423);
        assert.match(err.message, /currently locked by Prof\. Other/);
        return true;
      },
    );
  } finally {
    db.restore();
  }
});

test("applyAiUpdate: unknown proposal rejects with 404", async () => {
  const db = withDb(createMockSyllabus());
  try {
    await assert.rejects(
      async () => {
        await db.apply({
          syllabusId: "syl_test_1",
          proposalId: "prop_missing",
          user: { id: "user_instructor", role: "INSTRUCTOR" },
        });
      },
      (err) => {
        assert.equal(err.status, 404);
        assert.match(err.message, /Proposal not found/);
        return true;
      },
    );
  } finally {
    db.restore();
  }
});

test("applyAiUpdate: another user's proposal rejects with 403", async () => {
  const db = withDb(createMockSyllabus());
  try {
    const proposal = await proposalService.persistProposal(
      appendProposal(db.state, { actorId: "another_instructor" }),
    );

    await assert.rejects(
      async () => {
        await db.apply({
          syllabusId: "syl_test_1",
          proposalId: proposal.proposalId,
          user: { id: "user_instructor", role: "INSTRUCTOR" },
        });
      },
      (err) => {
        assert.equal(err.status, 403);
        assert.match(err.message, /belongs to another user/);
        return true;
      },
    );
  } finally {
    db.restore();
  }
});

test("applyAiUpdate: expired proposal rejects with 410", async () => {
  const db = withDb(createMockSyllabus());
  try {
    const proposal = await proposalService.persistProposal(appendProposal(db.state));
    // Expire the durable record; the draft is untouched.
    db.aiUpdates.get(proposal.proposalId).expiresAt = new Date(Date.now() - 1000);

    await assert.rejects(
      async () => {
        await db.apply({
          syllabusId: "syl_test_1",
          proposalId: proposal.proposalId,
          user: { id: "user_instructor", role: "INSTRUCTOR" },
        });
      },
      (err) => {
        assert.equal(err.status, 410);
        assert.match(err.message, /Proposal has expired/);
        return true;
      },
    );
  } finally {
    db.restore();
  }
});

test("applyAiUpdate: changed standards revision rejects with 409", async () => {
  const db = withDb(createMockSyllabus());
  try {
    const proposal = await proposalService.persistProposal(
      appendProposal(db.state, { standardsRevision: "rev_old" }),
    );
    // Drift is persisted, not invented: the row's snapshot carries the revision.
    db.state.standardsSnapshot = { ...db.state.standardsSnapshot, revision: "rev_new" };

    await assert.rejects(
      async () => {
        await db.apply({
          syllabusId: "syl_test_1",
          proposalId: proposal.proposalId,
          user: { id: "user_instructor", role: "INSTRUCTOR" },
        });
      },
      (err) => {
        assert.equal(err.status, 409);
        assert.match(err.message, /Program standards changed/);
        return true;
      },
    );
  } finally {
    db.restore();
  }
});

test("applyAiUpdate (CC01): target section edited after generation rejects with 409", async () => {
  const db = withDb(createMockSyllabus());
  try {
    const proposal = await proposalService.persistProposal(appendProposal(db.state));
    // An unrelated edit is fine; editing the target section invalidates the
    // delta's indexes and hashes, and must never be rebased.
    db.state.contents.learning_plan[0].topic = "Orientation and Course Policy";

    await assert.rejects(
      async () => {
        await db.apply({
          syllabusId: "syl_test_1",
          proposalId: proposal.proposalId,
          user: { id: "user_instructor", role: "INSTRUCTOR" },
        });
      },
      (err) => {
        assert.equal(err.status, 409);
        assert.match(err.message, /was modified after this suggestion was generated/);
        return true;
      },
    );
  } finally {
    db.restore();
  }
});

test("proposal fingerprints ignore only derived SDG cache writes, preserving actual concurrency protection", async () => {
  const { hashSectionContent } = proposalService;
  const rows = [{ _rowId: "row-a", topic: "Computing", _sdgIds: "[4]" }];
  assert.equal(hashSectionContent(rows), hashSectionContent([{ ...rows[0], _sdgMapping: '{"status":"resolved"}' }]));
  for (const change of [{ topic: "Changed" }, { _rowId: "row-b" }, { _sdgIds: "[9]" }]) {
    assert.notEqual(hashSectionContent(rows), hashSectionContent([{ ...rows[0], ...change }]));
  }
  const db = withDb(createMockSyllabus());
  try {
    const proposal = await proposalService.persistProposal(appendProposal(db.state));
    db.state.contents.learning_plan[0]._sdgMapping = '{"status":"none","ids":[]}';
    const result = await db.apply({ syllabusId: "syl_test_1", proposalId: proposal.proposalId, user: { id: "user_instructor", role: "INSTRUCTOR" } });
    assert.equal(result.contents.learning_plan[0]._sdgMapping, '{"status":"none","ids":[]}');
    assert.ok(result.contents.learning_plan.length > 1);
  } finally { db.restore(); }
});

test("applyAiUpdate: successful application returns canonical response and receipt", async () => {
  const db = withDb(createMockSyllabus());
  try {
    const proposal = await proposalService.persistProposal(appendProposal(db.state));

    const result = await db.apply({
      syllabusId: "syl_test_1",
      proposalId: proposal.proposalId,
      groupIds: [proposal.groups[0].id],
      user: { id: "user_instructor", name: "Dr. Instructor", role: "INSTRUCTOR" },
    });

    assert.equal(result.message, "AI update applied successfully");
    assert.equal(result.syllabusId, "syl_test_1");
    assert.equal(result.updatedAt, SAVED_UPDATED_AT.toISOString());
    assert.equal(result.standardsRevision, "rev_1");
    assert.equal(result.contents.learning_plan.length, 4);
    // Original rows survive in order; the addition lands chronologically.
    assert.deepEqual(result.contents.learning_plan.slice(0, 3), createMockSyllabus().contents.learning_plan);
    assert.equal(result.contents.learning_plan[3].week, "Week 10");
    assert.equal(result.contents.notes, "<p>Original notes.</p>");
    assert.ok(result.receipt);
    assert.equal(result.receipt.proposalId, proposal.proposalId);
    assert.deepEqual(result.receipt.appliedGroupIds, [proposal.groups[0].id]);
    assert.equal(result.receipt.appliedBy, "Dr. Instructor");

    // Idempotent replay: applied receipts survive past expiry and add nothing.
    const replayResult = await db.apply({
      syllabusId: "syl_test_1",
      proposalId: proposal.proposalId,
      user: { id: "user_instructor", name: "Dr. Instructor", role: "INSTRUCTOR" },
    });
    assert.equal(replayResult.message, "AI update already applied.");
    assert.equal(replayResult.receipt.proposalId, proposal.proposalId);
    assert.equal(replayResult.contents.learning_plan.length, 4);
  } finally {
    db.restore();
  }
});

test("applyAiUpdate: proposal could not be stored durably rejects generation with 503", async () => {
  const db = withDb(createMockSyllabus(), { failCreate: true });
  try {
    await assert.rejects(
      async () => {
        await proposalService.persistProposal(appendProposal(db.state));
      },
      (err) => {
        assert.equal(err.status, 503);
        assert.match(err.message, /could not be stored durably/);
        return true;
      },
    );
  } finally {
    db.restore();
  }
});

test("Manual save: version-checked updateDraft", async () => {
  const syllabusService = require("../src/modules/syllabus/syllabus.service");
  const db = withDb(createMockSyllabus());

  try {
    // 1. Mismatched version throws 409
    await assert.rejects(
      async () => {
        await syllabusService.updateDraft(
          "syl_test_1",
          {
            contents: db.state.contents,
            userId: "user_instructor",
            expectedUpdatedAt: "2026-10-11T09:00:00.000Z", // Stale version!
          },
          { user: { id: "user_instructor", role: "INSTRUCTOR" } },
        );
      },
      (err) => {
        assert.equal(err.status, 409);
        assert.match(err.message, /This syllabus changed while saving/);
        return true;
      },
    );

    // 2. Matching version succeeds
    const saved = await syllabusService.updateDraft(
      "syl_test_1",
      {
        contents: db.state.contents,
        userId: "user_instructor",
        expectedUpdatedAt: db.state.updatedAt.toISOString(),
      },
      { user: { id: "user_instructor", role: "INSTRUCTOR" } },
    );

    assert.equal(saved.updatedAt.toISOString(), "2026-10-11T10:10:00.000Z");
    assert.deepEqual(saved.contents, db.state.contents);
  } finally {
    db.restore();
  }
});

test("section save locks the row and merges into the latest contents", async () => {
  const syllabusService = require("../src/modules/syllabus/syllabus.service");
  const db = withDb(createMockSyllabus());
  db.state.contents.learning_plan[0].topic = "Updated in another section save";
  db.state.updatedAt = SAVED_UPDATED_AT;

  try {
    const saved = await syllabusService.updateDraftField("syl_test_1", {
      fieldKey: "notes",
      value: "Saved section content.",
    }, { user: { id: "user_instructor", role: "INSTRUCTOR" } });

    assert.equal(db.getRowLockCount(), 1);
    assert.equal(saved.contents.notes, "Saved section content.");
    assert.equal(saved.contents.learning_plan[0].topic, "Updated in another section save");
  } finally {
    db.restore();
  }
});

test("Manual save: consumed repository revision metadata cannot be restored by a stale form", async () => {
  const syllabusService = require("../src/modules/syllabus/syllabus.service");
  const syllabus = createMockSyllabus();
  syllabus.contents._revisionMeta = { instruction: "Revise a topic", sourceRepositoryId: "approved" };
  const staleContents = structuredClone(syllabus.contents);
  const db = withDb(syllabus);
  try {
    const contents = structuredClone(staleContents);
    delete contents._revisionMeta;
    const consumed = await syllabusService.updateDraft("syl_test_1",
      { contents, expectedUpdatedAt: db.state.updatedAt.toISOString() },
      { user: { id: "user_instructor", role: "INSTRUCTOR" } });
    assert.equal(consumed.contents._revisionMeta, undefined);
    const saved = await syllabusService.updateDraft("syl_test_1",
      { contents: staleContents, expectedUpdatedAt: db.state.updatedAt.toISOString() },
      { user: { id: "user_instructor", role: "INSTRUCTOR" } });
    assert.equal(saved.contents._revisionMeta, undefined);
  } finally { db.restore(); }
});

test("Manual save: assigned co-instructor can update another owner's syllabus", async () => {
  const syllabusService = require("../src/modules/syllabus/syllabus.service");
  const db = withDb(createMockSyllabus({ instructors: [{ id: "co_instructor", name: "Co Instructor" }] }));

  try {
    const saved = await syllabusService.updateDraft(
      "syl_test_1",
      { contents: { ...db.state.contents, notes: "Updated by co-instructor." }, userId: "co_instructor" },
      { user: { id: "co_instructor", role: "INSTRUCTOR" } },
    );

    assert.equal(saved.contents.notes, "Updated by co-instructor.");
  } finally {
    db.restore();
  }
});

test("Manual save: unassigned instructor cannot update another owner's syllabus", async () => {
  const syllabusService = require("../src/modules/syllabus/syllabus.service");
  const db = withDb(createMockSyllabus());

  try {
    await assert.rejects(
      syllabusService.updateDraft(
        "syl_test_1",
        { contents: db.state.contents, userId: "unassigned_instructor" },
        { user: { id: "unassigned_instructor", role: "INSTRUCTOR" } },
      ),
      (err) => err.status === 403 && /assigned instructor/.test(err.message),
    );
  } finally {
    db.restore();
  }
});

test("Manual save: Dean Staff can finalize an approved print-queue syllabus", async () => {
  const syllabusService = require("../src/modules/syllabus/syllabus.service");
  const db = withDb(createMockSyllabus({ status: "APPROVED" }));
  const contents = { ...db.state.contents, notes: "Print-ready notes." };

  try {
    const saved = await syllabusService.updateDraft(
      "syl_test_1",
      { contents, userId: "staff_user" },
      { user: { id: "staff_user", role: "STAFF" } },
    );

    assert.equal(saved.contents.notes, "Print-ready notes.");
  } finally {
    db.restore();
  }
});

test("embedded rich-text cells accept and reject independently without rewriting other tables", async () => {
  const { richTextReviewUnits } = require("@syllabus-system/shared");
  const syllabus = createMockSyllabus();
  syllabus.template.structure.variables = [{ name: "opaque_rubrics", richText: true }];
  const html = '<h4>First rubric</h4><table><tr><th>Criterion</th><th>Rating</th></tr><tr><td>Accuracy</td><td><strong>Original A</strong></td></tr><tr><td>Organization</td><td><em>Original B</em></td></tr></table><h4>Second rubric</h4><table><tr><td>Original C</td></tr></table><p>Keep the note.</p>';
  syllabus.contents.opaque_rubrics = html;
  const nodes = contentNodes(html);
  const targets = ["Original A", "Original B", "Original C"].map((findText, index) => ({ nodeId: nodes.find(node => node.text === findText).id, findText, replaceText: `New ${index}` }));
  const units = richTextReviewUnits(html);
  const db = withDb(syllabus);
  try {
    const proposal = await proposalService.persistProposal(proposalService.createProposal({
      syllabusId: syllabus.id, actorId: "user_instructor", baseUpdatedAt: BASE_UPDATED_AT.toISOString(),
      standardsRevision: "rev_1", template: syllabus.template.structure, course: syllabus.courses, baselineContents: syllabus.contents,
      groups: [{ id: "embedded", operation: "REFINE", targetSection: "opaque_rubrics",
        authorization: { mode: "content_ranges", ranges: targets.map(({ nodeId, findText }) => ({ nodeId, findText })) }, changes: { edits: targets } }],
    }));
    const request = { syllabusId: syllabus.id, proposalId: proposal.proposalId, groupIds: ["embedded"], user: { id: "user_instructor", role: "INSTRUCTOR" } };
    const decide = (index, decision) => {
      const unit = units.find(unit => unit.nodeIds.includes(targets[index].nodeId));
      return db.apply({ ...request, fieldDecisions: [{ groupId: "embedded", rowIndex: 0, field: unit.key, nodeIds: [targets[index].nodeId], decision }] });
    };
    await assert.rejects(db.apply({ ...request, fieldDecisions: [{ groupId: "embedded", rowIndex: 0, field: "forged", nodeIds: [targets[0].nodeId], decision: "accept" }] }), error => error.status === 400);
    assert.equal(db.state.contents.opaque_rubrics, html);
    await decide(0, "accept");
    assert.equal(db.state.contents.opaque_rubrics, html.replace("Original A", "New 0"));
    await decide(1, "reject");
    assert.equal(db.state.contents.opaque_rubrics, html.replace("Original A", "New 0"));
    const result = await db.apply(request);
    assert.equal(result.contents.opaque_rubrics, html.replace("Original A", "New 0").replace("Original C", "New 2"));
    assert.deepEqual(result.contents.learning_plan, syllabus.contents.learning_plan);
  } finally { db.restore(); }
});

test("v3 operations accept independent edits, reject another, and replay safely", async () => {
  const { buildOperationDocument } = require("../src/modules/ai/generation/operation-document");
  const syllabus = createMockSyllabus();
  const definition = { name: "opaque_rubrics", richText: true, semantic: { id: "opaque-uuid", role: "generic", confirmed: true } };
  syllabus.template.structure.variables = [definition];
  const html = '<h4>Keep heading</h4><table><tr><td>Original A</td><td>Original B</td></tr><tr><td>Original C</td><td>Unchanged</td></tr></table>';
  syllabus.contents.opaque_rubrics = html;
  const doc = buildOperationDocument({ contents: syllabus.contents, structure: syllabus.template.structure, keys: [definition.name] });
  const cells = [...doc.targets.values()].filter(target => target.kind === "embedded_cell");
  const operations = cells.slice(0, 3).map((cell, index) => ({ id: `op-${index}`, kind: "replace_text", targetId: cell.id, selectionIds: [], anchorId: null, position: "end", findText: null, mark: null, listType: null, count: 1, instruction: "Change the selected cell", dependsOn: [] }));
  const db = withDb(syllabus);
  try {
    const proposal = await proposalService.persistProposal(proposalService.createProposal({
      syllabusId: syllabus.id, actorId: "user_instructor", baseUpdatedAt: BASE_UPDATED_AT.toISOString(), standardsRevision: "rev_1",
      template: syllabus.template.structure, course: syllabus.courses, baselineContents: syllabus.contents,
      groups: [{ id: "ops", operation: "REFINE", targetSection: definition.name,
        authorization: { mode: "document_operations", targetSection: definition.name, definition, operations },
        changes: { values: operations.map(operation => ({ operationId: operation.id, value: `New ${operation.id}` })) } }],
    }));
    assert.equal(proposal.contractVersion, 3);
    const request = { syllabusId: syllabus.id, proposalId: proposal.proposalId, groupIds: ["ops"], user: { id: "user_instructor", role: "INSTRUCTOR" } };
    await db.apply({ ...request, operationDecisions: [{ groupId: "ops", operationId: "op-0", decision: "accept" }] });
    assert.equal(db.state.contents.opaque_rubrics, html.replace("Original A", "New op-0"));
    const rejected = await db.apply({ ...request, operationDecisions: [{ groupId: "ops", operationId: "op-1", decision: "reject" }] });
    assert.equal(rejected.suggestion.opaque_rubrics, html.replace("Original A", "New op-0").replace("Original C", "New op-2"));
    const accepted = await db.apply(request);
    assert.equal(accepted.contents.opaque_rubrics, rejected.suggestion.opaque_rubrics);
    const replay = await db.apply(request);
    assert.equal(replay.message, "AI update already applied.");
  } finally { db.restore(); }
});

test("v3 saves an independent cell while another cell's linked edits remain pending", async () => {
  const { buildOperationDocument } = require("../src/modules/ai/generation/operation-document");
  const syllabus = createMockSyllabus();
  const definition = { name: "opaque_rubrics", richText: true, semantic: { id: "opaque-uuid", role: "generic", confirmed: true } };
  syllabus.template.structure.variables = [definition];
  const html = '<table><tr><td>Original A</td><td>Original B</td></tr></table>';
  syllabus.contents.opaque_rubrics = html;
  const doc = buildOperationDocument({ contents: syllabus.contents, structure: syllabus.template.structure, keys: [definition.name] });
  const cells = [...doc.targets.values()].filter(target => target.kind === "embedded_cell");
  const base = { selectionIds: [], anchorId: null, position: "end", findText: null, mark: null, listType: null, count: 1, instruction: "Requested edit", dependsOn: [] };
  const operations = [
    { ...base, id: "replace-a", kind: "replace_text", targetId: cells[0].id },
    { ...base, id: "format-a", kind: "format_text", targetId: cells[0].id, findText: "New A", mark: "bold", dependsOn: ["replace-a"] },
    { ...base, id: "replace-b", kind: "replace_text", targetId: cells[1].id },
  ];
  const db = withDb(syllabus);
  try {
    const proposal = await proposalService.persistProposal(proposalService.createProposal({
      syllabusId: syllabus.id, actorId: "user_instructor", baseUpdatedAt: BASE_UPDATED_AT.toISOString(), standardsRevision: "rev_1",
      template: syllabus.template.structure, course: syllabus.courses, baselineContents: syllabus.contents,
      groups: [{ id: "ops", operation: "REFINE", targetSection: definition.name,
        authorization: { mode: "document_operations", targetSection: definition.name, definition, operations },
        changes: { values: [{ operationId: "replace-a", value: "New A" }, { operationId: "replace-b", value: "New B" }] } }],
    }));
    const request = { syllabusId: syllabus.id, proposalId: proposal.proposalId, groupIds: ["ops"], user: { id: "user_instructor", role: "INSTRUCTOR" } };
    const decide = (operationId, decision) => db.apply({ ...request, operationDecisions: [{ groupId: "ops", operationId, decision }] });
    await decide("replace-b", "accept");
    assert.equal(db.state.contents.opaque_rubrics, html.replace("Original B", "New B"));
    const staged = await decide("replace-a", "accept");
    assert.equal(staged.fieldReviewStaged, true);
    assert.equal(db.state.contents.opaque_rubrics, html.replace("Original B", "New B"));
    await decide("format-a", "reject");
    assert.equal(db.state.contents.opaque_rubrics, html.replace("Original A", "New A").replace("Original B", "New B"));
    assert.ok(!db.state.contents.opaque_rubrics.includes("<strong>"));
  } finally { db.restore(); }
});

test("v3 formatted list replacements accept one entry and reject another without widening scope", async () => {
  const { buildOperationDocument } = require("../src/modules/ai/generation/operation-document");
  const syllabus = createMockSyllabus();
  const definition = { name: "opaque_sources", richText: true, semantic: { id: "sources-uuid", role: "generic", confirmed: true } };
  syllabus.template.structure.variables = [definition];
  const html = '<h4>Keep title</h4><ul><li>Original A</li><li>Original B</li></ul>';
  syllabus.contents.opaque_sources = html;
  const doc = buildOperationDocument({ contents: syllabus.contents, structure: syllabus.template.structure, keys: [definition.name] });
  const items = [...doc.targets.values()].filter(target => target.kind === "list_item");
  const operations = items.map((item, index) => ({ id: `citation-${index}`, kind: "replace_text", targetId: item.id, selectionIds: [], anchorId: null, position: "end", findText: null, mark: null, listType: null, count: 1, instruction: "Restyle the selected entry", dependsOn: [] }));
  const db = withDb(syllabus);
  try {
    const proposal = await proposalService.persistProposal(proposalService.createProposal({
      syllabusId: syllabus.id, actorId: "user_instructor", baseUpdatedAt: BASE_UPDATED_AT.toISOString(), standardsRevision: "rev_1",
      template: syllabus.template.structure, course: syllabus.courses, baselineContents: syllabus.contents,
      groups: [{ id: "sources", operation: "REFINE", targetSection: definition.name,
        authorization: { mode: "document_operations", targetSection: definition.name, definition, operations },
        changes: { values: operations.map((operation, index) => ({ operationId: operation.id, value: { text: `Title ${index}.`, marks: [{ findText: `Title ${index}`, mark: "italic" }] } })) } }],
    }));
    const request = { syllabusId: syllabus.id, proposalId: proposal.proposalId, groupIds: ["sources"], user: { id: "user_instructor", role: "INSTRUCTOR" } };
    await db.apply({ ...request, operationDecisions: [{ groupId: "sources", operationId: "citation-0", decision: "accept" }] });
    assert.equal(db.state.contents.opaque_sources, html.replace("Original A", "<em>Title 0</em>."));
    await db.apply({ ...request, operationDecisions: [{ groupId: "sources", operationId: "citation-1", decision: "reject" }] });
    assert.equal(db.state.contents.opaque_sources, html.replace("Original A", "<em>Title 0</em>."));
  } finally { db.restore(); }
});

test("a merged proposal carries the review contract per group", () => {
  const syllabus = createMockSyllabus();
  const proposal = proposalService.createProposal({
    syllabusId: syllabus.id, actorId: "user_instructor", baseUpdatedAt: BASE_UPDATED_AT.toISOString(),
    template: syllabus.template.structure, course: syllabus.courses, baselineContents: syllabus.contents,
    groups: [
      { id: "ops", operation: "REFINE", targetSection: "course_description",
        authorization: { mode: "document_operations", targetSection: "course_description", operations: [] }, changes: {} },
      { id: "bulk", operation: "REGENERATE", targetSection: "learning_plan",
        authorization: { mode: "section_rows", targetSection: "learning_plan", fields: [] }, changes: [] },
    ],
  });

  // The proposal-wide value stays the maximum for older clients, while each group
  // carries the contract the client must shape its decision from.
  assert.equal(proposal.contractVersion, 3);
  assert.deepEqual(proposal.groups.map(group => group.contractVersion), [3, 2]);
});

// The routing exists to produce exactly this shape: one request, one proposal, two
// engines. Reviewing it is the instructor's next click, so both decision shapes
// have to survive one apply call and be honored per group.
// Fixture mutation is separate from persistence because the storage stub has to be
// installed in between: the proposal's baseline must be the content it is applied to.
function mixedProposalFixture(syllabus) {
  const { buildOperationDocument } = require("../src/modules/ai/generation/operation-document");
  const definition = { name: "opaque_rubrics", richText: true, semantic: { id: "opaque-uuid", role: "generic", confirmed: true } };
  syllabus.template.structure.variables = [definition];
  const html = "<table><tr><td>Original A</td><td>Original B</td></tr></table>";
  syllabus.contents.opaque_rubrics = html;
  const doc = buildOperationDocument({ contents: syllabus.contents, structure: syllabus.template.structure, keys: [definition.name] });
  const cell = [...doc.targets.values()].find(target => target.kind === "embedded_cell");
  const operations = [{ id: "op-0", kind: "replace_text", targetId: cell.id, selectionIds: [], anchorId: null, position: "end", findText: null, mark: null, listType: null, count: 1, instruction: "Rewrite the cell", dependsOn: [] }];
  const proposedPlan = syllabus.contents.learning_plan.map((row, index) =>
    index < 2 ? { ...row, topic: `Rebuilt ${row.topic}` } : row);
  return { definition, html, operations, proposedPlan };
}

async function persistMixedProposal(syllabus, { definition, operations, proposedPlan }) {
  const proposal = await proposalService.persistProposal(proposalService.createProposal({
    syllabusId: syllabus.id, actorId: "user_instructor", baseUpdatedAt: BASE_UPDATED_AT.toISOString(), standardsRevision: "rev_1",
    template: syllabus.template.structure, course: syllabus.courses, baselineContents: syllabus.contents,
    groups: [
      { id: "ops", operation: "REFINE", targetSection: definition.name,
        authorization: { mode: "document_operations", targetSection: definition.name, definition, operations },
        changes: { values: [{ operationId: "op-0", value: "New rubric cell" }] } },
      { id: "bulk", operation: "REGENERATE", targetSection: "learning_plan",
        authorization: { mode: "section_rows", targetSection: "learning_plan", fields: ["topic"] },
        changes: proposedPlan },
    ],
  }));
  return proposal;
}

test("a mixed proposal is reviewed and applied in one request", async () => {
  const syllabus = createMockSyllabus();
  const fixture = mixedProposalFixture(syllabus);
  const db = withDb(syllabus);
  try {
    const proposal = await persistMixedProposal(syllabus, fixture);
    const { html } = fixture;
    const request = { syllabusId: syllabus.id, proposalId: proposal.proposalId, groupIds: ["ops", "bulk"], user: { id: "user_instructor", role: "INSTRUCTOR" } };

    const applied = await db.apply({
      ...request,
      operationDecisions: [{ groupId: "ops", operationId: "op-0", decision: "accept" }],
      fieldDecisions: [
        { groupId: "bulk", rowIndex: 0, field: "topic", decision: "accept" },
        { groupId: "bulk", rowIndex: 1, field: "topic", decision: "reject" },
      ],
    });

    assert.equal(applied.contents.opaque_rubrics, html.replace("Original A", "New rubric cell"));
    assert.equal(applied.contents.learning_plan[0].topic, "Rebuilt Orientation");
    assert.equal(applied.contents.learning_plan[1].topic, syllabus.contents.learning_plan[1].topic, "a rejected cell keeps the instructor's own wording");
    assert.equal(applied.contents.learning_plan[2].topic, syllabus.contents.learning_plan[2].topic);
    assert.deepEqual(applied.contents.course_outcomes, syllabus.contents.course_outcomes, "no other section moves");
  } finally {
    db.restore();
  }
});

test("accepting a mixed proposal as sections applies both engines' work", async () => {
  const syllabus = createMockSyllabus();
  const fixture = mixedProposalFixture(syllabus);
  const db = withDb(syllabus);
  try {
    const proposal = await persistMixedProposal(syllabus, fixture);
    const applied = await db.apply({
      syllabusId: syllabus.id, proposalId: proposal.proposalId, groupIds: ["ops", "bulk"],
      user: { id: "user_instructor", role: "INSTRUCTOR" },
    });

    assert.equal(applied.contents.opaque_rubrics, fixture.html.replace("Original A", "New rubric cell"));
    assert.deepEqual(applied.contents.learning_plan, fixture.proposedPlan);
  } finally {
    db.restore();
  }
});
