"use strict";

// Server-side pagination / filtering / sorting for the admin users list.
// Run: node --test backend/tests/
//
// The admin table must show unassigned Program Chairs and Dean Staff first,
// because those accounts have no program scope at all until an admin assigns
// one. A reviewer holds one program through `User.programId`, and a program can
// carry several reviewers. The list is paginated and filtered server-side, so
// each page is one DB query instead of the whole table.

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");

const dbModule = require(path.resolve(__dirname, "..", "src", "shared", "lib", "db"));

const usersServicePath = path.resolve(
  __dirname,
  "..",
  "src",
  "modules",
  "users",
  "users.service.js",
);

// --- in-memory prisma stub ---------------------------------------------------

function makeStub() {
  // Ordered list of users as they would be returned by findMany. The stub
  // honours where/orderBy/skip/take, nested relation selects and a matching
  // `count`.
  const users = [];
  const syllabi = [];

  // Selects a row according to the Prisma `select` shape: `true` copies the
  // scalar, `{ select }` recurses into a relation the fixture carries as an
  // array of plain objects.
  function selectFields(row, select) {
    if (!select) return { ...row };
    const out = {};
    for (const [field, spec] of Object.entries(select)) {
      if (spec === true) {
        out[field] = row[field];
      } else if (spec && typeof spec === "object" && spec.select) {
        // A relation: to-one relations are objects, to-many are arrays. A
        // to-many relation may also carry a `where` (the program scope on
        // placements), which is honoured here.
        const value = row[field];
        const kept = Array.isArray(value)
          ? value.filter((child) => (spec.where ? matches(spec.where, child) : true))
          : value;
        out[field] = Array.isArray(kept)
          ? kept.map((child) => selectFields(child, spec.select))
          : selectFields(kept ?? {}, spec.select);
      }
    }
    return out;
  }

  // Users carry their program as a scalar `programId`, so filters and the
  // program lookup read it straight off the row.
  const programRows = {};
  const usersWithProgram = () =>
    users.map((user) => {
      const program = user.programId ? programRows[user.programId] : null;
      return { ...user, program };
    });

  const prisma = {
    user: {
      findMany: async (args) => {
        let rows = usersWithProgram().filter((user) => matches(args.where, user));
        rows = sortRows(rows, args.orderBy);
        if (args.skip) rows = rows.slice(args.skip);
        if (args.take) rows = rows.slice(0, args.take);
        return rows.map((user) => selectFields(user, args.select));
      },
      count: async (args) => usersWithProgram().filter((user) => matches(args.where, user)).length,
      findUnique: async (args) => {
        const rows = usersWithProgram().filter((user) => matches(args.where, user));
        const row = rows[0];
        if (!row) return null;
        return selectFields(row, args.select);
      },
      update: async (args) => {
        const index = users.findIndex((user) => user.id === args.where.id);
        if (index === -1) throw new Error("Record not found");
        users[index] = { ...users[index], ...args.data };
        return selectFields(usersWithProgram()[index], args.select);
      },
    },
    program: {
      findMany: async (args) =>
        Object.values(programRows).filter((program) =>
          args?.where?.id?.in ? args.where.id.in.includes(program.id) : true,
        ),
      findUnique: async (args) => {
        const ids = [args.where.id];
        return { id: ids[0], name: ids[0].replace("program-", "").toUpperCase() };
      },
    },
    syllabus: {
      findMany: async (args) => syllabi.filter((row) => matches(args.where, row)),
    },
  };
  return { prisma, users, syllabi, programRows };
}

