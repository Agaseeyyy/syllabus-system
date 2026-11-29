"use strict";

// Which program an imported draft is filed against.
// Run: node --test tests/syllabus-import-placement.test.js
//
// The import can be handed a courseId with no programId, which is normal for
// a course already seated in one program. The interesting case is a course with
// no placement at all: there is no correct answer to give, and filing it into
// whichever program was listed first puts a course inside a program nobody
// asked for — with a default term, and a draft already written against it. The
// commit endpoint used to do exactly that; it now stops and says what is
// missing. The import dialog already requires picking a program, so this is
// a request the UI never sends.
//
// Services destructure `prisma` when they are first required, so the run drops
// the cached module tree (including program-scope, which lives in src/shared but
// binds the client the same way) and requires the import service again while the
// stub is installed.

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");

const dbModule = require(path.resolve(__dirname, "..", "src", "shared", "lib", "db"));
const { ROLES } = require(path.resolve(__dirname, "..", "src", "shared", "constants", "roles"));

const importServicePath = path.resolve(
  __dirname,
  "..",
  "src",
  "modules",
  "syllabus",
  "services",
  "syllabus-import.service.js",
);

const CHAIR = { id: "pc-1", role: ROLES.PC };

function makeStub({ placement = null } = {}) {
  const calls = { placementCreates: [], programFirstLooks: [], guardLookups: [] };

  const prisma = {
    systemSettings: { findUnique: async () => ({ id: "default" }) },
    user: {
      findUnique: async () => ({ programId: "bsit" }),
    },
    programCourse: {
      findFirst: async () => placement,
      // The authoring guard asks for the placement it is about to let through,
      // keyed by the program the request resolved to.
      findUnique: async ({ where }) => {
        calls.guardLookups.push(where.programId_courseId);
        return null;
      },
      create: async ({ data }) => {
        calls.placementCreates.push(data);
        return data;
      },
    },
    program: {
      findFirst: async (args) => {
        calls.programFirstLooks.push(args);
        return { id: "program-newest" };
      },
    },
  };

  return { prisma, calls };
}

function withStub(stub, fn) {
  const original = dbModule.prisma;
  dbModule.prisma = stub.prisma;
  return Promise.resolve(fn()).finally(() => {
    dbModule.prisma = original;
  });
}

function freshImportService() {
  const modulesDir = path.resolve(__dirname, "..", "src", "modules");
  for (const id of Object.keys(require.cache)) {
    if (id.startsWith(modulesDir)) delete require.cache[id];
  }
  delete require.cache[
    require.resolve(path.resolve(__dirname, "..", "src", "shared", "lib", "program-scope.js"))
  ];
  return require(importServicePath);
}

test("an unplaced course is not filed into an arbitrary program", async () => {
  const stub = makeStub();

  await withStub(stub, async () => {
    const { createImportedDraftFromContents } = freshImportService();

    let error = null;
    try {
      await createImportedDraftFromContents({
        templateId: "template-1",
        courseId: "course-1",
        contents: { courseTitle: "Intro" },
        user: CHAIR,
      });
    } catch (err) {
      error = err;
    }

    assert.equal(error?.status, 400);
    assert.match(error.message, /Select the program it belongs to\./);
    assert.equal(stub.calls.placementCreates.length, 0, "no placement may be invented");
    assert.equal(stub.calls.programFirstLooks.length, 0, "no program is guessed");
    assert.equal(stub.calls.guardLookups.length, 0, "the request stops before drafting");
  });
});

test("a course already seated somewhere still resolves its own program", async () => {
  const stub = makeStub({ placement: { programId: "bsit" } });

  await withStub(stub, async () => {
    const { createImportedDraftFromContents } = freshImportService();

    // The placement lookup succeeds, so the run continues to the authoring
    // guard, which is the first step that needs a placement. Asking for the
    // seated one proves the resolved value was carried forward.
    let error = null;
    try {
      await createImportedDraftFromContents({
        templateId: "template-1",
        courseId: "course-1",
        contents: { courseTitle: "Intro" },
        user: CHAIR,
      });
    } catch (err) {
      error = err;
    }

    assert.doesNotMatch(error?.message ?? "", /Select the program it belongs to\./);
    assert.deepEqual(stub.calls.guardLookups, [
      { programId: "bsit", courseId: "course-1" },
    ]);
    assert.equal(stub.calls.programFirstLooks.length, 0);
    assert.equal(stub.calls.placementCreates.length, 0);
  });
});
