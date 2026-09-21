const path = require("path");
const { runStaticBuilderScript } = require("./docbuilder-runtime");

/**
 * Reads the table and side-panel geometry a layout decision needs, through the
 * Document Builder object model rather than by parsing OOXML. The probe itself
 * is the checked-in builder program builder/scripts/probe-layout.script.js;
 * this module only ships the file path as data and parses the facts line.
 */
function toFacts(stdout) {
  const line = String(stdout)
    .split("\n")
    .map((s) => s.trim())
    .find((s) => s.startsWith("{"));
  if (!line) {
    throw new Error("Document Builder returned no layout facts");
  }
  return JSON.parse(line);
}

async function readLayoutFacts(filePath) {
  const argument = { filePath: path.resolve(filePath) };
  const stdout = await runStaticBuilderScript("probe-layout.script.js", argument, "layout probe");
  return toFacts(stdout);
}

module.exports = { readLayoutFacts };
