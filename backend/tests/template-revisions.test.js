const test = require("node:test");
const assert = require("node:assert/strict");
const database = require("../src/shared/lib/db");
const prisma = { $transaction: async () => { throw new Error("Unexpected database access"); } };
database.prisma = prisma;
const { writeTemplateRevision } = require("../src/modules/templates/template-revisions");

const original = { id: "original", name: "Shared template", path: "original.docx", version: 3, status: "active", structure: { variables: [] } };

for (const [name, usageCount, defaultTemplateId, fork] of [
  ["referenced template edits create a draft revision", 1, null, true],
  ["configured shared template edits fork before any syllabus exists", 0, "original", true],
  ["unused nondefault templates can be edited in place", 0, null, false],
]) {
  test(name, async (context) => {
    const calls = [];
    const transaction = {
      systemSettings: { findUnique: async () => ({ defaultTemplateId }) },
      syllabus: { count: async () => usageCount },
      template: {
        create: async ({ data }) => { calls.push({ kind: "create", data }); return { id: "revision", ...data }; },
        update: async (input) => { calls.push({ kind: "update", ...input }); return { id: "original", ...input.data }; },
      },
    };
    context.mock.method(prisma, "$transaction", async (callback) => callback(transaction));
    const result = await writeTemplateRevision(original, { structure: { variables: [{ name: "chair" }] } });
    assert.equal(result.id, fork ? "revision" : "original");
    assert.equal(calls.length, 1);
    assert.equal(calls[0].kind, fork ? "create" : "update");
    if (fork) {
      assert.equal(result.status, "inactive");
      assert.equal(result.version, 4);
      assert.equal(result.path, original.path);
    }
    assert.deepEqual(original.structure, { variables: [] });
  });
}

test("the selected shared default cannot be deactivated directly", async (context) => {
  context.mock.method(prisma, "$transaction", async (callback) => callback({
    systemSettings: { findUnique: async () => ({ defaultTemplateId: "original" }) },
  }));
  await assert.rejects(writeTemplateRevision(original, { status: "inactive" }), /Select another shared default/);
});

test("undefined optional paths do not erase the file when a referenced template forks", async (context) => {
  context.mock.method(prisma, "$transaction", async (callback) => callback({
    systemSettings: { findUnique: async () => ({ defaultTemplateId: null }) },
    syllabus: { count: async () => 1 },
    template: { create: async ({ data }) => ({ id: "revision", ...data }) },
  }));
  const result = await writeTemplateRevision(original, { structure: { variables: [] }, path: undefined, originalPath: undefined });
  assert.equal(result.id, "revision");
  assert.equal(result.path, original.path);
  assert.equal(result.status, "inactive");
});
