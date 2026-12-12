"use strict";

// Render-cache contract: same key builds once, changed content hash builds
// again, concurrent same-key callers share one build. Each test runs against
// a private temp cache dir so entries never leak between runs or tests.

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");

test.beforeEach(async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "render-cache-test-"));
  process.env.RENDER_CACHE_DIR = dir;
});

test.afterEach(async () => {
  const dir = process.env.RENDER_CACHE_DIR;
  delete process.env.RENDER_CACHE_DIR;
  if (dir) await fs.rm(dir, { recursive: true, force: true });
});

test("same key twice calls the builder once", async () => {
  const { getOrBuild, renderCacheKey } = require("../src/modules/templates/render-cache");
  let calls = 0;
  const key = renderCacheKey(["pdf-preview", "syl-1", "tpl-1", "hash-a"]);
  const build = async () => { calls += 1; return Buffer.from("artifact"); };

  const first = await getOrBuild(key, build);
  const second = await getOrBuild(key, build);

  assert.equal(calls, 1);
  assert.equal(second.toString(), "artifact");
  assert.ok(first.equals(second));
});

test("changed content hash builds again", async () => {
  const { getOrBuild, renderCacheKey, contentHash } = require("../src/modules/templates/render-cache");
  let calls = 0;
  const build = async () => { calls += 1; return Buffer.from(`artifact-${calls}`); };
  const keyFor = (contents) => renderCacheKey([
    "docx", "tpl-1", "fp-1", contentHash(contents), "annotations",
  ]);

  await getOrBuild(keyFor({ a: 1 }), build);
  await getOrBuild(keyFor({ a: 1 }), build);
  assert.equal(calls, 1, "identical content must hit the same entry");

  const changed = await getOrBuild(keyFor({ a: 2 }), build);
  assert.equal(calls, 2, "changed content must rebuild");
  assert.equal(changed.toString(), "artifact-2");
});

test("two keys differing only by template version build twice", async () => {
  const { getOrBuild, renderCacheKey, contentHash } = require("../src/modules/templates/render-cache");
  let calls = 0;
  const build = async () => { calls += 1; return Buffer.from(`artifact-${calls}`); };
  // Mirrors the call-site parts: same template id, structure fingerprint,
  // and content hash — only version/updatedAt differ (replaced DOCX styling
  // with an unchanged structure must not serve the stale render).
  const keyFor = (version, updatedAt) => renderCacheKey([
    "docx", "tpl-1", "same-fingerprint", version, updatedAt,
    contentHash({ a: 1 }), "annotations", "data",
  ]);
  const at = "2026-12-13T00:00:00.000Z";

  await getOrBuild(keyFor(3, at), build);
  await getOrBuild(keyFor(3, at), build);
  assert.equal(calls, 1, "same version must hit");

  const bumped = await getOrBuild(keyFor(4, at), build);
  assert.equal(calls, 2, "bumped template version must rebuild");
  assert.equal(bumped.toString(), "artifact-2");
});

test("a background build queued while a user build waits does not delay it", async () => {
  const { getOrBuild, renderCacheKey } = require("../src/modules/templates/render-cache");
  const order = [];
  let releaseA;
  let markAStarted;
  const gateA = new Promise((resolve) => { releaseA = resolve; });
  const aStarted = new Promise((resolve) => { markAStarted = resolve; });
  const buildFor = (name) => async () => {
    order.push(name);
    if (name === "A") { markAStarted(); await gateA; }
    return Buffer.from(name);
  };
  const keyFor = (name) => renderCacheKey(["queue-test", name]);

  const pA = getOrBuild(keyFor("A"), buildFor("A"));
  await aStarted;
  const pB = getOrBuild(keyFor("B"), buildFor("B"), { background: true });
  // Let B land in the background queue before the user build arrives.
  await new Promise((resolve) => setTimeout(resolve, 20));
  const pC = getOrBuild(keyFor("C"), buildFor("C"));
  await new Promise((resolve) => setTimeout(resolve, 20));
  releaseA();
  await Promise.all([pA, pB, pC]);

  assert.deepEqual(order, ["A", "C", "B"], "user build must jump the background queue");
});

test("warming twice for the same content calls the builder once", async () => {
  const { getOrBuild, renderCacheKey } = require("../src/modules/templates/render-cache");
  let calls = 0;
  const key = renderCacheKey(["pdf-preview", "syl-warm"]);
  const build = async () => {
    calls += 1;
    await new Promise((resolve) => setTimeout(resolve, 30));
    return Buffer.from("warmed");
  };

  const [a, b] = await Promise.all([
    getOrBuild(key, build, { background: true }),
    getOrBuild(key, build, { background: true }),
  ]);
  assert.equal(calls, 1, "concurrent warm-ups share one build");

  const c = await getOrBuild(key, build, { background: true });
  assert.equal(calls, 1, "second warm-up must hit the cached artifact");
  assert.ok(a.equals(b) && a.equals(c));
});

test("two concurrent calls with the same key call the builder once", async () => {
  const { getOrBuild, renderCacheKey } = require("../src/modules/templates/render-cache");
  let calls = 0;
  const key = renderCacheKey(["pdf-preview", "syl-concurrent"]);
  const build = async () => {
    calls += 1;
    await new Promise((resolve) => setTimeout(resolve, 50));
    return Buffer.from("shared");
  };

  const [a, b] = await Promise.all([getOrBuild(key, build), getOrBuild(key, build)]);

  assert.equal(calls, 1);
  assert.equal(a.toString(), "shared");
  assert.ok(a.equals(b));
});
