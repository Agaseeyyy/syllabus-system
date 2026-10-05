"use strict";

// Assignment requests (Feature C): the join/invite flow.
// Run: node --test tests/assignment-requests.test.js
//
// The invariants this suite guards, one per rule the plan locks down:
//
// 1. Kind is derived, never trusted. A request whose only target is the caller
//    is a SELF_JOIN; anything else is ADD_INSTRUCTOR. The caller cannot send a
//    kind, so the shape alone decides who is asked to approve.
// 2. A free seat is taken directly. A self-join onto an unclaimed placement
//    connects the caller now (directJoined) and files no request; the moment the
//    roster is non-empty the join needs the existing teachers' approval.
// 3. Recipients differ by kind. A self-join lands on the roster teachers; an
//    invite lands on the program's chairs. The service returns the ids, the
//    controller dispatches.
// 4. First-wins decisions. approve/reject/cancel flip a guarded
//    `{id, status: PENDING}` update; the loser gets resolved:false and notifies
//    nobody. A target already on the roster still resolves but skips the connect.
// 5. Self-dealing is refused. The requester may never approve their own request,
//    and only the requester may cancel it.
// 6. A teacher cannot rewrite a roster. assignInstructors is add-only for an
//    instructor: adding a colleague while not on the roster is a 403 pointing at
//    the request flow, while a chair/admin keep the plain replace semantics.
//
// Stubs follow course-approval.test.js: `dbModule.prisma` is swapped and both
// services (which destructured `prisma` at require time, and the sync helper the
// request service imports from courses.service) are re-required fresh.

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");

const dbModule = require(path.resolve(__dirname, "..", "src", "shared", "lib", "db"));
const { ROLES } = require(path.resolve(__dirname, "..", "src", "shared", "constants", "roles"));

const BSIT = "program-bsit";
const CURRICULUM = "curr-1";
const COURSE = "course-1";

const SELF = { id: "teacher-1", role: ROLES.INSTRUCTOR };
const COLLEAGUE = { id: "teacher-2", role: ROLES.INSTRUCTOR };
const OTHER_TEACHER = { id: "teacher-3", role: ROLES.INSTRUCTOR };
const ADMIN = { id: "admin-1", role: ROLES.ADMIN };
const CHAIR = { id: "pc-bsit", role: ROLES.PC };

const AR_SERVICE = ["src", "modules", "courses", "assignment-requests.service.js"];
const COURSES_SERVICE = ["src", "modules", "courses", "courses.service.js"];
const PROGRAM_SCOPE = ["src", "shared", "lib", "program-scope.js"];

function placement({ instructorIds = [], programId = BSIT, name = "BSIT Core" } = {}) {
  return {
    id: "placement-1",
    curriculumId: CURRICULUM,
    courseId: COURSE,
    semester: "1st Semester",
    instructors: instructorIds.map((id) => ({ id, name: id, email: `${id}@x.test` })),
    course: { id: COURSE, courseCode: "CS-101", title: "Intro to CS" },
    curriculum: { id: CURRICULUM, name, programId },
  };
}

function requestRow(overrides = {}) {
  return {
    id: "req-1",
    status: "PENDING",
    kind: "SELF_JOIN",
    requesterId: SELF.id,
    targetId: SELF.id,
    requester: { id: SELF.id, name: "Self", email: "self@x.test" },
    target: { id: SELF.id, name: "Self", email: "self@x.test" },
    placement: placement({ instructorIds: [OTHER_TEACHER.id] }),
    ...overrides,
  };
}

