const { execFile } = require("child_process");
const { promisify } = require("util");
const path = require("path");
const fsp = require("node:fs/promises");
const os = require("node:os");
const { AppError } = require("../../../shared/utils/AppError");
const { normalizeDocxTableBorders } = require("../../../shared/utils/docx-table-borders");

const execFileAsync = promisify(execFile);
const DOCBUILDER_PATH = process.env.DOCBUILDER_PATH || "/usr/bin/onlyoffice-documentbuilder";
const LIB_DIR = process.env.DOCBUILDER_LIB_DIR || "/opt/onlyoffice/documentbuilder";
const SCRIPTS_DIR = path.join(__dirname, "..", "builder", "scripts");

// Linux caps one argv string at MAX_ARG_STRLEN (128 KB); use --argument for
// ordinary payloads and a temporary script copy for larger JSON documents.
const ARGUMENT_BYTE_BUDGET = 120_000;
const SCRIPT_PAYLOAD_BYTE_LIMIT = 10 * 1024 * 1024;

/**
 * Runs a checked-in static builder script from builder/scripts/ with its
 * payload delivered as --argument JSON (global `Argument` in the sandbox).
 * Large payloads go in a temporary copy of the trusted script as a JSON string
 * literal, then populate `Argument` as data before the static script runs.
 */
async function runStaticBuilderScript(scriptName, argument, label) {
  let tempDir = null;
  try {
    // Keep uploaded/compiled files intact; every Builder reader receives the same compatible copy.
    for (const key of ["filePath", "sourcePath", "templatePath", "compiledPath"]) {
      if (typeof argument[key] !== "string" || path.extname(argument[key]).toLowerCase() !== ".docx") continue;
      const original = await fsp.readFile(argument[key]);
      const compatible = normalizeDocxTableBorders(original);
      if (compatible === original) continue;
      tempDir ??= await fsp.mkdtemp(path.join(os.tmpdir(), "docbuilder-payload-"));
      const inputPath = path.join(tempDir, `${key}.docx`);
      await fsp.writeFile(inputPath, compatible);
      argument = { ...argument, [key]: inputPath };
    }
  // The CLI splits its own argv on whitespace before JSON.parse, so a raw
  // space in the payload truncates the argument ("Unexpected end of JSON
  // input"). \u0020 is valid JSON that parses back to a space (measured:
  // documentbuilder 9.x binary, /tmp probes).
  const argJson = JSON.stringify(argument).replace(/ /g, "\\u0020");
  const bytes = Buffer.byteLength(argJson);
  if (bytes > SCRIPT_PAYLOAD_BYTE_LIMIT) {
    throw new AppError(
      `Document Builder payload for ${label ?? scriptName} exceeds the ${SCRIPT_PAYLOAD_BYTE_LIMIT}-byte limit. Reduce the imported content and retry.`,
      413,
    );
  }

  let scriptPath = path.join(SCRIPTS_DIR, scriptName);
  let cliArguments = [`--argument=${argJson}`, scriptPath];
    if (bytes > ARGUMENT_BYTE_BUDGET) {
      // Linux limits one argv item to 128 KB. For larger documents, write the
      // JSON as a string literal in a temporary copy of the trusted static
      // script; user content is JSON-escaped and never treated as JavaScript.
      const source = await fsp.readFile(scriptPath, "utf8");
      const strictDirective = source.match(/^\s*["']use strict["'];\s*/);
      const directiveLength = strictDirective?.[0].length ?? 0;
      const jsonLiteral = JSON.stringify(JSON.stringify(argument))
        .replace(/\u2028/g, "\\u2028")
        .replace(/\u2029/g, "\\u2029");
      tempDir ??= await fsp.mkdtemp(path.join(os.tmpdir(), "docbuilder-payload-"));
      scriptPath = path.join(tempDir, scriptName);
      await fsp.writeFile(
        scriptPath,
        `${source.slice(0, directiveLength)}Object.assign(Argument, JSON.parse(${jsonLiteral}));\n${source.slice(directiveLength)}`,
        "utf8",
      );
      cliArguments = [scriptPath];
    }

    const { stdout } = await execFileAsync(DOCBUILDER_PATH, cliArguments, {
      env: { ...process.env, LD_LIBRARY_PATH: LIB_DIR },
      maxBuffer: 50 * 1024 * 1024,
    });
    return stdout;
  } finally {
    if (tempDir) await fsp.rm(tempDir, { recursive: true, force: true }).catch(() => {});
  }
}

module.exports = { runStaticBuilderScript };
