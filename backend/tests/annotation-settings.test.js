const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const SRC = path.resolve(__dirname, "../src");
const {
  AnnotationSettingsSchema,
  defaultAnnotationDimensions,
  mergeAnnotationDimensions,
} = require("@syllabus-system/shared");
const {
  assertCanEditAnnotationSettings,
  readProgramAnnotationDimensions,
  readProgramAnnotationSettings,
  readProgramAnnotationSettingsForActor,
  updateProgramAnnotationSettings,
} = require(path.join(SRC, "modules/annotations/settings"));
const { parseHtmlToRuns } = require(path.join(SRC, "modules/templates/builder/html-parse"));

const ADMIN = { id: "u_admin", role: "ADMIN" };
const PC = { id: "u_pc", role: "PC" };
const INSTRUCTOR = { id: "u_inst", role: "INSTRUCTOR" };
// Dean-staff: programId is the staff member's home program, not the target one.
const STAFF = { id: "u_staff", role: "STAFF" };

function fakeClient({ programId = "prog_1", stored, fail = false, associatedUserId = null } = {}) {
  const calls = { update: [], create: [] };
  const table = {
    findUnique: async () => (fail ? Promise.reject(new Error("db down")) : (stored ? { ...stored } : null)),
    update: async ({ data }) => { calls.update.push(data); return { ...stored, ...data }; },
    create: async ({ data }) => { calls.create.push(data); return data; },
  };
  const client = {
    user: { findUnique: async ({ where }) => (where.id === PC.id ? { programId } : { programId: null }) },
    programSyllabusSettings: table,
    syllabus: {
      findFirst: async ({ where }) => {
        const ids = [where.OR?.[0]?.creatorId, where.OR?.[1]?.instructors?.some?.id].filter(Boolean);
        return associatedUserId && ids.includes(associatedUserId) ? { id: "syl_1" } : null;
      },
    },
    $transaction: async fn => fn({ ...client, programSyllabusSettings: table }),
  };
  client.calls = calls;
  return client;
}

const base = () => defaultAnnotationDimensions();

test("an empty column yields the three built-in dimensions", () => {
  assert.deepEqual(mergeAnnotationDimensions([]).map(item => item.key), ["sdg", "gad", "ai"]);
  assert.deepEqual(mergeAnnotationDimensions(null).map(item => item.key), ["sdg", "gad", "ai"]);
  assert.deepEqual(mergeAnnotationDimensions(undefined).map(item => item.key), ["sdg", "gad", "ai"]);
});

test("a partial config keeps the built-ins and their stored overrides", () => {
  const merged = mergeAnnotationDimensions([
    { key: "gad", label: "GAD", name: "Gender and Development", guidance: "Focus on gender equality.", enabled: false, builtin: true },
  ]);
  assert.deepEqual(merged.map(item => item.key), ["sdg", "gad", "ai"]);
  assert.equal(merged[1].enabled, false);
  assert.equal(merged[1].guidance, "Focus on gender equality.");
  assert.equal(merged[0].label, "SDG");
});

test("validation: duplicate key, bad slug, 9th dimension, zero enabled", () => {
  const duplicated = base();
  duplicated.push({ ...duplicated[0] });
  assert.equal(AnnotationSettingsSchema.safeParse(duplicated).success, false);

  const badSlug = base();
  badSlug[0] = { ...badSlug[0], key: "Not A Slug" };
  assert.equal(AnnotationSettingsSchema.safeParse(badSlug).success, false);

  const nine = base();
  for (let index = 0; index < 5; index += 1) nine.push({ ...base()[0], key: `custom_${index}`, builtin: false });
  assert.equal(nine.length, 8, "three built-ins plus five customs fit");
  nine.push({ ...base()[0], key: "custom_9", builtin: false });
  assert.equal(AnnotationSettingsSchema.safeParse(nine).success, false);

  const disabled = base().map(item => ({ ...item, enabled: false }));
  assert.equal(AnnotationSettingsSchema.safeParse(disabled).success, false);

});