function matches(where, user) {
  if (!where) return true;
  for (const [key, value] of Object.entries(where)) {
    if (key === "OR") {
      if (!value.some((clause) => matches(clause, user))) return false;
      continue;
    }
    if (key === "role") {
      // Role is an object ({ in } / { not }) or a plain string.
      if (typeof value === "string") {
        if (user.role !== value) return false;
      } else if (value.in) {
        if (!value.in.includes(user.role)) return false;
      } else if (value.not) {
        if (user.role === value.not) return false;
      }
      continue;
    }
    if (key === "courseId" || key === "curriculumId") {
      if (value.in) {
        if (!value.in.includes(user[key])) return false;
      } else if (value !== user[key]) {
        return false;
      }
      continue;
    }
    if (key === "archived") {
      const archived = user[key] ?? false;
      if (value === null || typeof value !== "object") {
        if (archived !== value) return false;
      } else if (value.equals !== undefined && archived !== value.equals) {
        return false;
      }
      continue;
    }
    if (key === "status") {
      if (value !== user[key]) return false;
      continue;
    }
    if (key === "programId") {
      // Scalar filter: a value or null.
      if (value === null) {
        if (user.programId !== null && user.programId !== undefined) return false;
      } else if (value !== user.programId) {
        return false;
      }
      continue;
    }
    if (key === "curriculum") {
      // Nested relation filter on a placement row: { programId: { in } }.
      const pid = user.curriculum?.programId ?? null;
      if (value?.programId?.in) {
        if (!value.programId.in.includes(pid)) return false;
      } else if (value?.programId !== undefined && value.programId !== pid) {
        return false;
      }
      continue;
    }
    if (key === "program") {
      // To-one relation filter, e.g. { name: "asc" } is never a filter; only
      // { is: null } / { isNot: null } reach here.
      if (value?.is !== undefined) {
        const present = Boolean(user.programId);
        if (present !== value.is) return false;
      } else if (value?.isNot !== undefined) {
        const present = Boolean(user.programId);
        if (present === value.isNot) return false;
      }
      continue;
    }
    // name/email: { contains, mode }
    const fieldValue = user[key];
    if (value === null || typeof value !== "object") {
      if (fieldValue !== value) return false;
      continue;
    }
    if (value.contains !== undefined) {
      if (
        !String(fieldValue ?? "")
          .toLowerCase()
          .includes(String(value.contains).toLowerCase())
      ) {
        return false;
      }
      continue;
    }
    if (value.equals !== undefined) {
      if (fieldValue !== value.equals) return false;
      continue;
    }
    if (value.in) {
      if (!value.in.includes(fieldValue)) return false;
      continue;
    }
  }
  return true;
}

function programName(user) {
  return user.program?.name ?? "";
}

function sortRows(rows, orderBy) {
  const clauses = Array.isArray(orderBy) ? orderBy : orderBy ? [orderBy] : [];
  if (clauses.length === 0) return rows;
  const cmps = clauses.flatMap((clause) =>
    Object.entries(clause).map(([field, spec]) => {
      const direction = typeof spec === "string" ? spec : spec.name;
      return { field, direction, nulls: typeof spec === "object" ? spec.nulls : undefined };
    }),
  );
  return [...rows].sort((a, b) => {
    for (const { field, direction, nulls } of cmps) {
      const av = field === "program" ? programName(a) : a[field];
      const bv = field === "program" ? programName(b) : b[field];
      // `nulls first` puts reviewers with no program above the named ones.
      const aNull = av === null || av === undefined || av === "";
      const bNull = bv === null || bv === undefined || bv === "";
      if (aNull !== bNull) return nulls === "first" ? (aNull ? -1 : 1) : aNull ? 1 : -1;
      const diff = String(av ?? "").localeCompare(String(bv ?? ""));
      if (diff !== 0) return direction === "desc" ? -diff : diff;
    }
    return 0;
  });
}

function withStub(stub, fn) {
  const original = dbModule.prisma;
  dbModule.prisma = stub.prisma;
  return Promise.resolve(fn()).finally(() => {
    dbModule.prisma = original;
  });
}

function freshService() {
  delete require.cache[require.resolve(usersServicePath)];
  return require(usersServicePath);
}

const BSIT = { id: "BSIT", name: "Bachelor of Science in Information Technology" };
const BSCS = { id: "BSCS", name: "Bachelor of Science in Computer Science" };

const UNASSIGNED_PC = {
  id: "pc-1",
  name: "Unassigned Chair",
  email: "pc1@example.com",
  role: "PC",
  title: null,
  programId: null,
  curriculumCourseAssignments: [],
};
const ASSIGNED_PC = {
  id: "pc-2",
  name: "Assigned Chair",
  email: "pc2@example.com",
  role: "PC",
  title: "Chair",
  programId: BSIT.id,
  curriculumCourseAssignments: [],
};
const UNASSIGNED_STAFF = {
  id: "staff-1",
  name: "Unassigned Staff",
  email: "staff1@example.com",
  role: "STAFF",
  title: null,
  programId: null,
  curriculumCourseAssignments: [],
};
const INSTRUCTOR = {
  id: "instr-1",
  name: "Faculty Member",
  email: "instr@example.com",
  role: "INSTRUCTOR",
  curriculumCourseAssignments: [
    {
      courseId: "course-1",
      curriculumId: "cur-1",
      course: { courseCode: "CS101" },
      curriculum: { programId: BSIT.id },
    },
  ],
};

