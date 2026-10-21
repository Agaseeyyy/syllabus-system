const test = require("node:test");
const assert = require("node:assert/strict");
const { GradingProfilesSchema, RequirementSchedulesSchema } = require("@syllabus-system/shared");
const { courseGrading } = require("../src/modules/settings/standards.service");
const { creationContext } = require("../src/modules/settings/syllabus-context.service");
const {
  normalizeValueSources,
  getTemplateReadiness,
} = require("../src/modules/templates/structure/value-sources");
const { resolveStandardFields } = require("../src/modules/settings/standard-fields");
const { resolveSyllabusStandards } = require("../src/modules/syllabus/services/standards.service");
const {
  buildPlaceholderContents,
} = require("../src/modules/templates/utils/build-placeholder-contents");
const {
  initializeSyllabusContent,
} = require("../src/modules/templates/structure/content-initializer");
const { applyStoredDefaultsToContents } = require("../src/modules/syllabus/import/mapper");
const { hydrateLoopDefaults } = require("../src/modules/templates/analysis/derive/sections");
const { generateTaggedStructure } = require("../src/modules/templates/template-compile.service");
const {
  editableLoopFields,
  getLoopArrayBounds,
} = require("../src/modules/templates/utils/ai-template-schema");

const profiles = {
  LAB: { classStanding: 35, examination: 25, project: 40 },
  NON_LAB: { classStanding: 45, examination: 35, project: 20 },
};
const schedule = {
  academicYear: "2027-2028",
  semester: "1st Semester",
  periods: [
    { id: "midterm", label: "Midterm period", timeframe: "Weeks 1–9" },
    { id: "final", label: "Final period", timeframe: "Weeks 10–17" },
  ],
};
const semesterSchedule = {
  semester: "1st Semester",
  periods: [
    { id: "midterm", label: "Midterm", timeframe: "August–October" },
    { id: "final", label: "Final Term", timeframe: "October–December" },
  ],
};
const structure = normalizeValueSources({
  variables: [],
  loops: [
    {
      name: "requirements",
      binding: "course_requirements",
      source: { tableBlockId: "tbl-1" },
      fields: [
        { name: "when", label: "Time Frame", binding: "requirement_timeframe", richText: true, locked: true },
        { name: "tasks", label: "Project/Product/Performance Tasks", binding: "requirement_tasks", locked: false },
        { name: "term", label: "Grading Period", binding: "requirement_period", locked: true },
      ],
      templateRows: [
        { when: "October–December", tasks: "Sample capstone defense", term: "Final Term" },
        { when: "August–October", tasks: "Sample project", term: "Midterm" },
      ],
    },
  ],
});
const context = {
  programId: "program",
  revision: "r1",
  readiness: [],
  outcomes: [],
  signatories: {},
  grading: profiles.NON_LAB,
  choiceCatalogs: [],
  requirementSchedule: schedule,
  academicYear: schedule.academicYear,
  semester: schedule.semester,
};
function resolve(contents = {}, previousSnapshot, overrides = {}) {
  return resolveStandardFields({
    structure,
    contents,
    context: { ...context, ...overrides },
    selectedIds: [],
    previousSnapshot,
  });
}

test("shared profiles validate totals and follow positive course LAB hours", () => {
  assert.deepEqual(GradingProfilesSchema.parse(profiles), profiles);
  assert.deepEqual(courseGrading([{ type: "LAB", hours: 2 }], profiles), {
    type: "LAB",
    ...profiles.LAB,
  });
  assert.deepEqual(courseGrading([{ type: "LAB", hours: 0 }], profiles), {
    type: "NON_LAB",
    ...profiles.NON_LAB,
  });
  assert.equal(
    GradingProfilesSchema.safeParse({ ...profiles, LAB: { ...profiles.LAB, project: 50 } }).success,
    false,
  );
});

