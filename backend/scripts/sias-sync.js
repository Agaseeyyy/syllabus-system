#!/usr/bin/env node
"use strict";

// Read SIAS subject loads for one period and, with --apply, store the
// term-scoped teaching assignments. Dry-run is the default.
//
// Usage:
//   node scripts/sias-sync.js --period 25-1 --instructor AZZLER --capture ./sias-capture
//   node scripts/sias-sync.js --period 25-1 --all --dry-run
//   node scripts/sias-sync.js --period 25-1 --apply
//
// Credentials are read from the backend environment; they are never printed.

const fs = require("node:fs");
const path = require("node:path");

require("dotenv").config({ path: path.resolve(__dirname, "../.env"), quiet: true });

const { SiasClient } = require("../src/modules/sias/client");
const {
  firstObject,
  parsePeriod,
  unwrapRows,
  readFacultyRow,
  readSubjectLoadRow,
} = require("../src/modules/sias/normalize");

function usage() {
  return [
    "Usage: node scripts/sias-sync.js --period YY-S [options]",
    "",
    "  --period YY-S       SIAS period, for example 25-1 or 25-2 (required)",
    "  --apply             Write the assignments. Without it the run is a dry-run.",
    "  --dry-run           Explicit dry-run (default).",
    "  --force             Apply despite unrecognized rows. Inspect the capture first.",
    "  --instructor CODE   Only this SIAS faculty code.",
    "  --codes A,B,C       Sync a specific list of instructor codes (overrides auto-match).",
    "  --program CODE      Only rows for this program. Resolves instructor codes by name.",
    "  --all               Fetch each faculty code individually.",
    "  --create-courses    Create missing courses from the subject dictionary (needs --apply).",
    "  --self              Sync the signed-in instructor's own class list",
    "                      (SIAS_API_TYPE=inst). Needs no admin faculty access.",
    "  --department NAME   SIAS department filter (default: SIAS_DEPARTMENT or CCS).",
    "  --level NAME        SIAS level filter (default: SIAS_LEVEL or college).",
    "  --capture DIR       Save raw JSON responses under DIR for contract review.",
    "                      The files can contain staff names; sanitize before sharing.",
    "  --capture-only      Fetch and save captures, then stop. Skips the database entirely.",
    "  --discover          Show the signed-in SIAS account, faculty codes, and own class list.",
    "                      Needs no database; --period is optional (it limits the class list).",
    "  --replay DIR        Use captures from DIR instead of calling SIAS. Needs no credentials.",
    "  --json              Print the machine-readable report.",
    "  --help              Show this help.",
  ].join("\n");
}

function parseArgs(argv) {
  const args = {
    period: null,
    apply: false,
    force: false,
    self: false,
    instructorCode: null,
    codes: null,
    program: null,
    allInstructors: false,
    createCourses: false,
    department: undefined,
    level: undefined,
    captureDir: null,
    captureOnly: false,
    discover: false,
    replayDir: null,
    json: false,
  };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    const next = () => {
      const value = argv[index + 1];
      if (value === undefined) throw new Error(`${arg} needs a value.`);
      index += 1;
      return value;
    };
    switch (arg) {
      case "--period":
        args.period = next();
        break;
      case "--apply":
        args.apply = true;
        break;
      case "--dry-run":
        args.apply = false;
        break;
      case "--force":
        args.force = true;
        break;
      case "--instructor":
        args.instructorCode = next();
        break;
      case "--codes":
        args.codes = next()
          .split(",")
          .map((code) => code.trim())
          .filter(Boolean);
        break;
      case "--program":
        args.program = next();
        break;
      case "--all":
        args.allInstructors = true;
        break;
      case "--create-courses":
        args.createCourses = true;
        break;
      case "--self":
        args.self = true;
        break;
      case "--department":
        args.department = next();
        break;
      case "--level":
        args.level = next();
        break;
      case "--capture":
        args.captureDir = next();
        break;
      case "--capture-only":
        args.captureOnly = true;
        break;
      case "--discover":
        args.discover = true;
        break;
      case "--replay":
        args.replayDir = next();
        break;
      case "--json":
        args.json = true;
        break;
      case "--help":
      case "-h":
        args.help = true;
        break;
      default:
        throw new Error(`Unknown option: ${arg}`);
    }
  }
  return args;
}

