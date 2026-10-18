const path = require("path");
const { AppError } = require("../../../shared/utils/AppError");
const { runStaticBuilderScript } = require("./docbuilder-runtime");
const { createNativeExtractionCompatibilityCopy } = require("./native-extraction-compatibility");
const { toSemanticStructure } = require("./native-document-adapter");

/**
 * Extracts semantic document structure (paragraphs, tables, rows, cells)
 * from ONLYOFFICE Document Builder's native document JSON. Table topology,
 * numbering, and formatting are read from the same Builder representation.
 * A temporary OOXML copy is used only when Builder cannot serialize a
 * verified picture-only group drawing; compilation and export use the source.
 */
async function extractSemanticStructure(filePath, options = {}) {
  if (!filePath) {
    throw new AppError("No file path provided for structure extraction", 400);
  }

  try {
    const sourcePath = path.resolve(filePath);
    let nativeDocument = await extractNativeDocument(sourcePath);
    if (!nativeDocument.openError || !/Cannot set property ['"]id['"] of null/.test(nativeDocument.openError)) {
      return toSemanticStructure(nativeDocument, options);
    }

    const compatibilityCopy = await createNativeExtractionCompatibilityCopy(sourcePath);
    if (!compatibilityCopy) return toSemanticStructure(nativeDocument, options);
    try {
      nativeDocument = await extractNativeDocument(compatibilityCopy.filePath);
      if (nativeDocument.openError) {
        throw new AppError(`Document Builder native extraction failed after a safe picture-only compatibility copy: ${nativeDocument.openError}`, 500);
      }
      const semanticStructure = toSemanticStructure(nativeDocument, options);
      semanticStructure.extractionWarnings = compatibilityCopy.warnings;
      console.warn("[template-extractor] temporary extraction compatibility applied:", JSON.stringify(compatibilityCopy.warnings));
      return semanticStructure;
    } finally {
      await compatibilityCopy?.cleanup();
    }
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError(`Document Builder native extractor error: ${err.message}`, 500);
  }
}

async function extractNativeDocument(filePath) {
  let stdout;
  try {
    stdout = await runStaticBuilderScript(
      "extract-native-document.script.js",
      { filePath },
      "native document extraction",
    );
  } catch (error) {
    // A failed ToJSON call can corrupt the Builder V8 context and make the CLI
    // exit nonzero after the script has emitted its structured openError.
    stdout = error.stdout;
    if (typeof stdout !== "string" || !stdout.includes("NATIVE_DOCUMENT_START")) throw error;
  }
  const match = stdout.match(/NATIVE_DOCUMENT_START([\s\S]*?)NATIVE_DOCUMENT_END/);
  if (!match) {
    throw new AppError(`Document Builder native extraction failed: ${stdout || "No output"}`, 500);
  }
  return JSON.parse(match[1]);
}

module.exports = {
  extractSemanticStructure,
};
