const test = require("node:test");
const assert = require("node:assert/strict");
const database = require("../src/shared/lib/db");
const prisma = { template: { findUnique: async () => null, findMany: async () => [] }, $transaction: async () => {} };
database.prisma = prisma;
const controller = require("../src/modules/templates/template.controller");
const templateService = require("../src/modules/templates/template.service");
const { structureFingerprint } = require("../src/modules/templates/structure/fingerprint");

function compiledStructure() {
  const structure = {
    variables: [{ name: "formula", binding: "grading_computation", valueSource: "grading", gradingTemplate: "Class Standing ({{grading.classStanding}})", source: { blockId: "drawing_0_p_0" } }],
    loops: [{ name: "grading", binding: "grading_system", valueSource: "grading", source: { tableBlockId: "tbl_1" }, templateRows: [{ criteria: "Class Standing", percentage: "50%" }], fields: [{ name: "criteria", cellIndex: 0 }, { name: "percentage", cellIndex: 1 }] }],
    compiled: true,
  };
  structure.compiledFrom = structureFingerprint(structure);
  return structure;
}

test("controller publication without a file updates the same default revision and keeps its path", async (context) => {
  const original = { id: "template", name: "Shared template", status: "inactive", version: 2, path: "compiled.docx", structure: compiledStructure() };
  context.mock.method(prisma.template, "findUnique", async () => original);
  const calls = [];
  context.mock.method(prisma, "$transaction", async (callback) => callback({
    systemSettings: { findUnique: async () => ({ defaultTemplateId: original.id }) },
    template: {
      create: async () => assert.fail("Publication must not create a content revision"),
      update: async ({ where, data }) => { calls.push({ where, data }); return { ...original, ...data }; },
    },
  }));
  let result;
  await controller.store({ params: { id: original.id }, method: "PUT", body: { status: "active" } }, {
    json: (value) => { result = value; },
  }, (error) => { throw error; });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].where.id, original.id);
  assert.equal("path" in calls[0].data, false);
  assert.equal(result.resource.id, original.id);
  assert.equal(result.resource.path, "compiled.docx");
  assert.equal(result.resource.status, "active");
});

for (const status of ["archived", "deprecated"]) {
  test(`controller cannot set the selected shared default to ${status}`, async (context) => {
    context.mock.method(prisma.template, "findUnique", async () => ({ id: "template", name: "Shared template", path: "compiled.docx" }));
    context.mock.method(prisma, "$transaction", async (callback) => callback({
      systemSettings: { findUnique: async () => ({ defaultTemplateId: "template" }) },
    }));
    let error;
    await controller.store({ params: { id: "template" }, method: "PUT", body: { status } }, {
      json: () => assert.fail("Deactivation must fail"),
    }, (value) => { error = value; });
    assert.equal(error.status, 409);
    assert.match(error.message, /Select another shared default/);
  });
}

test("template managers can find unpublished revisions while instructors see published templates", async (context) => {
  const filters = [];
  context.mock.method(prisma.template, "findMany", async ({ where }) => { filters.push(where); return []; });
  for (const role of ["STAFF", "PC", "ADMIN", "INSTRUCTOR"]) {
    await templateService.listTemplates({ user: { role } });
  }
  assert.deepEqual(filters, [{}, {}, {}, { status: "active" }]);
});

for (const [name, mutate, message] of [
  ["uncompiled", (structure) => { structure.compiled = false; }, /Compile the managed template/],
  ["missing compile fingerprint", (structure) => { delete structure.compiledFrom; }, /Compile the managed template/],
  ["stale field mapping", (structure) => { structure.variables[0].name = "changed"; }, /Recompile the template/],
  ["unmapped computation weights", (structure) => { structure.variables[0].gradingTemplate = "Unmapped formula"; }, /Missing: grading_computation/],
]) {
  test(`controller rejects publication with ${name}`, async (context) => {
    const structure = compiledStructure();
    mutate(structure);
    context.mock.method(prisma.template, "findUnique", async () => ({ id: "template", name: "Shared template", path: "compiled.docx", structure }));
    context.mock.method(prisma, "$transaction", async () => assert.fail("Invalid mappings must not be published"));
    let error;
    await controller.store({ params: { id: "template" }, method: "PUT", body: { status: "active" } }, {
      json: () => assert.fail("Publication must fail"),
    }, (value) => { error = value; });
    assert.match(error.message, message);
  });
}