function captureWriter(directory) {
  if (!directory) return undefined;
  const resolved = path.resolve(process.cwd(), directory);
  fs.mkdirSync(resolved, { recursive: true });
  return (kind, payload) => {
    const name = String(kind).replace(/[^a-z0-9._-]+/gi, "_");
    const file = path.join(resolved, `${name}.json`);
    fs.writeFileSync(file, JSON.stringify(payload, null, 2));
    process.stderr.write(`[sias] captured ${file}\n`);
  };
}

function firstObjectPayload(payload) {
  if (!payload || typeof payload !== "object") return {};
  if (Array.isArray(payload)) return payload[0] ?? {};
  for (const key of ["data", "account", "user", "rows", "items", "results"]) {
    if (payload[key] && typeof payload[key] === "object") {
      return firstObjectPayload(payload[key]);
    }
  }
  return payload;
}

function keysOf(payload) {
  const row = firstObjectPayload(payload);
  return row && typeof row === "object" ? Object.keys(row) : [];
}

async function discover({ period, captureDir, replayDir }) {
  const write = captureWriter(captureDir);
  const client = replayDir ? replayClient(replayDir) : SiasClient.fromEnv();
  const term = period ? parsePeriod(period) : null;
  if (period && !term) throw new Error(`Invalid SIAS period "${period}".`);
  const result = {};

  try {
    const account = await client.getAccountInfo();
    write?.("user-account", account);
    const row = firstObjectPayload(account);
    const pick = (keys) =>
      keys.map((key) => row[key]).find((value) => value != null && value !== "");
    result.account = {
      keys: keysOf(account),
      data: Object.fromEntries(
        Object.entries({
          username: pick(["username", "Username", "Code", "code"]),
          name: pick(["Name", "name", "fullName", "full_name"]),
          email: pick(["email", "Email"]),
          type: pick(["userType", "type", "role"]),
          accessLevel: pick(["accessLevel"]),
          departmentCode: pick(["departmentCode", "Dept"]),
          departmentName: pick(["departmentName"]),
          periodName: pick(["PeriodName"]),
        }).filter(([, value]) => value != null),
      ),
    };
  } catch (error) {
    result.account = { error: error.message };
  }

  try {
    const faculties = await client.getFaculties();
    write?.("faculties", faculties);
    const rows = unwrapRows(faculties, [
      "data",
      "faculties",
      "faculty",
      "rows",
      "items",
      "results",
    ])
      .map(readFacultyRow)
      .filter(Boolean);
    result.faculties = { keys: keysOf(faculties), rows };
  } catch (error) {
    // A Program Chair's SIAS login may not expose the admin faculty list.
    result.faculties = { error: error.message };
  }

  if (term) {
    try {
      const classes = await client.getClassList({
        period: term.periodCode,
        students: false,
      });
      write?.(`class-list.${term.periodCode}`, classes);
      const rows = unwrapRows(classes, [
        "data",
        "classList",
        "class_list",
        "classes",
        "rows",
        "items",
        "results",
      ])
        .map(readSubjectLoadRow)
        .filter(Boolean)
        .map(({ raw: _raw, ...row }) => row);
      result.classList = { keys: keysOf(classes), rows };
    } catch (error) {
      result.classList = { error: error.message };
    }
  }

  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
}

function legacyFacultyRows(payload) {
  if (!payload || typeof payload !== "object" || !payload.instDict) return null;
  const rows = Object.values(payload.instDict)
    .map((row) => ({
      facultyCode: typeof row?.Code === "string" ? row.Code.trim() : null,
      facultyName: typeof row?.Name === "string" ? row.Name.trim() : null,
    }))
    .filter((row) => row.facultyCode);
  return rows.length > 0 ? rows : null;
}

