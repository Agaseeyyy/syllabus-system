const path = require("path");
const { AppError } = require("../../../shared/utils/AppError");
const { groupTabularParagraphs } = require("./tabular");
const { runStaticBuilderScript } = require("./docbuilder-runtime");

/**
 * Extracts semantic document structure (paragraphs, tables, rows, cells)
 * from a DOCX file. The extraction itself is the checked-in builder program
 * builder/scripts/extract-blocks.script.js; this module ships the file path
 * as data, reads back the EXTRACT_RESULT markers, and post-processes the
 * tab-built grid rows.
 */
async function extractSemanticStructure(filePath) {
  if (!filePath) {
    throw new AppError("No file path provided for structure extraction", 400);
  }

  try {
    const argument = { filePath: path.resolve(filePath) };
    const stdout = await runStaticBuilderScript("extract-blocks.script.js", argument, "structure extraction");

    const match = stdout.match(/EXTRACT_RESULT_START([\s\S]*?)EXTRACT_RESULT_END/);
    if (!match) {
      throw new AppError(
        `DocumentBuilder extraction failed: ${stdout || "No output"}`,
        500,
      );
    }

    const parsed = JSON.parse(match[1]);
    parsed.sections = groupTabularParagraphs(parsed.sections ?? []);
    return parsed;
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError(`DocBuilder extractor error: ${err.message}`, 500);
  }
}

module.exports = {
  extractSemanticStructure,
};