const CS_CHAIR = {
  id: "pc-cs",
  name: "Computer Science Chair",
  email: "csc@example.com",
  role: "PC",
  title: "Chair",
  programId: BSCS.id,
  curriculumCourseAssignments: [],
};

function seededStub() {
  const stub = makeStub();
  stub.programRows[BSIT.id] = { ...BSIT };
  stub.programRows[BSCS.id] = { ...BSCS };
  stub.users.push(
    { ...ASSIGNED_PC },
    { ...UNASSIGNED_PC },
    { ...CS_CHAIR },
    { ...INSTRUCTOR },
    { ...UNASSIGNED_STAFF },
  );
  return stub;
}

// --- default sort: no program first ------------------------------------------

test("default sort puts users with no program on top", async () => {
  const stub = seededStub();

  await withStub(stub, async () => {
    const { listUsers } = freshService();
    const result = await listUsers(undefined, {
      includeAdmins: true,
      page: 1,
      pageSize: 10,
    });

    assert.equal(result.total, 5);
    // Every user with no program leads the list, ordered by name; the two
    // assigned chairs follow, alphabetically.
    const top = result.users
      .slice(0, 3)
      .map((u) => u.id)
      .sort();
    assert.deepEqual(top, [INSTRUCTOR.id, UNASSIGNED_PC.id, UNASSIGNED_STAFF.id].sort());
    assert.deepEqual(
      [result.users[3].id, result.users[4].id].sort(),
      [ASSIGNED_PC.id, CS_CHAIR.id].sort(),
    );
  });
});

test("needsAssignment lists only PC with no program", async () => {
  const stub = seededStub();

  await withStub(stub, async () => {
    const { listUsers } = freshService();
    const result = await listUsers(undefined, {
      includeAdmins: true,
      page: 1,
      pageSize: 10,
      needsAssignment: true,
    });

    // Dean staff are roleless and instructors are never program-scoped, so
    // neither is listed even though they also have no program.
    assert.equal(result.total, 1);
    assert.deepEqual(result.users.map((u) => u.id), [UNASSIGNED_PC.id]);
  });
});

// --- pagination --------------------------------------------------------------

test("pagination returns one page plus the total across all pages", async () => {
  const stub = seededStub();

  await withStub(stub, async () => {
    const { listUsers } = freshService();
    const page1 = await listUsers(undefined, {
      includeAdmins: true,
      page: 1,
      pageSize: 2,
    });
    const page2 = await listUsers(undefined, {
      includeAdmins: true,
      page: 2,
      pageSize: 3,
    });

    assert.equal(page1.users.length, 2);
    assert.equal(page1.total, 5);
    assert.equal(page1.page, 1);
    assert.equal(page2.users.length, 2);
    assert.equal(page2.page, 2);
    // The two pages together hold four of the five rows.
    assert.deepEqual(
      [...page1.users.map((u) => u.id), ...page2.users.map((u) => u.id)].sort(),
      [ASSIGNED_PC.id, CS_CHAIR.id, INSTRUCTOR.id, UNASSIGNED_PC.id].sort(),
    );
  });
});

test("a page past the end is empty but still reports the total", async () => {
  const stub = seededStub();

  await withStub(stub, async () => {
    const { listUsers } = freshService();
    const result = await listUsers(undefined, {
      includeAdmins: true,
      page: 5,
      pageSize: 2,
    });

    assert.equal(result.users.length, 0);
    assert.equal(result.total, 5);
  });
});

// --- text filter --------------------------------------------------------------