function makeStub({
  placementRow = null,
  assignableIds = [SELF.id, COLLEAGUE.id, OTHER_TEACHER.id],
  chairRows = [{ id: CHAIR.id }],
  chairProgramId = BSIT,
  existingPendingRows = [],
  listRows = [],
  requestFindUnique = [],
  updateManyCount = 1,
  syllabusRows = [],
} = {}) {
  const calls = {
    placementUpdates: [],
    placementFindUnique: [],
    requestCreates: [],
    requestUpdateManies: [],
    requestFindManies: [],
    userFindManies: [],
    syllabusUpdates: [],
  };
  const findUniqueQueue = [...requestFindUnique];

  const prisma = {
    $transaction: async (cb) => cb(prisma),
    user: {
      findMany: async (args) => {
        calls.userFindManies.push(args);
        const where = args.where || {};
        // programChairIds queries on `{ role: PC, programId }`.
        if (where.role === ROLES.PC) return chairRows;
        // assignment-target validation queries on `{ id: { in }, role: { in } }`.
        // Only ids the caller declared assignable come back.
        const wanted = where.id?.in || [];
        return wanted.filter((id) => assignableIds.includes(id)).map((id) => ({ id }));
      },
      findUnique: async () => ({ programId: chairProgramId }),
    },
    curriculumCourse: {
      findUnique: async (args) => {
        calls.placementFindUnique.push(args);
        return placementRow;
      },
      update: async (args) => {
        calls.placementUpdates.push(args);
        return placementRow;
      },
    },
    courseAssignmentRequest: {
      findMany: async (args) => {
        calls.requestFindManies.push(args);
        // The create-flow duplicate guard queries by targetId; the list does not.
        if (args?.where?.targetId) return existingPendingRows;
        return listRows;
      },
      create: async (args) => {
        calls.requestCreates.push(args);
        return requestRow({ ...args.data });
      },
      findUnique: async () => findUniqueQueue.shift() ?? null,
      updateMany: async (args) => {
        calls.requestUpdateManies.push(args);
        return { count: updateManyCount };
      },
    },
    syllabus: {
      findMany: async () => syllabusRows,
      update: async (args) => {
        calls.syllabusUpdates.push(args);
        return { id: args.where.id };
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

function drop(relativeParts) {
  const target = path.resolve(__dirname, "..", ...relativeParts);
  delete require.cache[require.resolve(target)];
}

// Re-require the request service with a fresh courses.service so the imported
// sync helper binds the stub too.
function freshAR() {
  drop(PROGRAM_SCOPE);
  drop(COURSES_SERVICE);
  drop(AR_SERVICE);
  return require(path.resolve(__dirname, "..", ...AR_SERVICE));
}

function freshCourses() {
  drop(PROGRAM_SCOPE);
  drop(COURSES_SERVICE);
  return require(path.resolve(__dirname, "..", ...COURSES_SERVICE));
}

// --- create: kind derivation + the free-seat shortcut ------------------------------

test("a self-join onto an unclaimed placement seats the caller directly", async () => {
  const stub = makeStub({ placementRow: placement({ instructorIds: [] }) });

  await withStub(stub, async () => {
    const service = freshAR();
    const result = await service.createAssignmentRequest({
      courseId: COURSE,
      curriculumId: CURRICULUM,
      targetUserIds: [SELF.id],
      actor: SELF,
    });

    assert.equal(result.directJoined, true);
    assert.equal(result.kind, "SELF_JOIN");
    assert.equal(stub.calls.requestCreates.length, 0, "no request is filed for a free seat");

    const connect = stub.calls.placementUpdates[0];
    assert.deepEqual(connect.data.instructors.connect, { id: SELF.id });
    // The syllabi snapshot is synced with the new one-person roster.
    assert.equal(stub.calls.syllabusUpdates.length, 0, "no syllabus rows seeded, nothing to sync");
  });
});

test("a self-join onto an occupied placement files a request for the roster", async () => {
  const stub = makeStub({ placementRow: placement({ instructorIds: [OTHER_TEACHER.id] }) });

  await withStub(stub, async () => {
    const service = freshAR();
    const result = await service.createAssignmentRequest({
      courseId: COURSE,
      curriculumId: CURRICULUM,
      targetUserIds: [SELF.id],
      actor: SELF,
    });

    assert.equal(result.directJoined, false);
    assert.equal(result.kind, "SELF_JOIN");
    assert.equal(result.requests.length, 1);
    assert.deepEqual(
      result.recipients,
      [OTHER_TEACHER.id],
      "the teachers already on the seat decide a self-join",
    );
    assert.equal(stub.calls.requestCreates[0].data.kind, "SELF_JOIN");
  });
});

test("an invite of a colleague routes to the program's chairs", async () => {
  const stub = makeStub({ placementRow: placement({ instructorIds: [OTHER_TEACHER.id] }) });

  await withStub(stub, async () => {
    const service = freshAR();
    const result = await service.createAssignmentRequest({
      courseId: COURSE,
      curriculumId: CURRICULUM,
      // Caller is not on the roster and asks for someone else: an invite.
      targetUserIds: [COLLEAGUE.id],
      actor: SELF,
    });

    assert.equal(result.kind, "ADD_INSTRUCTOR");
    assert.deepEqual(result.recipients, [CHAIR.id], "chairs approve an invite");
    assert.equal(stub.calls.requestCreates[0].data.kind, "ADD_INSTRUCTOR");
  });
});

test("kind is derived from shape even when the caller mixes themselves in", async () => {
  const stub = makeStub({ placementRow: placement({ instructorIds: [OTHER_TEACHER.id] }) });

  await withStub(stub, async () => {
    const service = freshAR();
    const result = await service.createAssignmentRequest({
      courseId: COURSE,
      curriculumId: CURRICULUM,
      targetUserIds: [SELF.id, COLLEAGUE.id],
      actor: SELF,
    });

    assert.equal(
      result.kind,
      "ADD_INSTRUCTOR",
      "anyone other than the caller makes it an invite, never a self-join",
    );
    assert.equal(stub.calls.requestCreates.length, 2, "one request row per target");
  });
});

// --- create: validation + guards ---------------------------------------------------

test("creating a request is refused when the caller already teaches the seat", async () => {
  const stub = makeStub({ placementRow: placement({ instructorIds: [SELF.id] }) });

  await withStub(stub, async () => {
    const service = freshAR();
    await assert.rejects(
      () =>
        service.createAssignmentRequest({
          courseId: COURSE,
          curriculumId: CURRICULUM,
          targetUserIds: [SELF.id, COLLEAGUE.id],
          actor: SELF,
        }),
      (err) => err.status === 400,
    );
    assert.equal(stub.calls.requestCreates.length, 0);
  });
});

test("a pending request for the same seat is not stacked", async () => {
  const stub = makeStub({
    placementRow: placement({ instructorIds: [OTHER_TEACHER.id] }),
    existingPendingRows: [{ targetId: SELF.id }],
  });

  await withStub(stub, async () => {
    const service = freshAR();
    await assert.rejects(
      () =>
        service.createAssignmentRequest({
          courseId: COURSE,
          curriculumId: CURRICULUM,
          targetUserIds: [SELF.id],
          actor: SELF,
        }),
      (err) => err.status === 409,
    );
    assert.equal(stub.calls.requestCreates.length, 0);
  });
});

test("an unknown placement is a 404 and a bad target set is a 400", async () => {
  const missing = makeStub({ placementRow: null });
  await withStub(missing, async () => {
    const service = freshAR();
    await assert.rejects(
      () =>
        service.createAssignmentRequest({
          courseId: COURSE,
          curriculumId: CURRICULUM,
          targetUserIds: [SELF.id],
          actor: SELF,
        }),
      (err) => err.status === 404,
    );
  });

  const badTarget = makeStub({
    placementRow: placement({ instructorIds: [OTHER_TEACHER.id] }),
    assignableIds: [SELF.id],
  });
  await withStub(badTarget, async () => {
    const service = freshAR();
    await assert.rejects(
      () =>
        service.createAssignmentRequest({
          courseId: COURSE,
          curriculumId: CURRICULUM,
          // COLLEAGUE is not assignable in this stub.
          targetUserIds: [SELF.id, COLLEAGUE.id],
          actor: SELF,
        }),
      (err) => err.status === 400,
    );
  });
});

test("missing curriculumId or an empty target list is rejected before any query", async () => {
  const stub = makeStub();
  await withStub(stub, async () => {
    const service = freshAR();
    await assert.rejects(
      () => service.createAssignmentRequest({ courseId: COURSE, targetUserIds: [SELF.id], actor: SELF }),
      (err) => err.status === 400,
    );
    await assert.rejects(
      () =>
        service.createAssignmentRequest({ courseId: COURSE, curriculumId: CURRICULUM, targetUserIds: [], actor: SELF }),
      (err) => err.status === 400,
    );
    assert.equal(stub.calls.placementFindUnique.length, 0, "both guards run before the placement load");
  });
});

// --- the queue scope ---------------------------------------------------------------

test("scope=mine returns only the caller's open requests", async () => {
  const mine = [requestRow({ requesterId: SELF.id })];
  const stub = makeStub({ listRows: mine });

  await withStub(stub, async () => {
    const service = freshAR();
    const rows = await service.listAssignmentRequests({ actor: SELF, scope: "mine" });

    assert.equal(rows, mine);
    assert.deepEqual(stub.calls.requestFindManies[0].where, {
      requesterId: SELF.id,
      status: "PENDING",
    });
  });
});

test("scope=pending partitions by the caller's role", async () => {
  const asChair = makeStub();
  await withStub(asChair, async () => {
    const service = freshAR();
    await service.listAssignmentRequests({ actor: CHAIR, scope: "pending" });

    const where = asChair.calls.requestFindManies[0].where;
    assert.equal(where.status, "PENDING");
    assert.equal(where.OR[0].kind, "ADD_INSTRUCTOR", "a chair is offered invites");
  });

  const asTeacher = makeStub();
  await withStub(asTeacher, async () => {
    const service = freshAR();
    await service.listAssignmentRequests({ actor: SELF, scope: "pending" });

    const where = asTeacher.calls.requestFindManies[0].where;
    assert.equal(where.OR[0].kind, "SELF_JOIN", "a teacher is offered self-joins on their seats");
    assert.deepEqual(where.OR[0].placement, { instructors: { some: { id: SELF.id } } });
  });

  const asAdmin = makeStub();
  await withStub(asAdmin, async () => {
    const service = freshAR();
    await service.listAssignmentRequests({ actor: ADMIN, scope: "pending" });

    assert.deepEqual(asAdmin.calls.requestFindManies[0].where, { status: "PENDING" });
  });
});

// --- approve -----------------------------------------------------------------------

test("approve flips the guarded update, connects the target and syncs syllabi", async () => {
  const found = requestRow({
    kind: "ADD_INSTRUCTOR",
    requesterId: SELF.id,
    targetId: COLLEAGUE.id,
    placement: placement({ instructorIds: [OTHER_TEACHER.id] }),
  });
  const decided = { ...found, status: "APPROVED", resolvedById: CHAIR.id };
  const stub = makeStub({
    requestFindUnique: [found, decided],
    syllabusRows: [{ id: "syl-1" }],
  });

  await withStub(stub, async () => {
    const service = freshAR();
    const result = await service.approveRequest({ requestId: "req-1", actor: CHAIR });

    assert.equal(result.resolved, true);
    assert.equal(result.approved, true);
    const flip = stub.calls.requestUpdateManies[0];
    assert.deepEqual(flip.where, { id: "req-1", status: "PENDING" });
    assert.equal(flip.data.status, "APPROVED");

    const connect = stub.calls.placementUpdates[0];
    assert.deepEqual(connect.data.instructors.connect, { id: COLLEAGUE.id });

    // The syllabus snapshot carries the full roster plus the new teacher.
    const set = stub.calls.syllabusUpdates[0].data.instructors.set.map((r) => r.id);
    assert.deepEqual(set.sort(), [COLLEAGUE.id, OTHER_TEACHER.id].sort());
  });
});

test("a second approver's click flips nothing and connects nothing", async () => {
  const found = requestRow({
    kind: "ADD_INSTRUCTOR",
    requesterId: SELF.id,
    targetId: COLLEAGUE.id,
    placement: placement({ instructorIds: [OTHER_TEACHER.id] }),
  });
  const stub = makeStub({ requestFindUnique: [found], updateManyCount: 0 });

  await withStub(stub, async () => {
    const service = freshAR();
    const result = await service.approveRequest({ requestId: "req-1", actor: CHAIR });

    assert.equal(result.resolved, false);
    assert.equal(result.request, null);
    assert.equal(stub.calls.placementUpdates.length, 0, "the loser never touches the roster");
  });
});

test("approving a target already on the roster resolves without a redundant connect", async () => {
  const found = requestRow({
    kind: "SELF_JOIN",
    requesterId: SELF.id,
    targetId: SELF.id,
    // Both the requester (the target) and the approver sit on the seat.
    placement: placement({ instructorIds: [SELF.id, OTHER_TEACHER.id] }),
  });
  const decided = { ...found, status: "APPROVED", resolvedById: OTHER_TEACHER.id };
  const stub = makeStub({ requestFindUnique: [found, decided] });

  await withStub(stub, async () => {
    const service = freshAR();
    const result = await service.approveRequest({ requestId: "req-1", actor: OTHER_TEACHER });

    assert.equal(result.resolved, true);
    assert.equal(stub.calls.placementUpdates.length, 0, "already seated → skip connect");
  });
});

test("a requester cannot approve their own request", async () => {
  const found = requestRow({ requesterId: SELF.id, targetId: SELF.id });
  const stub = makeStub({ requestFindUnique: [found] });

  await withStub(stub, async () => {
    const service = freshAR();
    await assert.rejects(
      () => service.approveRequest({ requestId: "req-1", actor: SELF }),
      (err) => err.status === 403,
    );
    assert.equal(stub.calls.requestUpdateManies.length, 0);
  });
});

test("a self-join may be decided by a roster teacher but not by an unrelated one", async () => {
  const found = requestRow({
    kind: "SELF_JOIN",
    requesterId: SELF.id,
    targetId: SELF.id,
    placement: placement({ instructorIds: [OTHER_TEACHER.id] }),
  });
  const outsider = { id: "stranger", role: ROLES.INSTRUCTOR };
  const stub = makeStub({ requestFindUnique: [found, { ...found, status: "APPROVED" }] });

  await withStub(stub, async () => {
    const service = freshAR();
    await assert.rejects(
      () => service.approveRequest({ requestId: "req-1", actor: outsider }),
      (err) => err.status === 403,
    );
  });
});

// --- reject ------------------------------------------------------------------------

test("reject flips the guarded update and connects nothing", async () => {
  const found = requestRow({ kind: "ADD_INSTRUCTOR", requesterId: SELF.id, targetId: COLLEAGUE.id });
  const decided = { ...found, status: "REJECTED", resolvedById: CHAIR.id };
  const stub = makeStub({ requestFindUnique: [found, decided] });

  await withStub(stub, async () => {
    const service = freshAR();
    const result = await service.rejectRequest({ requestId: "req-1", actor: CHAIR });

    assert.equal(result.resolved, true);
    assert.equal(result.approved, false);
    assert.deepEqual(stub.calls.requestUpdateManies[0].data.status, "REJECTED");
    assert.equal(stub.calls.placementUpdates.length, 0);
  });
});

test("a second rejecter's click is a no-op", async () => {
  const found = requestRow({ kind: "ADD_INSTRUCTOR", requesterId: SELF.id, targetId: COLLEAGUE.id });
  const stub = makeStub({ requestFindUnique: [found], updateManyCount: 0 });

  await withStub(stub, async () => {
    const service = freshAR();
    const result = await service.rejectRequest({ requestId: "req-1", actor: CHAIR });

    assert.equal(result.resolved, false);
  });
});

// --- cancel ------------------------------------------------------------------------

test("cancel is requester-only and guarded on PENDING", async () => {
  const found = requestRow({ requesterId: SELF.id });
  const stub = makeStub({ requestFindUnique: [found, { ...found, status: "CANCELLED" }] });

  await withStub(stub, async () => {
    const service = freshAR();
    const result = await service.cancelRequest({ requestId: "req-1", actor: SELF });

    assert.equal(result.resolved, true);
    assert.deepEqual(stub.calls.requestUpdateManies[0].where, {
      id: "req-1",
      requesterId: SELF.id,
      status: "PENDING",
    });
  });

  const notMine = makeStub({ requestFindUnique: [found] });
  await withStub(notMine, async () => {
    const service = freshAR();
    await assert.rejects(
      () => service.cancelRequest({ requestId: "req-1", actor: OTHER_TEACHER }),
      (err) => err.status === 403,
    );
  });
});

// --- assignInstructors: the roster-rewrite lockout ---------------------------------

test("an instructor cannot add a colleague they are not seated with", async () => {
  const stub = makeStub({
    placementRow: placement({ instructorIds: [OTHER_TEACHER.id] }),
  });

  await withStub(stub, async () => {
    const service = freshCourses();
    await assert.rejects(
      () =>
        service.assignInstructors({
          courseId: COURSE,
          curriculumId: CURRICULUM,
          // SELF is not on the roster and tries to add COLLEAGUE.
          instructorIds: [OTHER_TEACHER.id, COLLEAGUE.id],
          actor: SELF,
        }),
      (err) => err.status === 403 && /Send a request instead/.test(err.message),
    );
  });
});

test("an instructor already on the roster may still add a colleague", async () => {
  const stub = makeStub({
    placementRow: placement({ instructorIds: [SELF.id] }),
    syllabusRows: [{ id: "syl-1" }],
  });

  await withStub(stub, async () => {
    const service = freshCourses();
    const result = await service.assignInstructors({
      courseId: COURSE,
      curriculumId: CURRICULUM,
      instructorIds: [SELF.id, COLLEAGUE.id],
      actor: SELF,
    });

    assert.deepEqual(result.addedInstructorIds, [COLLEAGUE.id], "add-only, never a replacement");
    const connect = stub.calls.placementUpdates[0];
    assert.deepEqual(connect.data.instructors.connect, [{ id: COLLEAGUE.id }]);
  });
});

test("a chair keeps the plain replace semantics", async () => {
  const stub = makeStub({
    placementRow: placement({ instructorIds: [OTHER_TEACHER.id] }),
    syllabusRows: [{ id: "syl-1" }],
  });

  await withStub(stub, async () => {
    const service = freshCourses();
    await service.assignInstructors({
      courseId: COURSE,
      curriculumId: CURRICULUM,
      instructorIds: [COLLEAGUE.id],
      actor: CHAIR,
    });

    const update = stub.calls.placementUpdates[0];
    assert.ok(update.data.instructors.set, "a chair replaces the roster");
    assert.deepEqual(update.data.instructors.set.map((r) => r.id), [COLLEAGUE.id]);
  });
});
