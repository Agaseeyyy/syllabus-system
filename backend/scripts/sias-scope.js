#!/usr/bin/env node
"use strict";

// Discover the instructor codes that teach a section in an app program for one
// SIAS period, and optionally persist them as the weekly sync scope. This is
// the only command that queries every faculty code; run it when the term
// changes, not on a schedule.

const { config } = require("dotenv");
config({ quiet: true });

const { SiasClient } = require("../src/modules/sias/client");
const { discoverInstructorScope } = require("../src/modules/sias/scope/discover.service");
const { prisma } = require("../src/shared/lib/db");

function usage() {
  return [
    "Usage: node scripts/sias-scope.js --period PERIOD [--apply] [--level college]",
    "",
    "  --period PERIOD   SIAS period code, e.g. 26-1",
    "  --apply           Persist the discovered codes (default: dry run)",
    "  --level LEVEL     college or master (default: SIAS_LEVEL or college)",
    "",
    "The weekly sync uses the stored codes only when the period matches.",
  ].join("\n");
}

function parseArgs(argv) {
  const args = {
    period: null,
    apply: false,
    level: process.env.SIAS_LEVEL || "college",
    help: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = () => {
      const value = argv[i + 1];
      if (!value) throw new Error(`${arg} needs a value.`);
      i += 1;
      return value;
    };
    if (arg === "--period") args.period = next();
    else if (arg === "--apply") args.apply = true;
    else if (arg === "--level") args.level = next();
    else if (arg === "--help" || arg === "-h") args.help = true;
    else throw new Error(`Unknown argument: ${arg}`);
  }
  return args;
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
  if (!args.period) {
    process.stderr.write(`--period is required.\n\n${usage()}\n`);
    process.exitCode = 2;
    return;
  }

  const report = await discoverInstructorScope({
    period: args.period,
    level: args.level,
    apply: args.apply,
    client: SiasClient.fromEnv(),
    prismaClient: prisma,
  });

  process.stdout.write(
    [
      `period        ${report.period}`,
      `queried       ${report.queried}`,
      `instructors   ${report.instructors}`,
      `ccs rows      ${report.rows}`,
      `failed        ${report.failed} (${report.blockingFailed} not placeholder)`,
      `duplicates    ${report.excludedCodes}`,
      `applied       ${report.applied}`,
      "",
      report.codes.join(", "),
    ].join("\n") + "\n",
  );
  if (report.failures.length > 0) {
    process.stdout.write("\nfailures:\n");
    for (const failure of report.failures.slice(0, 10)) {
      process.stdout.write(`  ${failure.code}: ${failure.reason}\n`);
    }
  }
  if (!args.apply) {
    process.stdout.write("\nDry run. Pass --apply to store this scope.\n");
  }
}

main()
  .catch((error) => {
    process.stderr.write(`${error.stack || error.message}\n`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