test("schedule validation accepts reusable semester schedules and legacy term schedules", () => {
  assert.equal(RequirementSchedulesSchema.safeParse([schedule]).success, true);
  assert.equal(RequirementSchedulesSchema.safeParse([schedule, schedule]).success, false);
  assert.equal(RequirementSchedulesSchema.safeParse([semesterSchedule]).success, true);
  assert.equal(
    RequirementSchedulesSchema.safeParse([semesterSchedule, semesterSchedule]).success,
    false,
  );
  assert.equal(
    RequirementSchedulesSchema.safeParse([schedule, { ...schedule, academicYear: "2028-2029" }])
      .success,
    true,
  );
  assert.equal(
    RequirementSchedulesSchema.safeParse([{ ...schedule, academicYear: "2027-2029" }]).success,
    false,
  );
  assert.equal(
    RequirementSchedulesSchema.safeParse([
      { ...schedule, periods: [schedule.periods[0], schedule.periods[0]] },
    ]).success,
    false,
  );
  assert.equal(
    RequirementSchedulesSchema.safeParse([
      { ...schedule, periods: schedule.periods.map((p) => ({ ...p, timeframe: " " })) },
    ]).success,
    false,
  );
});

test("requirement autofill preserves template layout and excludes uploaded sample tasks", () => {
  assert.deepEqual(
    structure.loops[0].fields.map((f) => [f.name, f.valueSource, f.locked]),
    [
      ["when", "calendar", true],
      ["tasks", "user", false],
      ["term", "calendar", true],
    ],
  );
  assert.deepEqual(structure.loops[0].requirementRowBindings, ["final", "midterm"]);
  const contents = applyStoredDefaultsToContents(initializeSyllabusContent(structure), structure, {
    requirements: structure.loops[0].templateRows,
  });
  const result = resolve(contents);
  assert.deepEqual(result.contents.requirements, [
    { when: "<p>Weeks 10–17</p>", tasks: "", term: "Final period" },
    { when: "<p>Weeks 1–9</p>", tasks: "", term: "Midterm period" },
  ]);
  assert.deepEqual(result.snapshot.readiness, []);
  assert.equal(getTemplateReadiness(structure).ready, true);
});

test("updated schedules override forged managed cells and preserve instructor tasks", () => {
  const initial = resolve();
  initial.contents.requirements[0] = {
    when: "Forged timeframe",
    term: "Forged period",
    tasks: "Network demonstration",
  };
  const result = resolve(initial.contents, initial.snapshot, {
    revision: "r2",
    requirementSchedule: {
      ...schedule,
      periods: schedule.periods.map((p) => ({ ...p, timeframe: "Updated dates" })),
    },
  });
  assert.equal(result.contents.requirements[0].tasks, "Network demonstration");
  assert.equal(result.contents.requirements[0].when, "<p>Updated dates</p>");
  assert.equal(result.contents.requirements[0].term, "Final period");
});

test("requirement period continuations stay blank while timeframe fills each row", () => {
  const continuationStructure = normalizeValueSources({ variables: [], loops: [{
    name: "requirements",
    binding: "course_requirements",
    valueSource: "calendar",
    requirementRowBindings: ["midterm", "midterm"],
    requirementPeriodContinuations: [false, true],
    templateRows: [
      { period: "Midterm", timeframe: "Weeks 1-9" },
      { period: "", timeframe: "Weeks 1-9" },
    ],
    fields: [
      { name: "period", binding: "requirement_period", valueSource: "calendar" },
      { name: "timeframe", binding: "requirement_timeframe", valueSource: "calendar" },
      { name: "tasks", binding: "requirement_tasks", valueSource: "user" },
    ],
  }] });
  const result = resolveStandardFields({
    structure: continuationStructure,
    contents: {},
    selectedIds: [],
    context,
  });
  assert.equal(result.contents.requirements[0].period, "Midterm period");
  assert.equal(result.contents.requirements[1].period, "");
  assert.equal(result.contents.requirements[0].timeframe, "Weeks 1–9");
  assert.equal(result.contents.requirements[1].timeframe, "Weeks 1–9");
});

