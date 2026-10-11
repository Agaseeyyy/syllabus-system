#!/usr/bin/env node
"use strict";

// Copies the local development database into a separately named preview.
// No application modules are loaded: their boot hooks can start background jobs.
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { spawnSync } = require("node:child_process");
const { randomBytes } = require("node:crypto");
const dotenv = require("dotenv");

const previewRoot = path.resolve(__dirname, "../..");
const sourceRoot = path.resolve(previewRoot, "../..");
const previewDatabase = "syllabus_standard_fields_preview";
const shadowDatabase = "syllabus_standard_fields_shadow";
const uploadsDirectory = path.join(previewRoot, "backend/uploads/templates");
const markerPath = path.join(previewRoot, "backend/uploads/.standard-fields-preview.json");

function run(command, args, { input, env } = {}) {
  const result = spawnSync(command, args, {
    encoding: "utf8",
    input,
    env: env || process.env,
    maxBuffer: 16 * 1024 * 1024,
  });
  if (result.error || result.status !== 0) {
    throw new Error(`${command} failed: ${result.error?.message || result.stderr?.slice(-2500) || result.status}`);
  }
  return result.stdout.trim();
}

function writeEnvironment(filePath, values) {
  const body = Object.entries(values)
    .map(([key, value]) => `${key}=${JSON.stringify(String(value))}`)
    .join("\n");
  fs.writeFileSync(filePath, `${body}\n`, { mode: 0o600 });
  fs.chmodSync(filePath, 0o600);
}