function replayClient(directory) {
  const resolved = path.resolve(process.cwd(), directory);
  const read = (file) => JSON.parse(fs.readFileSync(file, "utf8"));
  const faculties = path.join(resolved, "faculties.json");
  const loads = fs
    .readdirSync(resolved)
    .filter((file) => file.startsWith("subject-load") && file.endsWith(".json"))
    .sort();
  if (loads.length === 0) {
    throw new Error(
      `Replay directory ${resolved} needs at least one subject-load*.json.`,
    );
  }
  // The legacy payload already lists every instructor in the department.
  // Derive faculties from it when faculties.json is absent.
  const derivedFaculties = legacyFacultyRows(read(path.join(resolved, loads[0])));
  if (!fs.existsSync(faculties) && !derivedFaculties) {
    throw new Error(
      `Replay directory ${resolved} needs faculties.json or a legacy subject-load payload.`,
    );
  }
  return {
    getFaculties: async () =>
      fs.existsSync(faculties) ? read(faculties) : derivedFaculties,
    getSubjectLoad: async ({ instructor }) => {
      const named = instructor
        ? `subject-load.${String(instructor).replace(/[^a-z0-9._-]+/gi, "_")}.json`
        : null;
      const target = named && fs.existsSync(path.join(resolved, named))
        ? path.join(resolved, named)
        : path.join(resolved, loads[0]);
      return read(target);
    },
  };
}

async function captureOnly({
  period,
  instructorCode,
  allInstructors,
  department,
  level,
  captureDir,
  replayDir,
}) {
  if (!captureDir) throw new Error("--capture-only needs --capture DIR.");
  if (instructorCode && allInstructors) {
    throw new Error("Choose either one instructor or allInstructors, not both.");
  }
  if (allInstructors) {
    throw new Error(
      "--capture-only fetches one instructor; omit --all and pass --instructor.",
    );
  }
  if (!instructorCode && !replayDir) {
    throw new Error(
      "--capture-only needs --instructor CODE; SIAS rejects a subject-load without one.",
    );
  }
  const term = parsePeriod(period);
  if (!term) throw new Error(`Invalid SIAS period "${period}".`);

  const write = captureWriter(captureDir);
  const client = replayDir ? replayClient(replayDir) : SiasClient.fromEnv();
  const faculties = await client.getFaculties();
  write("faculties", faculties);
  const loadArgs = {
    period: term.periodCode,
    level,
    department,
    instructor: instructorCode || undefined,
  };
  const loads =
    typeof client.getSubjectLoadRaw === "function"
      ? await client.getSubjectLoadRaw(loadArgs)
      : await client.getSubjectLoad(loadArgs);
  write(
    instructorCode ? `subject-load.${instructorCode}` : "subject-load",
    loads,
  );
  process.stdout.write(
    `${JSON.stringify(
      {
        period: term,
        faculties: firstObject(faculties),
        subjectLoad: firstObject(loads),
      },
      null,
      2,
    )}\n`,
  );
}