test("weekly and learning-plan timeframes cannot inherit requirement schedule autofill", () => {
  const unrelated = {
    variables: [{ name: "timeframe", valueSource: "calendar", locked: true }],
    loops: [
      {
        name: "outline", binding: "course_outline", valueSource: "calendar",
        requirementRowBindings: ["midterm"],
        fields: [
          { name: "week", binding: "requirement_timeframe", valueSource: "calendar", locked: true },
          { name: "duration", locked: true },
          { name: "topic", valueSource: "user", locked: false },
        ],
      },
      {
        name: "learning_plan", valueSource: "user",
        fields: [{ name: "hours", label: "Time Frame and Contact Hours", valueSource: "calendar", locked: true }],
      },
    ],
  };
  const normalized = normalizeValueSources(unrelated);
  assert.equal(normalized.variables[0].valueSource, "user");
  assert.equal(normalized.loops[0].valueSource, "user");
  assert.equal(normalized.loops[0].requirementRowBindings, undefined);
  assert.equal(normalized.loops[0].fields[1].valueSource, "user");
  assert.equal(normalized.loops[0].fields[1].locked, false);
  for (const loop of normalized.loops) {
    assert.equal(loop.fields[0].valueSource, "user");
    assert.equal(loop.fields[0].locked, false);
    assert.equal(editableLoopFields(loop).includes(loop.fields[0]), true);
  }
  assert.equal(unrelated.loops[0].fields[0].valueSource, "calendar");
  const contents = { timeframe: "Own dates", outline: [{ week: "Weeks 2–3", topic: "Networking" }], learning_plan: [{ hours: "Week 1 / 3 hours" }] };
  const result = resolveStandardFields({ structure: unrelated, contents, context, selectedIds: [] });
  assert.deepEqual(result.contents, contents);
  assert.deepEqual(result.snapshot.managedValues, {});
});

test("requirement roles use semantic bindings rather than shared heading words", () => {
  const { getRequirementColumnRole } = require("@syllabus-system/shared");
  for (const label of ["Time Frame", "Week", "Schedule", "Duration", "Grading Period"]) {
    assert.equal(getRequirementColumnRole({ name: label, label }), undefined);
  }
  const renamed = structuredClone(structure);
  renamed.loops[0].label = "Assessment delivery windows";
  renamed.loops[0].fields.forEach(field => { field.label = "A renamed column"; });
  const normalized = normalizeValueSources(renamed);
  assert.deepEqual(normalized.loops[0].fields.map(field => field.valueSource), ["calendar", "user", "calendar"]);
  assert.equal(getTemplateReadiness(normalized).ready, true);
});

test("missing schedules and ambiguous period rows require review without copying dates", () => {
  const missing = resolve({}, undefined, { requirementSchedule: null });
  assert.equal(missing.contents.requirements[0].when, "<p></p>");
  assert.match(missing.snapshot.readiness.join(" "), /2027-2028 1st Semester/);
  const unknown = structuredClone(structure);
  unknown.loops[0].requirementRowBindings[0] = null;
  unknown.loops[0].templateRows[0].term = "Assessment";
  assert.equal(getTemplateReadiness(unknown).ready, false);
});

test("template previews contain placeholders instead of sample dates or tasks", () => {
  const preview = buildPlaceholderContents(structure, {
    requirements: structure.loops[0].templateRows,
  });
  assert.equal(preview.requirements.length, 2);
  assert.equal(preview.requirements[0].when, "[TIME FRAME]");
  assert.doesNotMatch(JSON.stringify(preview), /October|capstone|Sample/);
});

test("merged period cells inherit their source period while unrelated empty cells need review", () => {
  const mapped = structuredClone(structure);
  const loop = mapped.loops[0];
  loop.source = { tableBlockId: "tbl-1", templateRowIndex: 0 };
  loop.fields.forEach((field, index) => {
    field.cellIndex = index;
  });
  delete loop.requirementRowBindings;
  hydrateLoopDefaults(
    { ...mapped, lockedFields: [] },
    {
      sections: [
        {
          blockId: "tbl-1",
          fullRows: [
            ["Sample dates", "Example task", "Midterm"],
            ["Sample dates", "Example task", ""],
            ["", "", ""],
          ],
          cellTopology: { rows: [[], [null, null, { continuation: true }], []] },
        },
      ],
    },
  );
  assert.deepEqual(loop.requirementRowBindings, ["midterm", "midterm", null]);
  const compiled = generateTaggedStructure(mapped);
  assert.deepEqual(compiled.loops[0].requirementRowBindings, loop.requirementRowBindings);
});

test("AI can author task cells but cannot generate period labels, timeframes, or extra rows", () => {
  const loop = structure.loops[0];
  assert.deepEqual(
    editableLoopFields(loop).map((field) => field.name),
    ["tasks"],
  );
  assert.deepEqual(getLoopArrayBounds(loop), { minItems: 2, maxItems: 2 });
});

