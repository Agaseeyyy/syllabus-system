"use strict";

// Server-side disk cache for rendered document artifacts (DOCX builds and
// PDF conversions). Measured 2026-12-12: one preview build costs ~11–15 s in
// the docbuilder script plus ~13 s in x2t conversion, while process spawn
// is ~65 ms — so the saving comes from not rebuilding unchanged content,
// not from keeping a builder resident (§72).
//
// Keyed by everything that affects the bytes (callers compose the key via
// renderCacheKey: mode, ids, template fingerprint, content hash, render
// flags). Identical content hits regardless of updatedAt. Concurrent
// requests for one key share a single build via an in-process promise map.
// Bounded by RENDER_CACHE_MAX_BYTES (default 512 MB), evicting oldest-first.
//
// All builds run through one in-process queue with concurrency 1: measured
// builds are CPU-bound and x2t has no thread control, so parallel builds
// only contend (29 s/request became 73 s under concurrent previews, §72/§73).
// Jobs marked { background: true } (approval warm-ups) queue behind
// user-facing builds but still run when the slot is free.

const crypto = require("node:crypto");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");

const DEFAULT_MAX_BYTES = 512 * 1024 * 1024;

function cacheDir() {
  return process.env.RENDER_CACHE_DIR || path.join(os.tmpdir(), "syllabus-render-cache");
}

function maxBytes() {
  const parsed = Number(process.env.RENDER_CACHE_MAX_BYTES);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_MAX_BYTES;
}

function canonicalStringify(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalStringify).join(",")}]`;
  if (value && typeof value === "object") {
    const body = Object.keys(value).sort()
      .map(key => `${JSON.stringify(key)}:${canonicalStringify(value[key])}`).join(",");
    return `{${body}}`;
  }
  return JSON.stringify(value) ?? "null";
}

/** Stable content hash: same logical value hashes equal regardless of key order. */
function contentHash(value) {
  const input = Buffer.isBuffer(value) ? value : canonicalStringify(value);
  return crypto.createHash("sha256").update(input).digest("hex");
}

/** Compose a cache key from the parts that affect the rendered bytes. */
function renderCacheKey(parts) {
  return contentHash(parts.map(part => String(part ?? "")));
}

const inflight = new Map(); // key -> job (queued or running)
const userQueue = [];
const backgroundQueue = [];
let buildRunning = false;

function pumpBuildQueue() {
  if (buildRunning) return;
  const job = userQueue.shift() ?? backgroundQueue.shift();
  if (!job) return;
  buildRunning = true;
  job.run().finally(() => {
    buildRunning = false;
    pumpBuildQueue();
  });
}

async function evictOverflow(dir) {
  let entries;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  const files = [];
  let total = 0;
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith(".bin")) continue;
    const full = path.join(dir, entry.name);
    try {
      const stat = await fs.stat(full);
      files.push({ full, size: stat.size, mtimeMs: stat.mtimeMs });
      total += stat.size;
    } catch { /* raced removal: ignore */ }
  }
  files.sort((a, b) => a.mtimeMs - b.mtimeMs);
  for (const file of files) {
    if (total <= maxBytes()) break;
    try {
      await fs.rm(file.full, { force: true });
      total -= file.size;
    } catch { /* best-effort */ }
  }
}

/**
 * Return the cached artifact for `key`, building it once on a miss.
 * `buildFn` must resolve to a Buffer. Concurrent callers for one key await
 * the same build promise instead of starting duplicates. Builds serialize
 * through the one-slot queue; pass { background: true } for warm-ups so a
 * user-facing build never waits behind them.
 */
async function getOrBuild(key, buildFn, options = {}) {
  const dir = cacheDir();
  const file = path.join(dir, `${crypto.createHash("sha256").update(String(key)).digest("hex")}.bin`);
  try {
    const cached = await fs.readFile(file);
    fs.utimes(file, new Date(), new Date()).catch(() => {});
    return cached;
  } catch { /* miss: build below */ }

  const pending = inflight.get(key);
  if (pending) return pending.promise;

  let resolveJob;
  let rejectJob;
  const promise = new Promise((resolve, reject) => {
    resolveJob = resolve;
    rejectJob = reject;
  });
  // Fire-and-forget background callers must not crash the process on a
  // failed build; awaiting callers still observe the rejection.
  promise.catch(() => {});

  const job = {
    promise,
    run: async () => {
      try {
        const built = await buildFn();
        const buffer = Buffer.from(built);
        await fs.mkdir(dir, { recursive: true });
        const tmp = `${file}.${process.pid}.${crypto.randomBytes(6).toString("hex")}.tmp`;
        await fs.writeFile(tmp, buffer);
        await fs.rename(tmp, file);
        await evictOverflow(dir);
        resolveJob(buffer);
      } catch (err) {
        rejectJob(err);
      } finally {
        if (inflight.get(key) === job) inflight.delete(key);
      }
    },
  };
  inflight.set(key, job);
  (options.background ? backgroundQueue : userQueue).push(job);
  pumpBuildQueue();
  return promise;
}

async function clearRenderCacheDir() {
  await fs.rm(cacheDir(), { recursive: true, force: true });
}

module.exports = { getOrBuild, renderCacheKey, contentHash, cacheDir, clearRenderCacheDir };
