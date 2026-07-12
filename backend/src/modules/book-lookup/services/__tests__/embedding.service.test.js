"use strict";

const assert = require("node:assert");

let failures = 0;
const pending = [];

function test(name, fn) {
  const run = () => {
    try {
      const maybePromise = fn();
      if (maybePromise && typeof maybePromise.then === "function") {
        return maybePromise.then(
          () => process.stdout.write(`  \u2713 ${name}\n`),
          (err) => {
            process.stdout.write(`  \u2717 ${name}: ${err.message}\n`);
            failures++;
          },
        );
      }
      process.stdout.write(`  \u2713 ${name}\n`);
    } catch (err) {
      process.stdout.write(`  \u2717 ${name}: ${err.message}\n`);
      failures++;
    }
  };
  pending.push(Promise.resolve(run()));
}

test("buildInputText — concatenates title, subtitle, description", () => {
  const { buildInputText } = require("../embedding.service");
  const result = buildInputText({ title: "Title", subtitle: "Sub", description: "Desc" });
  assert.strictEqual(result, "Title Sub Desc");
});

test("buildInputText — filters nulls/undefined", () => {
  const { buildInputText } = require("../embedding.service");
  const result = buildInputText({ title: "Title", subtitle: null, description: undefined });
  assert.strictEqual(result, "Title");
});

test("buildInputText — normalises whitespace", () => {
  const { buildInputText } = require("../embedding.service");
  const result = buildInputText({ title: "  Hello   World  " });
  assert.strictEqual(result, "Hello World");
});

test("embedTexts — returns empty array for empty input", async () => {
  const { embedTexts } = require("../embedding.service");
  const result = await embedTexts([]);
  assert.ok(Array.isArray(result));
  assert.strictEqual(result.length, 0);
});

test("embedTexts — returns array of vectors with correct dimensions", async () => {
  const { embedTexts } = require("../embedding.service");
  const results = await embedTexts(["hello world"]);
  assert.ok(Array.isArray(results));
  assert.strictEqual(results.length, 1);
  assert.ok(Array.isArray(results[0]));
  assert.strictEqual(results[0].length, 384);
});

test("embedTexts — batch produces same number of embeddings", async () => {
  const { embedTexts } = require("../embedding.service");
  const results = await embedTexts(["first", "second", "third"]);
  assert.strictEqual(results.length, 3);
  assert.strictEqual(results[0].length, 384);
  assert.strictEqual(results[1].length, 384);
  assert.strictEqual(results[2].length, 384);
});

test("embedTexts — similar texts produce similar vectors", async () => {
  const { embedTexts } = require("../embedding.service");
  const [a, b] = await embedTexts([
    "operating systems textbook",
    "operating systems reference book",
  ]);
  const dot = a.reduce((s, v, i) => s + v * b[i], 0);
  assert.ok(dot > 0.7, `cosine similarity ${dot.toFixed(3)} should be > 0.7`);
});

test("embedOne — returns single vector", async () => {
  const { embedOne } = require("../embedding.service");
  const vec = await embedOne("test sentence");
  assert.ok(Array.isArray(vec));
  assert.strictEqual(vec.length, 384);
});

Promise.all(pending)
  .then(() => {
    process.stdout.write("\n");
    if (failures > 0) {
      process.stdout.write(failures + " test(s) failed.\n");
      process.exit(1);
    } else {
      process.stdout.write("All embedding.service tests passed.\n");
      process.exit(0);
    }
  })
  .catch((err) => {
    console.error("Test runner error:", err);
    process.exit(1);
  });