test("creation context selects reusable semester schedules across academic years", async () => {
  let courseOutcomeCatalog = null;
  let shared = {
    academicYear: "2028-2029",
    semester: "2nd Semester",
    gradingProfiles: profiles,
    requirementSchedules: [schedule],
    standardsRevision: 4,
  };
  const client = {
    curriculumCourse: {
      findUnique: async () => ({
        course: { classes: [{ type: "LAB", hours: 2 }] },
        instructors: [],
        curriculum: { programId: "program", program: { name: "IT" } },
      }),
    },
    systemSettings: { findUnique: async () => shared },
    programSyllabusSettings: { findUnique: async () => ({ outcomes: [], revision: 1, chair: {} }) },
    choiceCatalog: { findMany: async () => [] },
    courseOutcomeCatalog: { findUnique: async () => courseOutcomeCatalog },
  };
  const params = {
    courseId: "course",
    curriculumId: "curriculum",
    academicYear: schedule.academicYear,
    semester: schedule.semester,
  };
  const initial = await creationContext(params, client);
  assert.deepEqual(initial.requirementSchedule, schedule);
  assert.equal(initial.grading.classStanding, 35);
  shared = { ...shared, requirementSchedules: [semesterSchedule] };
  const updated = await creationContext(params, client);
  assert.deepEqual(updated.requirementSchedule, semesterSchedule);
  assert.notEqual(initial.revision, updated.revision);
  const nextAcademicYear = await creationContext({ ...params, academicYear: "2030-2031" }, client);
  assert.deepEqual(nextAcademicYear.requirementSchedule, semesterSchedule);
  shared = {
    ...shared,
    requirementSchedules: [
      {
        ...semesterSchedule,
        periods: semesterSchedule.periods.map((p) => ({ ...p, timeframe: "January–March" })),
      },
    ],
  };
  const revised = await creationContext(params, client);
  assert.notEqual(updated.revision, revised.revision);
  courseOutcomeCatalog = {
    id: "course-outcomes",
    revision: 1,
    items: [{ id: "co-1", code: "CO1", text: "Design a system." }],
  };
  const withCourseOutcomes = await creationContext(params, client);
  assert.deepEqual(withCourseOutcomes.courseOutcomes, courseOutcomeCatalog.items);
  assert.notEqual(revised.revision, withCourseOutcomes.revision);
});

test("creation context prefers a semester schedule and falls back to the latest legacy schedule", async () => {
  const legacyNextYear = {
    ...schedule,
    academicYear: "2028-2029",
    periods: schedule.periods.map((p) => ({ ...p, timeframe: "Latest legacy dates" })),
  };
  let shared = {
    academicYear: "2028-2029",
    semester: "2nd Semester",
    gradingProfiles: profiles,
    requirementSchedules: [schedule, legacyNextYear],
    standardsRevision: 4,
  };
  const client = {
    curriculumCourse: {
      findUnique: async () => ({
        course: { classes: [] },
        instructors: [],
        curriculum: { programId: "program", program: { name: "IT" } },
      }),
    },
    systemSettings: { findUnique: async () => shared },
    programSyllabusSettings: { findUnique: async () => ({ outcomes: [], revision: 1, chair: {} }) },
    choiceCatalog: { findMany: async () => [] },
    courseOutcomeCatalog: { findUnique: async () => null },
  };
  const params = {
    courseId: "course",
    curriculumId: "curriculum",
    academicYear: "2030-2031",
    semester: "1st Semester",
  };
  const latestLegacy = await creationContext(params, client);
  assert.deepEqual(latestLegacy.requirementSchedule, legacyNextYear);
  shared = { ...shared, requirementSchedules: [schedule, legacyNextYear, semesterSchedule] };
  const reusable = await creationContext(params, client);
  assert.deepEqual(reusable.requirementSchedule, semesterSchedule);
});

test("submitted syllabi reuse the frozen schedule without accessing current settings", async () => {
  const initial = resolve();
  const frozen = await resolveSyllabusStandards(
    {
      status: "PENDING",
      archived: false,
      template: { id: "template", structure },
      contents: initial.contents,
      standardsSnapshot: initial.snapshot,
    },
    {
      client: {
        systemSettings: {
          findUnique: () => {
            throw new Error("Must not read current settings");
          },
        },
      },
    },
  );
  assert.deepEqual(frozen.contents, initial.contents);
  assert.equal(frozen.context, null);
});