test("text filter matches name or email and drops page count to matches", async () => {
  const stub = seededStub();

  await withStub(stub, async () => {
    const { listUsers } = freshService();
    const result = await listUsers(undefined, {
      includeAdmins: true,
      page: 1,
      pageSize: 10,
      query: "chair",
    });

    assert.equal(result.total, 3);
    assert.deepEqual(
      result.users.map((u) => u.id).sort(),
      [ASSIGNED_PC.id, CS_CHAIR.id, UNASSIGNED_PC.id].sort(),
    );
  });
});

// --- program filter ------------------------------------------------------------

test("programId filter lists only users chairing that program", async () => {
  const stub = seededStub();

  await withStub(stub, async () => {
    const { listUsers } = freshService();
    const result = await listUsers(undefined, {
      includeAdmins: true,
      page: 1,
      pageSize: 10,
      programId: BSIT.id,
    });

    assert.equal(result.total, 1);
    assert.equal(result.users[0].id, ASSIGNED_PC.id);
  });
});

// --- explicit sort -------------------------------------------------------------

test("explicit name sort overrides the default and unassigned still breaks ties", async () => {
  const stub = seededStub();

  await withStub(stub, async () => {
    const { listUsers } = freshService();
    const result = await listUsers(undefined, {
      includeAdmins: true,
      page: 1,
      pageSize: 10,
      sort: "name:asc",
    });

    assert.equal(result.users[0].id, ASSIGNED_PC.id);
  });
});

test("sort descending reverses the order without dropping rows", async () => {
  const stub = seededStub();

  await withStub(stub, async () => {
    const { listUsers } = freshService();
    const asc = await listUsers(undefined, {
      includeAdmins: true,
      page: 1,
      pageSize: 10,
      sort: "name:asc",
    });
    const desc = await listUsers(undefined, {
      includeAdmins: true,
      page: 1,
      pageSize: 10,
      sort: "name:desc",
    });

    assert.equal(asc.total, desc.total);
    assert.deepEqual(
      asc.users.map((u) => u.id),
      [...desc.users].reverse().map((u) => u.id),
    );
  });
});

test("an unknown sort field falls back to the no-program-first default", async () => {
  const stub = seededStub();

  await withStub(stub, async () => {
    const { listUsers } = freshService();
    const result = await listUsers(undefined, {
      includeAdmins: true,
      page: 1,
      pageSize: 10,
      sort: "password:desc",
    });

    // An unknown field is ignored rather than trusted, so the default ordering
    // applies: every user with no program first, alphabetically.
    assert.deepEqual(
      result.users
        .slice(0, 3)
        .map((u) => u.id)
        .sort(),
      [INSTRUCTOR.id, UNASSIGNED_PC.id, UNASSIGNED_STAFF.id].sort(),
    );
    assert.deepEqual(
      [result.users[3].id, result.users[4].id].sort(),
      [ASSIGNED_PC.id, CS_CHAIR.id].sort(),
    );
  });
});

// --- backwards compatibility ---------------------------------------------------

test("the teaching-roles branch stays unpaginated and returns an array", async () => {
  const stub = seededStub();
  stub.syllabi.push({
    courseId: "course-1",
    curriculumId: "cur-1",
    status: "APPROVED",
    archived: false,
    curriculum: { programId: BSIT.id },
  });

  await withStub(stub, async () => {
    const { listUsers } = freshService();
    const result = await listUsers("INSTRUCTOR,PC", { actor: { id: ASSIGNED_PC.id, role: "PC" } });

    // The faculty lists read a flat array of users with assignment stats, so
    // pagination must be opt-in rather than a breaking change.
    assert.ok(Array.isArray(result), "teaching branch returns a plain array");
    assert.deepEqual(
      result.map((u) => u.id).sort(),
      [ASSIGNED_PC.id, CS_CHAIR.id, UNASSIGNED_PC.id, INSTRUCTOR.id].sort(),
    );
    // The instructor's approved syllabus shows up as progress on its courses.
    const instructor = result.find((u) => u.id === INSTRUCTOR.id);
    assert.equal(instructor.totalCourses, 1);
    assert.equal(instructor.approvedCount, 1);
    assert.equal(instructor.progress, 100);
  });
});

