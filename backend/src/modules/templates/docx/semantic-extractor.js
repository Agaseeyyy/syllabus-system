const path = require("path");
const { AppError } = require("../../../shared/utils/AppError");
const { runStaticBuilderScript } = require("./docbuilder-runtime");
const { toSemanticStructure } = require("./native-document-adapter");

/**
 * Extracts semantic document structure (paragraphs, tables, rows, cells)
 * from ONLYOFFICE Document Builder's native document JSON. Table topology,
 * numbering, and formatting are read from the same Builder representation;
 * the uploaded DOCX is never unzipped or parsed as OOXML here.
 */
async function extractSemanticStructure(filePath, options = {}) {
  if (!filePath) {
    throw new AppError("No file path provided for structure extraction", 400);
  }

  try {
    const argument = { filePath: path.resolve(filePath) };
    const stdout = await runStaticBuilderScript("extract-native-document.script.js", argument, "native document extraction");

    const match = stdout.match(/NATIVE_DOCUMENT_START([\s\S]*?)NATIVE_DOCUMENT_END/);
    if (!match) {
      throw new AppError(
        `Document Builder native extraction failed: ${stdout || "No output"}`,
        500,
      );
    }

    const nativeDocument = JSON.parse(match[1]);
    return toSemanticStructure(nativeDocument, options);
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError(`Document Builder native extractor error: ${err.message}`, 500);
  }
}

module.exports = {
  extractSemanticStructure,
};
