const { execFile } = require("child_process");
const { promisify } = require("util");
const fs = require("fs/promises");
const os = require("os");
const path = require("path");
const { AppError } = require("../utils/AppError");
const { setDocxDefaultFont } = require("../utils/docx-font");
const { normalizeDocxForLibreOffice } = require("../utils/docx-normalizer");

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

async function convertDocxBufferToPdf(buffer) {
  return withConversionLock(async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "syllabus-pdf-"));
    const docxPath = path.join(tempDir, "preview.docx");
    const pdfPath = path.join(tempDir, "preview.pdf");

    try {
      await fs.mkdir(profileDir, { recursive: true });
      const fontAdjustedBuffer = setDocxDefaultFont(buffer);
      const normalizedBuffer = normalizeDocxForLibreOffice(fontAdjustedBuffer);
      await fs.writeFile(docxPath, normalizedBuffer);

      // Call LibreOffice directly (no unoconv/docx2pdf-converter), async so the
      // event loop is not blocked during the multi-second conversion.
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
    } catch (err) {
      throw new AppError(
        `Unable to convert DOCX to PDF. ${err?.message ?? ""}`,
        500,
      );
    } finally {
      await fs.rm(tempDir, { recursive: true, force: true });
    }
  });
}

module.exports = {
  convertDocxBufferToPdf,
};