function printSummary(report) {
  const { stats, term } = report;
  const lines = [
    `SIAS ${report.mode} — ${term.periodCode} (${term.academicYear} ${term.semester})${report.programId ? ` — ${report.programId}` : ""}${report.instructorCode ? ` — ${report.instructorCode}` : ""}`,
    `  faculty rows:          ${stats.facultyRows}`,
    `  instructors queried:   ${stats.queriedInstructors}`,
    `  subject-load rows:     ${stats.subjectRows} (${stats.normalizedSubjectRows} normalized, ${stats.unrecognizedRows} unrecognized)`,
    ...(stats.scopedOutRows > 0
      ? [`  rows outside program:  ${stats.scopedOutRows}`]
      : []),
    ...(stats.unmappedProgramUsers > 0
      ? [`  unmapped program faculty: ${stats.unmappedProgramUsers}`]
      : []),
    `  resolved assignments:  ${stats.assignments}`,
    `  created / updated / unchanged / deleted: ${stats.created} / ${stats.updated} / ${stats.unchanged} / ${stats.deleted}`,
    `  unmatched instructors: ${stats.unmatchedInstructors}`,
    `  failed fetches:        ${stats.failedInstructors ?? 0}`,
    `  unmatched subjects:    ${stats.unmatchedSubjects}`,
    `  ambiguous curricula:   ${stats.ambiguousCurricula}`,
    `  duplicate rows merged: ${stats.duplicateRows}`,
  ];
  if (stats.coursesInPayload > 0) {
    lines.push(`  courses in payload:    ${stats.coursesInPayload}`);
    lines.push(`  courses to create:     ${stats.coursesToCreate}`);
    lines.push(`  courses created:       ${stats.coursesCreated}`);
  }
  if (report.responseShape) {
    lines.push(
      `  response keys: faculties=[${report.responseShape.faculties.join(", ")}] subject-load=[${report.responseShape.subjectLoad.join(", ")}]`,
    );
  }
  if (report.unmappedProgramUsers?.length > 0) {
    lines.push("  program faculty without a SIAS match:");
    for (const row of report.unmappedProgramUsers.slice(0, 20)) {
      lines.push(`    - ${row.name} — ${row.reason}`);
    }
  }
  if (report.unmatchedInstructors.length > 0) {
    lines.push("  unmatched instructor codes:");
    for (const row of report.unmatchedInstructors.slice(0, 20)) {
      lines.push(`    - ${row.code}${row.name ? ` (${row.name})` : ""} — ${row.reason}`);
    }
  }
  if (report.failedInstructors?.length > 0) {
    lines.push("  failed instructor fetches:");
    for (const row of report.failedInstructors.slice(0, 20)) {
      lines.push(`    - ${row.code} — ${row.reason}`);
    }
  }
  if (report.unmatchedSubjects.length > 0) {
    lines.push("  unmatched subjects:");
    for (const row of report.unmatchedSubjects.slice(0, 20)) {
      lines.push(
        `    - ${row.code}${row.section ? ` @ ${row.section}` : ""} — ${row.reason}`,
      );
    }
  }
  process.stdout.write(`${lines.join("\n")}\n`);
}

async function main() {
  let args;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (error) {
    process.stderr.write(`${error.message}\n\n${usage()}\n`);
    process.exitCode = 2;
    return;
  }
  if (args.help) {
    process.stdout.write(`${usage()}\n`);
    return;
  }
  if (!args.period && !args.discover) {
    process.stderr.write(`--period is required.\n\n${usage()}\n`);
    process.exitCode = 2;
    return;
  }

  try {
    if (args.discover) {
      await discover({
        period: args.period,
        captureDir: args.captureDir,
        replayDir: args.replayDir,
      });
      return;
    }

    if (args.captureOnly) {
      await captureOnly({
        period: args.period,
        instructorCode: args.instructorCode,
        allInstructors: args.allInstructors,
        department: args.department || process.env.SIAS_DEPARTMENT || "CCS",
        level: args.level || process.env.SIAS_LEVEL || "college",
        captureDir: args.captureDir,
        replayDir: args.replayDir,
      });
      return;
    }

    const { runSiasSync } = require("../src/modules/sias/sync.service");
    const report = await runSiasSync({
      period: args.period,
      apply: args.apply,
      force: args.force,
      self: args.self,
      instructorCode: args.instructorCode,
      instructorCodes: args.codes,
      autoResolveProgramCodes: !args.replayDir,
      programId: args.program,
      allInstructors: args.allInstructors,
      createCourses: args.createCourses,
      department: args.department,
      level: args.level,
      client: args.replayDir ? replayClient(args.replayDir) : undefined,
      onRaw: captureWriter(args.captureDir),
    });
    if (args.json) {
      process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    } else {
      printSummary(report);
    }
    if (report.stats.subjectRows === 0) {
      process.stderr.write(
        "[sias] no subject-load rows returned. Try --instructor <CODE> to test one account, or --all to query each faculty code.\n",
      );
      process.exitCode = 1;
    } else if (report.stats.unrecognizedRows > 0) {
      process.stderr.write(
        "[sias] some rows did not match the expected shape. Use --capture and inspect the raw JSON before --apply.\n",
      );
      process.exitCode = 1;
    }
  } catch (error) {
    process.stderr.write(`[sias] ${error.message}\n`);
    process.exitCode = 1;
  }
}

main();
