const path = require("path");
const { runStaticBuilderScript } = require("./docbuilder-runtime");

/**
 * Applies planned table-layout edits through the Document Builder object model.
 * The edits themselves are applied by the checked-in builder program
 * builder/scripts/apply-layout.script.js; this module ships the plan as data
 * and verifies every requested table was reached.
 */
async function applyLayoutEdits(filePath, outputPath, edits) {
  const argument = {
    filePath: path.resolve(filePath),
    outputPath: path.resolve(outputPath),
    edits,
  };
  const stdout = await runStaticBuilderScript("apply-layout.script.js", argument, "layout apply");
  const result = JSON.parse(
    String(stdout)
      .split("\n")
      .map((line) => line.trim())
      .find((line) => line.startsWith("{")) ?? "{}",
  );
  const missing = edits
    .map((edit) => edit.tableIndex)
    .filter((index) => !(result.applied ?? []).includes(index));
  if (missing.length) {
    throw new Error(`Layout edits could not be applied to tables ${missing.join(", ")}`);
  }
  return result;
}

module.exports = { applyLayoutEdits };