test("the PATCH handler returns field-level messages, never raw zod output", async () => {
  const invalid = base();
  invalid.push({ ...invalid[0] });
  await assert.rejects(
    () => updateProgramAnnotationSettings("prog_1", { dimensions: invalid }, ADMIN, fakeClient()),
    error => {
      assert.equal(error.status, 422);
      assert.equal(error.message, "Check the highlighted fields.");
      assert.ok(Array.isArray(error.fieldErrors) && error.fieldErrors.length > 0);
      for (const field of error.fieldErrors) {
        assert.equal(typeof field.path, "string");
        assert.equal(/[[{]/.test(field.message), false, `plain prose, never JSON: ${field.message}`);
      }
      return true;
    },
  );
});

test("a valid save writes the whole array", async () => {
  const client = fakeClient({ stored: { programId: "prog_1", revision: 3, outcomes: [], chair: {} } });
  const dimensions = base().map(item => (item.key === "ai" ? { ...item, guidance: "AI ethics only." } : item));
  await updateProgramAnnotationSettings("prog_1", { dimensions }, ADMIN, client);
  assert.equal(client.calls.update.length, 1);
  assert.equal(client.calls.update[0].annotations.find(item => item.key === "ai").guidance, "AI ethics only.");
});

test("reads merge the stored array with the defaults", async () => {
  const client = fakeClient({ stored: { programId: "prog_1", revision: 2, outcomes: [], chair: {}, annotations: [{ key: "sdg", label: "SDG", name: "Sustainable Development Goal", enabled: false, builtin: true }] } });
  const read = await readProgramAnnotationSettings("prog_1", client);
  assert.equal(read.revision, 2);
  assert.deepEqual(read.dimensions.map(item => item.key), ["sdg", "gad", "ai"]);
  assert.equal(read.dimensions[0].enabled, false);
});

test("auth: chair of another program and instructors are refused, admin allowed", async () => {
  const client = fakeClient({ programId: "prog_other" });
  await assert.rejects(() => assertCanEditAnnotationSettings("prog_1", PC, client), /another program/);
  await assert.rejects(() => assertCanEditAnnotationSettings("prog_1", INSTRUCTOR, client), /Only the program chair/);
  await assert.doesNotReject(() => assertCanEditAnnotationSettings("prog_1", ADMIN, client));
  await assert.doesNotReject(() => assertCanEditAnnotationSettings("prog_other", PC, client));
});

test("dean-staff may read another program's dimensions, chairs and instructors still cannot", async () => {
  const stored = {
    programId: "prog_1",
    revision: 7,
    outcomes: [],
    chair: {},
    annotations: [
      { key: "sdg", label: "SDG", name: "Sustainable Development Goal", color: "cyan", enabled: true, builtin: true },
      { key: "gad", label: "GAD", name: "Gender and Development", color: "yellow", enabled: true, builtin: true },
      { key: "ai", label: "AI", name: "Artificial Intelligence", color: "green", enabled: true, builtin: true },
      { key: "dei", label: "DEI", name: "Diversity, Equity and Inclusion", color: "magenta", enabled: true, builtin: false },
    ],
  };
  // STAFF has no syllabus in prog_1 and its home program is elsewhere: the print
  // queue holds drafts from every program, so this read must succeed.
  const staffClient = fakeClient({ stored, programId: "prog_staff_home" });
  const staffRead = await readProgramAnnotationSettingsForActor("prog_1", STAFF, staffClient);
  assert.equal(staffRead.revision, 7);
  assert.deepEqual(staffRead.dimensions.map(item => item.key), ["sdg", "gad", "ai", "dei"]);
  assert.equal(staffRead.dimensions.find(item => item.key === "dei").color, "magenta");

  // Admin keeps the same unrestricted read.
  const adminRead = await readProgramAnnotationSettingsForActor("prog_1", ADMIN, fakeClient({ stored, programId: null }));
  assert.equal(adminRead.revision, 7);

  // A chair of another program with no syllabus there is still refused.
  await assert.rejects(
    () => readProgramAnnotationSettingsForActor("prog_1", PC, fakeClient({ stored, programId: "prog_other" })),
    error => error.status === 403,
  );
  // An instructor with no syllabus in the program is still refused.
  await assert.rejects(
    () => readProgramAnnotationSettingsForActor("prog_1", INSTRUCTOR, fakeClient({ stored, programId: null })),
    error => error.status === 403,
  );
  // Unauthenticated reads are still 401.
  await assert.rejects(
    () => readProgramAnnotationSettingsForActor("prog_1", null, fakeClient({ stored })),
    error => error.status === 401,
  );
  await assert.rejects(
    () => readProgramAnnotationSettingsForActor("prog_1", {}, fakeClient({ stored })),
    error => error.status === 401,
  );
});

test("dean-staff read access does not widen the chair-only save guard", async () => {
  const client = fakeClient({ programId: "prog_staff_home" });
  await assert.rejects(() => assertCanEditAnnotationSettings("prog_1", STAFF, client), /Only the program chair/);
  await assert.rejects(() => assertCanEditAnnotationSettings("prog_1", INSTRUCTOR, client), /Only the program chair/);
  await assert.rejects(() => assertCanEditAnnotationSettings("prog_1", PC, client), /another program/);
  await assert.doesNotReject(() => assertCanEditAnnotationSettings("prog_1", ADMIN, client));
});

test("reads are scoped, but an instructor with a syllabus in the program may read its dimensions", async () => {
  const stored = { programId: "prog_1", revision: 5, annotations: [] };
  // Unassociated instructor (own programId unset, no syllabus there): refused.
  await assert.rejects(
    () => readProgramAnnotationSettingsForActor("prog_1", INSTRUCTOR, fakeClient({ stored })),
    error => error.status === 403,
  );
  // The assigned instructor of a syllabus in prog_1 reads its dimensions, so
  // the editor can colour custom marks; an unrelated chair still cannot.
  const client = fakeClient({ stored, associatedUserId: INSTRUCTOR.id });
  const read = await readProgramAnnotationSettingsForActor("prog_1", INSTRUCTOR, client);
  assert.equal(read.revision, 5);
  assert.deepEqual(read.dimensions.map(item => item.key), ["sdg", "gad", "ai"]);
  await assert.rejects(
    () => readProgramAnnotationSettingsForActor("prog_1", PC, fakeClient({ programId: "prog_other", stored, associatedUserId: INSTRUCTOR.id })),
    error => error.status === 403,
  );
});

test("settings read failures fall back to the built-ins", async () => {
  const dimensions = await readProgramAnnotationDimensions("prog_1", fakeClient({ fail: true }));
  assert.deepEqual(dimensions.map(item => item.key), ["sdg", "gad", "ai"]);
  const noProgram = await readProgramAnnotationDimensions(null, fakeClient({}));
  assert.equal(noProgram.length, 3);
});

test("a custom dimension key carries through the parser; colour gating is the docbuilder map", () => {
  const runs = parseHtmlToRuns('<p>A <span data-annotation="dei">custom</span> statement</p>');
  const flat = runs.flatMap(run => run.runs ?? [run]);
  assert.equal(flat.find(run => run.text === "custom")?.annotation, "dei", "the configured key survives parsing");
  assert.match(flat.map(run => run.text).join(""), /custom statement/);
});

test("palette validation: names only, one dimension per colour, defaults keep built-in colours", () => {
  const defaults = defaultAnnotationDimensions();
  assert.deepEqual(defaults.map(item => [item.key, item.color]), [["sdg", "cyan"], ["gad", "yellow"], ["ai", "green"]]);

  const badName = [...defaults, {
    key: "dei", label: "DEI", name: "Diversity and Inclusion", guidance: "",
    color: "purple", auto: true, enabled: true, builtin: false,
  }];
  assert.equal(AnnotationSettingsSchema.safeParse(badName).success, false, "purple is not a palette colour");

  const duplicate = [...defaults, {
    key: "dei", label: "DEI", name: "Diversity and Inclusion", guidance: "",
    color: "cyan", auto: true, enabled: true, builtin: false,
  }];
  assert.equal(AnnotationSettingsSchema.safeParse(duplicate).success, false, "cyan already belongs to SDG");

  const good = [...defaults, {
    key: "dei", label: "DEI", name: "Diversity and Inclusion", guidance: "",
    color: "magenta", auto: true, enabled: true, builtin: false,
  }];
  assert.equal(AnnotationSettingsSchema.safeParse(good).success, true);
});

test("merge fills colours for legacy rows: built-in defaults, first unused for customs", () => {
  const merged = mergeAnnotationDimensions([
    { key: "dei", label: "DEI", name: "Diversity and Inclusion", guidance: "", auto: true, enabled: true, builtin: false },
    { key: "ethics", label: "Ethics", name: "Ethics", guidance: "", color: "blue", auto: true, enabled: true, builtin: false },
  ]);
  assert.deepEqual(merged.map(item => [item.key, item.color]), [
    ["sdg", "cyan"], ["gad", "yellow"], ["ai", "green"], ["dei", "magenta"], ["ethics", "blue"],
  ], "legacy custom gets the first unused palette colour; an explicit colour is kept");
});

test("a colour chosen for a built-in survives the merge", () => {
  const merged = mergeAnnotationDimensions([
    { key: "sdg", label: "SDG", name: "Sustainable Development Goal", color: "magenta", guidance: "", auto: true, enabled: true, builtin: true },
  ]);
  assert.equal(merged.find(item => item.key === "sdg").color, "magenta");
});

test("auth is enforced inside the service: another chair cannot write and no row is created", async () => {
  const client = fakeClient({ programId: "prog_other" });
  await assert.rejects(
    () => updateProgramAnnotationSettings("prog_1", { dimensions: base() }, PC, client),
    error => error.status === 403 && /another program/.test(error.message),
  );
  assert.equal(client.calls.create.length, 0, "a refused write never creates a settings row");
  assert.equal(client.calls.update.length, 0);

});

test("reads are scoped: another chair gets 403, admin may read any program", async () => {
  const client = fakeClient({ programId: "prog_other", stored: { programId: "prog_1", revision: 4, annotations: [] } });
  await assert.rejects(
    () => readProgramAnnotationSettingsForActor("prog_1", PC, client),
    error => error.status === 403,
  );
  const admin = await readProgramAnnotationSettingsForActor("prog_1", ADMIN, client);
  assert.equal(admin.revision, 4);
  const own = await readProgramAnnotationSettingsForActor("prog_other", PC, client);
  assert.equal(own.dimensions.length, 3);
});

test("the merged result is validated, never silently truncated at eight", async () => {
  const custom = count => Array.from({ length: count }, (_, index) => ({
    key: `custom_${index}`, label: `Custom ${index}`, name: `Custom ${index}`,
    guidance: "", auto: true, enabled: true, builtin: false,
  }));
  // 5 custom + the 3 merged built-ins = 8: allowed.
  const client = fakeClient({ stored: { programId: "prog_1", revision: 1 } });
  await updateProgramAnnotationSettings("prog_1", { dimensions: custom(5) }, ADMIN, client);
  assert.equal(client.calls.update[0].annotations.length, 8);

  // 6 custom would merge to 9: a field error, not a dropped dimension.
  await assert.rejects(
    () => updateProgramAnnotationSettings("prog_1", { dimensions: custom(6) }, ADMIN, fakeClient({})),
    error => error.status === 422
      && error.fieldErrors[0].path === "dimensions"
      && /At most 8 dimensions/.test(error.fieldErrors[0].message),
  );
});

test("stored copy is sanitised: markup and control characters stripped, empty rejected", async () => {
  const client = fakeClient({ stored: { programId: "prog_1", revision: 1 } });
  const dimensions = base().map(item => (item.key === "ai"
    ? { ...item, label: "<b>AI</b>\u0000", name: "Artificial\u0007 Intelligence", guidance: "<script>x</script> Ethics only" }
    : item));
  await updateProgramAnnotationSettings("prog_1", { dimensions }, ADMIN, client);
  const saved = client.calls.update[0].annotations.find(item => item.key === "ai");
  assert.equal(saved.label, "AI");
  assert.equal(saved.name, "Artificial Intelligence");
  assert.equal(saved.guidance, "x Ethics only");

  const empty = base().map(item => (item.key === "gad" ? { ...item, label: "<i></i>" } : item));
  await assert.rejects(
    () => updateProgramAnnotationSettings("prog_1", { dimensions: empty }, ADMIN, fakeClient({})),
    error => error.status === 422 && error.fieldErrors.some(entry => /label/.test(entry.path)),
  );
});

test("a 12-dimension legacy row is clamped on read and reported as overflow", async () => {
  const stored = Array.from({ length: 12 }, (_, index) => ({
    key: index < 3 ? ["sdg", "gad", "ai"][index] : `legacy_${index}`,
    label: `L${index}`,
    name: `Name ${index}`,
    guidance: "",
    
    required: false,
    auto: true,
    enabled: true,
    builtin: index < 3,
  }));
  const read = await readProgramAnnotationSettings("prog_1", fakeClient({
    stored: { programId: "prog_1", revision: 7, annotations: stored },
  }));
  assert.equal(read.dimensions.length, 8, "clamped to the schema limit");
  assert.deepEqual(read.dimensions.slice(0, 3).map(item => item.key), ["sdg", "gad", "ai"], "built-ins survive first");
  assert.equal(read.overflow, true);
  assert.equal(read.dropped, 4);
});
