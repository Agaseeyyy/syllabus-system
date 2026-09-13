"use strict";

// Regression test for the templates module facade. The controller reaches
// analysis and compile through the module facade; a service split that moves
// a function without wiring the facade turns into a runtime 500
// ("templateService.analyzeTemplateById is not a function"), invisible to
// require()-only checks. This test parses every facade method the controller
// calls and asserts each exists as a function.

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const { templateService } = require("../src/modules/templates/index.js");

const controllerSource = fs.readFileSync(
  path.resolve(__dirname, "..", "src", "modules", "templates", "template.controller.js"),
  "utf8",
);

test("templateService facade covers every method the controller calls", () => {
  const used = new Set(
    [...controllerSource.matchAll(/templateService\.(\w+)/g)].map((m) => m[1]),
  );
  assert.ok(used.size > 0, "controller parse found no templateService calls");
  const missing = [...used].filter((name) => typeof templateService[name] !== "function");
  assert.deepEqual(
    missing,
    [],
    `facade is missing functions the controller calls: ${missing.join(", ")}`,
  );
});
