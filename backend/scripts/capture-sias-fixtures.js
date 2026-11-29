#!/usr/bin/env node
"use strict";

// Capture the SIAS response shapes once, so the mock server can replay them
// without touching the real API again. The output directory is gitignored and
// may contain staff names; do not commit it.

const fs = require("node:fs");
const path = require("node:path");

require("dotenv").config({
  path: path.resolve(__dirname, "../.env"),
  quiet: true,
});

const { SiasClient } = require("../src/modules/sias/client");

function parseArgs(argv) {
  const args = {
    out: path.resolve(__dirname, "../.sias-fixtures"),
    period: null,
    instructor: "PRIANES",
    department: process.env.SIAS_DEPARTMENT || "CCS",
    level: process.env.SIAS_LEVEL || "college",
    student: null,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = () => {
      const value = argv[i + 1];
      if (!value) throw new Error(`${arg} needs a value.`);
      i += 1;
      return value;
    };
    if (arg === "--out") args.out = path.resolve(next());
    else if (arg === "--period") args.period = next();
    else if (arg === "--instructor") args.instructor = next();
    else if (arg === "--department") args.department = next();
    else if (arg === "--level") args.level = next();
    else if (arg === "--student") args.student = next();
    else throw new Error(`Unknown argument: ${arg}`);
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const client = SiasClient.fromEnv();
  await client.login();

  const academicYear = await client.request("/academic-year");
  const period =
    args.period ||
    academicYear?.periodCode ||
    "26-1";

  const responses = {
    "academic-year": academicYear,
    faculties: await client.getFaculties(),
    courses: await client.request("/courses/"),
    sections: await client.request("/sections/"),
    departments: await client.request("/departments/"),
    [`subject-load.${args.instructor}`]: await client.getSubjectLoadRaw({
      period,
      level: args.level,
      department: args.department,
      instructor: args.instructor,
    }),
  };

  if (args.student) {
    responses["student-curriculum"] = await client.request(
      "/student-curriculum/",
      { query: { student: args.student } },
    );
  }

  fs.mkdirSync(args.out, { recursive: true });
  for (const [name, payload] of Object.entries(responses)) {
    fs.writeFileSync(
      path.join(args.out, `${name}.json`),
      `${JSON.stringify(payload, null, 2)}\n`,
    );
    const count = Array.isArray(payload)
      ? payload.length
      : payload?.list?.length ?? Object.keys(payload ?? {}).length;
    process.stdout.write(`captured ${name} (${count})\n`);
  }
  process.stdout.write(`fixtures written to ${args.out}\n`);
}

main().catch((error) => {
  process.stderr.write(`${error.message}\n`);
  process.exit(1);
});
