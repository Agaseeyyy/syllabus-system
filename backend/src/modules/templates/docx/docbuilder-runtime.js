const { execFile } = require("child_process");
const { promisify } = require("util");
const fs = require("fs/promises");
const os = require("os");
const path = require("path");

const execFileAsync = promisify(execFile);
const DOCBUILDER_PATH = process.env.DOCBUILDER_PATH || "/usr/bin/onlyoffice-documentbuilder";
const LIB_DIR = process.env.DOCBUILDER_LIB_DIR || "/opt/onlyoffice/documentbuilder";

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

module.exports = { runDocbuilderScript };
