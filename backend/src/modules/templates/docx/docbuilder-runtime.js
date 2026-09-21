const { execFile } = require("child_process");
const { promisify } = require("util");
const fs = require("fs/promises");
const os = require("os");
const path = require("path");
const { AppError } = require("../../../shared/utils/AppError");

const execFileAsync = promisify(execFile);
const DOCBUILDER_PATH = process.env.DOCBUILDER_PATH || "/usr/bin/onlyoffice-documentbuilder";
const LIB_DIR = process.env.DOCBUILDER_LIB_DIR || "/opt/onlyoffice/documentbuilder";
const SCRIPTS_DIR = path.join(__dirname, "..", "builder", "scripts");

// Linux caps one argv string at MAX_ARG_STRLEN (128KB); the CLI's only data
// channel is --argument, so oversized payloads are a hard error we name,
// never a silent truncation.
const ARGUMENT_BYTE_BUDGET = 120_000;

/**
 * Runs a checked-in static builder script from builder/scripts/ with its
 * payload delivered as --argument JSON (global `Argument` in the sandbox).
 * No generated source, no interpolation: Node side ships data only.
 */
async function runStaticBuilderScript(scriptName, argument, label) {
  // The CLI splits its own argv on whitespace before JSON.parse, so a raw
  // space in the payload truncates the argument ("Unexpected end of JSON
  // input"). \u0020 is valid JSON that parses back to a space (measured:
  // documentbuilder 9.x binary, /tmp probes).
  const argJson = JSON.stringify(argument).replace(/ /g, "\\u0020");
  const bytes = Buffer.byteLength(argJson);
  if (bytes > ARGUMENT_BYTE_BUDGET) {
    throw new AppError(
      `Document Builder payload for ${label ?? scriptName} is ${bytes} bytes, over the ${ARGUMENT_BYTE_BUDGET}-byte argv budget. Split the template's filled content.`,
      500,
    );
  }
  const { stdout } = await execFileAsync(
    DOCBUILDER_PATH,
    [`--argument=${argJson}`, path.join(SCRIPTS_DIR, scriptName)],
    {
      env: { ...process.env, LD_LIBRARY_PATH: LIB_DIR },
      maxBuffer: 50 * 1024 * 1024,
    },
  );
  return stdout;
}

/**
 * Runs a generated Document Builder script and returns its stdout.
 *
 * The engine reads a script file, not stdin, so the source lands in a temp
 * file and is removed afterwards whatever the outcome.
 */
async function runDocbuilderScript(scriptSource) {
  const scriptPath = path.join(
    os.tmpdir(),
    `layout-${Date.now()}-${Math.random().toString(36).slice(2)}.docbuilder`,
  );
  await fs.writeFile(scriptPath, scriptSource, "utf8");
  try {
    const { stdout } = await execFileAsync(DOCBUILDER_PATH, [scriptPath], {
      env: { ...process.env, LD_LIBRARY_PATH: LIB_DIR },
      maxBuffer: 50 * 1024 * 1024,
    });
    return stdout;
  } finally {
    fs.unlink(scriptPath).catch(() => {});
  }
}

module.exports = { runDocbuilderScript, runStaticBuilderScript };