function main() {
  if (path.basename(previewRoot) !== "program-standard-fields" || path.basename(path.dirname(previewRoot)) !== ".worktrees") {
    throw new Error("Run this script only from the .worktrees/program-standard-fields checkout.");
  }
  const sourceEnvironment = dotenv.parse(fs.readFileSync(path.join(sourceRoot, "backend/.env")));
  const sourceUrl = new URL(sourceEnvironment.DATABASE_URL);
  if (!["127.0.0.1", "localhost"].includes(sourceUrl.hostname) || sourceUrl.pathname !== "/cspc_sam") {
    throw new Error("Preview setup requires the original local cspc_sam database; no remote source is allowed.");
  }
  const connectionArgs = ["-h", sourceUrl.hostname, "-p", sourceUrl.port || "5432", "-U", decodeURIComponent(sourceUrl.username)];
  const connectionEnvironment = { ...process.env, PGPASSWORD: decodeURIComponent(sourceUrl.password) };
  const query = (database, sql) => run("psql", [...connectionArgs, "-d", database, "-X", "-qAt", "-v", "ON_ERROR_STOP=1"], {
    input: sql,
    env: connectionEnvironment,
  });
  for (const database of [previewDatabase, shadowDatabase]) {
    const exists = query("postgres", `SELECT 1 FROM pg_database WHERE datname = '${database}';`);
    if (!exists) {
      query("postgres", `CREATE DATABASE "${database}";`);
      console.log(`Created ${database}`);
    }
  }

  const isPrepared = fs.existsSync(markerPath);
  const tableCount = Number(query(previewDatabase, "SELECT count(*) FROM pg_tables WHERE schemaname = 'public';"));
  if (!isPrepared && tableCount > 0) {
    throw new Error("Preview database already has tables without a completed setup marker. Inspect it before retrying; setup does not overwrite databases.");
  }
  if (!isPrepared) {
    const tempDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "standard-fields-preview-"));
    const dumpPath = path.join(tempDirectory, "source.dump");
    try {
      console.log("Copying local database into isolated preview...");
      run("pg_dump", [...connectionArgs, "-d", "cspc_sam", "--format=custom", "--no-owner", "--no-privileges", "--file", dumpPath], { env: connectionEnvironment });
      fs.chmodSync(dumpPath, 0o600);
      run("pg_restore", [...connectionArgs, "-d", previewDatabase, "--no-owner", "--no-privileges", "--exit-on-error", dumpPath], { env: connectionEnvironment });
    } finally {
      fs.rmSync(tempDirectory, { recursive: true, force: true });
    }

    // These writes exclusively target the clone. OAuth credentials must never
    // survive the copy, even if preview mode is accidentally disabled later.
    query(previewDatabase, `BEGIN;
      UPDATE account SET "accessToken" = NULL, "refreshToken" = NULL, "idToken" = NULL,
        "accessTokenExpiresAt" = NULL, "refreshTokenExpiresAt" = NULL, scope = NULL
        WHERE "providerId" <> 'credential';
      DELETE FROM session;
      DELETE FROM verification;
      DELETE FROM email_outbox;
      UPDATE sync_config SET enabled = false;
      UPDATE ai_config SET "apiKey" = NULL;
      COMMIT;`);

    fs.mkdirSync(uploadsDirectory, { recursive: true });
    const templates = JSON.parse(query(previewDatabase, `SELECT COALESCE(json_agg(t), '[]'::json) FROM
      (SELECT id, path, "originalPath" FROM template) t;`));
    let copiedFiles = 0;
    const missingFiles = [];
    for (const template of templates) {
      for (const field of ["path", "originalPath"]) {
        if (!template[field]) continue;
        const storedPath = template[field];
        const candidates = path.isAbsolute(storedPath)
          ? [storedPath]
          : [path.resolve(sourceRoot, "backend", storedPath), path.resolve(sourceRoot, storedPath)];
        const existingPath = candidates.find((candidate) => fs.existsSync(candidate));
        const targetDirectory = path.join(uploadsDirectory, template.id);
        const targetPath = path.join(targetDirectory, path.basename(storedPath));
        if (!existingPath) {
          missingFiles.push({ templateId: template.id, field });
        } else {
          const realSource = fs.realpathSync(existingPath);
          if (!realSource.startsWith(`${sourceRoot}${path.sep}`)) {
            throw new Error(`Template ${template.id} points outside the original checkout. Copy it manually before preview setup.`);
          }
          fs.mkdirSync(targetDirectory, { recursive: true });
          if (!fs.existsSync(targetPath)) {
            fs.copyFileSync(realSource, targetPath, fs.constants.COPYFILE_EXCL);
            copiedFiles += 1;
          }
        }
        // Missing source files also get isolated paths, so later fallback
        // resolution cannot reach back into the original checkout.
        query(previewDatabase, `UPDATE template SET "${field}" = '${targetPath.replaceAll("'", "''")}'
          WHERE id = '${template.id.replaceAll("'", "''")}';`);
      }
    }
    fs.writeFileSync(markerPath, JSON.stringify({ previewDatabase, sourceDatabase: "cspc_sam", copiedFiles, missingFiles }, null, 2), { mode: 0o600 });
    console.log(`Isolated ${templates.length} templates (${copiedFiles} copied files, ${missingFiles.length} unavailable source files).`);
  }

  const backendEnvironmentPath = path.join(previewRoot, "backend/.env");
  const existingEnvironment = fs.existsSync(backendEnvironmentPath)
    ? dotenv.parse(fs.readFileSync(backendEnvironmentPath))
    : {};
  const authSecret = existingEnvironment.BETTER_AUTH_SECRET || randomBytes(48).toString("base64url");
  const previewUrl = new URL(sourceUrl);
  previewUrl.pathname = `/${previewDatabase}`;
  const shadowUrl = new URL(sourceUrl);
  shadowUrl.pathname = `/${shadowDatabase}`;
  writeEnvironment(backendEnvironmentPath, {
    ...sourceEnvironment,
    ...existingEnvironment,
    DATABASE_URL: previewUrl.toString(),
    SHADOW_DATABASE_URL: shadowUrl.toString(),
    PREVIEW_MODE: "true",
    NODE_ENV: "development",
    FRONTEND_URL: "http://localhost:3002",
    BETTER_AUTH_URL: "http://localhost:3002",
    BETTER_AUTH_SECRET: authSecret,
    AUTH_COOKIE_SECURE: "false",
    GOOGLE_CLIENT_ID: "",
    GOOGLE_CLIENT_SECRET: "",
    ENABLE_BOOK_SYNC: "false",
    PORT: "5002",
    HOST: "127.0.0.1",
  });
  writeEnvironment(path.join(previewRoot, "frontend/.env"), {
    NEXT_PUBLIC_API_URL: "http://localhost:5002",
    INTERNAL_API_URL: "http://127.0.0.1:5002",
    BETTER_AUTH_SECRET: authSecret,
    AUTH_COOKIE_SECURE: "false",
    ALLOW_CROSS_ROLE_TESTING: "false",
    NEXT_PUBLIC_ENABLE_DEV_LOGIN: "true",
  });
  console.log("Preview prepared: frontend localhost:3002, backend localhost:5002. No servers started.");
}

try {
  main();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
