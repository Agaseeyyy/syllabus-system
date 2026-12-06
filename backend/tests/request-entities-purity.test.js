// Node's built-in test module, not a global: the child process below runs this
// same file with a sentinel env var and only reports the require-cache result.
const test = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const path = require("node:path");

// The request-entity resolver is a pure decision layer: it must never pull the
// Prisma client (or its driver) into a process that only wants to resolve an
// entity. Loading the templates barrel used to do exactly that, because it
// re-exports template.service and the DB singleton.
const RESOLVER = require.resolve("../src/modules/ai/generation/request-entities");

const DB_MODULE_MARKERS = [
  `${path.sep}shared${path.sep}lib${path.sep}db${path.sep}`,
  `${path.sep}generated${path.sep}prisma${path.sep}`,
  `@prisma${path.sep}adapter-pg`,
  `${path.sep}pg${path.sep}lib${path.sep}`,
];

function dbModules() {
  return Object.keys(require.cache).filter(file =>
    DB_MODULE_MARKERS.some(marker => file.includes(marker)));
}

if (process.env.PURITY_CHILD === "1") {
  require(RESOLVER);
  process.stdout.write(JSON.stringify(dbModules()));
} else {
  test("requiring the request-entity resolver loads no DB or Prisma modules", () => {
    const env = { ...process.env, PURITY_CHILD: "1" };
    // No database configuration is available to the child at all.
    delete env.DATABASE_URL;
    const output = execFileSync(process.execPath, [__filename], {
      env,
      encoding: "utf8",
    });
    const loaded = JSON.parse(output.trim().split("\n").at(-1));
    assert.deepEqual(loaded, [], `DB modules loaded by the resolver: ${loaded.join(", ")}`);
  });

  test("the resolver still answers a typed entity in the DB-free process", () => {
    const structure = {
      variables: [],
      loops: [{
        name: "course_outcomes",
        label: "Course Outcomes",
        aiConfig: { enabled: true },
        semantic: { confirmed: true, role: "course_outcomes" },
        fields: [
          { name: "course_outcome", label: "Course Outcomes", binding: "course_outcomes",
            valueSource: "user", semantic: { confirmed: true, role: "course_outcome" } },
          { name: "course_indicator", label: "Course Indicators", binding: "outcome_indicator",
            valueSource: "user", semantic: { confirmed: true, role: "outcome_indicator" } },
        ],
      }],
    };
    const { resolveRequestEntities } = require(RESOLVER);
    const verdict = resolveRequestEntities({
      raw: { namedEntities: [{ phrase: "course outcome 1", kind: "course_outcome", ordinal: 1, metadataField: null }], targets: [] },
      structure,
      currentContents: { course_outcomes: [{ course_outcome: "CO1", course_indicator: "CI1" }] },
    });
    assert.equal(verdict.verdict, "ok");
    assert.equal(verdict.section, "course_outcomes");
    assert.deepEqual(dbModules(), []);
  });
}
