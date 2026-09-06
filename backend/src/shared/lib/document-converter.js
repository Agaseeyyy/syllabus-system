const { execFile } = require("child_process");
const { promisify } = require("util");
const fs = require("fs/promises");
const os = require("os");
const path = require("path");
const { AppError } = require("../utils/AppError");
const { normalizeDocxForLibreOffice } = require("../utils/docx-normalizer");
const { applyKeepTogetherPagination } = require("../utils/docx-pagination");

const execFileAsync = promisify(execFile);

// Reuse a single LibreOffice user profile across conversions so soffice does
// not re-run first-start initialization on every call (#2).
const profileDir = path.join(os.tmpdir(), "syllabus-lo-profile");

// Serialize conversions: soffice refuses to run two instances against the same
// profile, so concurrent calls would fail or corrupt temp output (#4).
let conversionChain = Promise.resolve();
function withConversionLock(fn) {
  const run = conversionChain.catch(() => {}).then(() => fn());
  conversionChain = run.catch(() => {});
  return run;
}

const X2T_PATH = process.env.X2T_PATH || "/opt/onlyoffice/documentbuilder/x2t";
const X2T_LIB_DIR = process.env.DOCBUILDER_LIB_DIR || "/opt/onlyoffice/documentbuilder";

async function hasX2tConverter() {
  try {
    await fs.access(X2T_PATH);
    return true;
  } catch {
    return false;
  }
}

async function convertViaX2t(buffer) {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "syllabus-pdf-x2t-"));
  const docxPath = path.join(tempDir, "document.docx");
  const pdfPath = path.join(tempDir, "document.pdf");

  try {
    await fs.writeFile(docxPath, buffer);
    await execFileAsync(X2T_PATH, [docxPath, pdfPath], {
      env: { ...process.env, LD_LIBRARY_PATH: X2T_LIB_DIR },
      maxBuffer: 50 * 1024 * 1024,
    });
    return await fs.readFile(pdfPath);
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true });
  }
}

async function convertViaSoffice(buffer) {
  return withConversionLock(async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "syllabus-pdf-"));
    const docxPath = path.join(tempDir, "preview.docx");
    const pdfPath = path.join(tempDir, "preview.pdf");

    try {
      await fs.mkdir(profileDir, { recursive: true });
      const normalizedBuffer = normalizeDocxForLibreOffice(buffer);
      await fs.writeFile(docxPath, normalizedBuffer);

      await execFileAsync(
        "soffice",
        [
          "--headless",
          "--invisible",
          "--norestore",
          "--nologo",
          "--nolockcheck",
          "--nodefault",
          "--nofirststartwizard",
          `-env:UserInstallation=file://${profileDir}`,
          "--convert-to",
          "pdf",
          "--outdir",
          tempDir,
          docxPath,
        ],
        { maxBuffer: 50 * 1024 * 1024 },
      );

      return await fs.readFile(pdfPath);
    } finally {
      await fs.rm(tempDir, { recursive: true, force: true });
    }
  });
}

async function convertDocxBufferToPdf(buffer) {
  try {
    // Keep-together pagination (atomic rows, repeated headers, sticky
    // headings) applies to both converters — it is plain OOXML, not
    // renderer-specific.
    const paginated = applyKeepTogetherPagination(buffer);
    if (await hasX2tConverter()) {
      try {
        return await convertViaX2t(paginated);
      } catch (x2tErr) {
        console.warn("[document-converter] x2t conversion failed, falling back to soffice:", x2tErr.message);
        return await convertViaSoffice(paginated);
      }
    }
    return await convertViaSoffice(paginated);
  } catch (err) {
    throw new AppError(
      `Unable to convert DOCX to PDF. ${err?.message ?? ""}`,
      500,
    );
  }
}

module.exports = {
  convertDocxBufferToPdf,
};

