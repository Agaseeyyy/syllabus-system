// File-text extraction for syllabus import.
//
// PDFs cannot go straight into the docbuilder: OnlyOffice 8.2 `builder.OpenFile`
// fails on many PDF producers ("open file error 88", producer-dependent), so we
// normalize via x2t -> DOCX first. Additionally, Word-print PDFs (%PDF-1.4)
// convert to DOCX whose text is anchored in thousands of floating textboxes
// that the docbuilder body walk cannot read (shape GetDocContent() returns null
// in 8.2) — those fall back to poppler pdftotext, which still reads the text layer.
const fsp = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const { AppError } = require("../../../shared/utils/AppError");
const { extractSemanticStructure } = require("../../templates/docx/semantic-extractor");

const execFileAsync = promisify(execFile);
const X2T_PATH = process.env.X2T_PATH || "/opt/onlyoffice/documentbuilder/x2t";
const X2T_LIB_DIR = process.env.DOCBUILDER_LIB_DIR || "/opt/onlyoffice/documentbuilder";
// Textbox-wrapped PDFs convert to DOCX whose only "body" is shape content the
// docbuilder cannot read, yielding near-zero sections; anything below this
// threshold is treated as such and routed to the pdftotext fallback.
const PDF_FALLBACK_MIN_CHARS = 1000;

async function convertPdfToDocx(pdfPath) {
  const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), "import-pdf-"));
  const docxPath = path.join(tmpDir, "source.docx");
  try {
    await execFileAsync(X2T_PATH, [pdfPath, docxPath], {
      env: { ...process.env, LD_LIBRARY_PATH: X2T_LIB_DIR },
      timeout: 60000,
      maxBuffer: 10 * 1024 * 1024,
    });
  } catch (_) {
    await fsp.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    throw new AppError("Could not extract text from file", 400);
  }
  return { docxPath, tmpDir };
}

function estimateSectionsCharLength(sections) {
  let total = 0;
  for (const s of sections) {
    if (s.type === "paragraph") {
      total += (s.fullText || "").length;
    } else if (s.type === "table") {
      for (const row of s.fullRows || []) total += row.join("").length;
    }
  }
  return total;
}

/**
 * Extract importable sections from an uploaded syllabus file.
 * DOCX goes straight to the docbuilder; PDFs are normalized via x2t first and
 * fall back to pdftotext when the converted DOCX is unreadable (see file header).
 * @param {string} filePath absolute path to a .docx or .pdf file
 * @returns {Promise<Array<{type: "paragraph"|"table", ...}>>} sections in document order
 * @throws {AppError} 400 when extraction fails or yields nothing usable
 */
async function extractImportedSections(filePath) {
  if (path.extname(filePath).toLowerCase() === ".pdf") {
    const { docxPath, tmpDir } = await convertPdfToDocx(filePath);
    try {
      const result = await extractSemanticStructure(docxPath);
      const sections = Array.isArray(result) ? result : result?.sections;
      if (Array.isArray(sections) && sections.length > 0 && estimateSectionsCharLength(sections) >= PDF_FALLBACK_MIN_CHARS) {
        return sections;
      }
      return await extractPdfTextWithPoppler(filePath);
    } finally {
      await fsp.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    }
  }

  // extractSemanticStructure resolves to { sections: [...] }, never a bare array.
  const result = await extractSemanticStructure(filePath);
  const sections = Array.isArray(result) ? result : result?.sections;
  if (!Array.isArray(sections) || sections.length === 0) {
    throw new AppError("Could not extract text from file", 400);
  }
  return sections;
}

/**
 * Last-resort PDF text recovery via poppler `pdftotext -layout`.
 * Produces paragraph-only sections (no table structure) compatible with
 * serializeSectionsForLlm — tables in these PDFs cannot be reconstructed.
 * @param {string} pdfPath
 * @returns {Promise<Array<{type: "paragraph", fullText: string, position: number}>>}
 * @throws {AppError} 400 when pdftotext fails or yields no text (scanned/image PDFs)
 */
async function extractPdfTextWithPoppler(pdfPath) {
  try {
    const { stdout } = await execFileAsync(
      process.env.PDFTOTEXT_PATH || "pdftotext",
      ["-layout", pdfPath, "-"],
      { timeout: 60000, maxBuffer: 20 * 1024 * 1024 },
    );
    const lines = stdout
      .split("\n")
      .map((l) => l.replace(/\s+$/, ""))
      .filter((l) => l.trim().length > 0);
    if (lines.length === 0) {
      throw new AppError("Could not extract text from file", 400);
    }
    return lines.map((text, i) => ({ type: "paragraph", fullText: text, position: i }));
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError("Could not extract text from file", 400);
  }
}

function serializeSectionsForLlm(sections) {
  const lines = [];
  for (const s of sections) {
    if (s.type === "paragraph") {
      if (s.fullText) lines.push(s.fullText);
    } else if (s.type === "table" && Array.isArray(s.fullRows)) {
      lines.push("[TABLE]");
      for (const row of s.fullRows) lines.push(row.join(" | "));
    }
  }
  return lines.join("\n").trim();
}

module.exports = {
  extractImportedSections,
  serializeSectionsForLlm,
};