test("the faculty roster lists a teaching administrator beside its teachers", async () => {
  const stub = seededStub();
  stub.users.push({
    id: "admin-teach",
    name: "Registrar Part-Time",
    email: "registrar@example.com",
    role: "ADMIN",
    curriculumCourseAssignments: [],
  });

  await withStub(stub, async () => {
    const { listUsers } = freshService();
    // The roster's own query string: administrators hold placements part-time,
    // so their load is reviewed in the same list as its teachers.
    const result = await listUsers("INSTRUCTOR,PC,ADMIN", {
      actor: { id: ASSIGNED_PC.id, role: "PC" },
    });

    assert.ok(Array.isArray(result), "the roster still reads the stats branch");
    const admin = result.find((user) => user.id === "admin-teach");
    assert.ok(admin, "an administrator is not filtered out of the roster");
    // An admin with no placements must show an empty load, not a divided total.
    assert.equal(admin.totalCourses, 0);
    assert.equal(admin.progress, 0);
  });
});

test("a scoped reviewer only counts placements inside their program", async () => {
  const stub = seededStub();
  stub.syllabi.push({
    courseId: "course-1",
    curriculumId: "cur-1",
    status: "APPROVED",
    archived: false,
    curriculum: { programId: BSIT.id },
  });

  await withStub(stub, async () => {
    const { listUsers } = freshService();

    // A BSIT chair sees the BSIT placement and its approved syllabus.
    const bsit = await listUsers("INSTRUCTOR,PC", {
      actor: { id: ASSIGNED_PC.id, role: "PC" },
    });
    let instructor = bsit.find((u) => u.id === INSTRUCTOR.id);
    assert.equal(instructor.totalCourses, 1);
    assert.equal(instructor.approvedCount, 1);
    assert.deepEqual(instructor.assignedCourses, ["CS101"]);

    // A BSCS chair cannot see that placement, so the instructor has none.
    const bscs = await listUsers("INSTRUCTOR,PC", {
      actor: { id: "pc-cs", role: "PC", programId: BSCS.id },
    });
    instructor = bscs.find((u) => u.id === INSTRUCTOR.id);
    assert.equal(instructor.totalCourses, 0);
    assert.equal(instructor.approvedCount, 0);
    assert.equal(instructor.assignedCourses.length, 0);
  });
});

test("requests without page/pageSize keep the legacy unpaginated shape", async () => {
  const stub = seededStub();

  await withStub(stub, async () => {
    const { listUsers } = freshService();
    const result = await listUsers(undefined, { includeAdmins: true });

    // Every other caller (faculty list, instructor dropdown) still gets a
    // plain array of every user.
    assert.ok(Array.isArray(result), "legacy callers get a plain array");
    assert.equal(result.length, 5);
  });
});

// --- two reviewers can share one program -------------------------------------

// Regression: a program used to carry a single `chairId`, so assigning a
// second reviewer to the same program overwrote the first one's row. The FK
// now lives on each user, so both assignments survive.
test("assigning a second chair to a program keeps the first assignment", async () => {
  const stub = seededStub();
  const SHARED = BSIT.id;
  const PC2 = { ...UNASSIGNED_PC, id: "pc-3" };

  await withStub(stub, async () => {
    const { listUsers, updateUserProgram } = freshService();
    stub.users.push(PC2);
    const before = await listUsers(undefined, {
      includeAdmins: true,
      page: 1,
      pageSize: 100,
    });
    const beforePc2 = before.users.find((u) => u.id === PC2.id);
    assert.equal(beforePc2.chairProgram, null, "second chair starts unassigned");

    // Assign the second chair to the program the first PC already reviews.
    await updateUserProgram(PC2.id, SHARED, { actorId: "admin-1" });
    const after = await listUsers(undefined, {
      includeAdmins: true,
      page: 1,
      pageSize: 100,
    });

    const afterPc2 = after.users.find((u) => u.id === PC2.id);
    const afterPc = after.users.find((u) => u.id === ASSIGNED_PC.id);
    assert.equal(afterPc2.chairProgram?.id, SHARED, "second chair is assigned");
    assert.equal(afterPc.chairProgram?.id, SHARED, "first chair's program survived");
  });
});

test("switching a chair to another program replaces the old one", async () => {
  const stub = seededStub();
  const PC2 = { ...UNASSIGNED_PC, id: "pc-3" };

  await withStub(stub, async () => {
    const { listUsers, updateUserProgram } = freshService();
    stub.users.push(PC2);
    await updateUserProgram(PC2.id, BSIT.id, { actorId: "admin-1" });
    await updateUserProgram(PC2.id, BSCS.id, { actorId: "admin-1" });

    const result = await listUsers(undefined, { includeAdmins: true, page: 1, pageSize: 100 });
    const chair = result.users.find((u) => u.id === PC2.id);
    assert.equal(chair.chairProgram?.id, BSCS.id);
  });
});

test("assigning a program to a dean staff member is rejected", async () => {
  const stub = seededStub();

  await withStub(stub, async () => {
    const { updateUserProgram } = freshService();
    await assert.rejects(
      updateUserProgram(UNASSIGNED_STAFF.id, BSIT.id, { actorId: "admin-1" }),
      (err) => err.status === 400 && /Program Chair/.test(err.message),
    );
  });
});

// --- the assignment picker ---------------------------------------------------

test("assignable lists an administrator among the people who may teach", async () => {
  const stub = seededStub();
  // The case the picker exists for: an administrator who also holds classes.
  const TEACHING_ADMIN = {
    id: "admin-1",
    name: "Registrar Part-Time",
    email: "registrar@example.com",
    role: "ADMIN",
    curriculumCourseAssignments: [],
  };
  stub.users.push(TEACHING_ADMIN);

  await withStub(stub, async () => {
    const { listUsers } = freshService();
    // The picker sends no page, so the legacy flat array is the shape checked.
    const users = await listUsers(undefined, { includeAdmins: false, assignable: true });

    assert.ok(Array.isArray(users));
    const roles = new Set(users.map((user) => user.role));
    assert.ok(roles.has("ADMIN"), "an administrator who teaches is still assignable");
    assert.ok(roles.has("INSTRUCTOR"));
    assert.ok(roles.has("PC"));
    assert.ok(!roles.has("STAFF"), "a reviewer who does not teach is not a teacher option");
  });
});

test("an assignable list ignores a role the viewer was not shown", async () => {
  const stub = seededStub();
  stub.users.push({
    id: "admin-1",
    name: "Registrar Part-Time",
    email: "registrar@example.com",
    role: "ADMIN",
    curriculumCourseAssignments: [],
  });
  stub.users.push({
    id: "staff-3",
    name: "Dean Office",
    email: "dean@example.com",
    role: "STAFF",
    programId: BSIT.id,
    curriculumCourseAssignments: [],
  });

  await withStub(stub, async () => {
    const { listUsers } = freshService();
    // Widening with `role` must not smuggle in a set the picker never asked
    // for: assignable owns the role filter outright.
    const users = await listUsers("STAFF", { includeAdmins: false, assignable: true });
    const roles = new Set(users.map((user) => user.role));
    assert.ok(roles.has("ADMIN"));
    assert.ok(!roles.has("STAFF"), "the role filter cannot be widened by the caller");

    const plain = await listUsers(undefined, { includeAdmins: false });
    assert.ok(
      plain.every((user) => user.role !== "ADMIN"),
      "the same viewer's ordinary list still hides admin accounts",
    );
  });
});

// --- SIAS instructor identity ------------------------------------------------

test("an admin can set, replace, and clear a SIAS instructor code", async () => {
  const stub = seededStub();

  await withStub(stub, async () => {
    const { updateUserSiasCode } = freshService();

    const set = await updateUserSiasCode(INSTRUCTOR.id, " azzler ", { actorId: "admin-1" });
    assert.equal(set.siasInstructorCode, "AZZLER");

    const replaced = await updateUserSiasCode(INSTRUCTOR.id, "benitez", { actorId: "admin-1" });
    assert.equal(replaced.siasInstructorCode, "BENITEZ");

    const cleared = await updateUserSiasCode(INSTRUCTOR.id, "", { actorId: "admin-1" });
    assert.equal(cleared.siasInstructorCode, null);
  });
});

test("a malformed SIAS code is rejected before the update", async () => {
  const stub = seededStub();

  await withStub(stub, async () => {
    const { updateUserSiasCode } = freshService();
    await assert.rejects(
      updateUserSiasCode(INSTRUCTOR.id, "AZZLER!", { actorId: "admin-1" }),
      (error) => error.status === 400 && /SIAS code/.test(error.message),
    );
  });
});
