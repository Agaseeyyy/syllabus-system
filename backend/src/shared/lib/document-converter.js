const { execFile } = require("child_process");
const { promisify } = require("util");
const fs = require("fs/promises");
const os = require("os");
const path = require("path");
const { AppError } = require("../utils/AppError");

const execFileAsync = promisify(execFile);

// Persistent LibreOffice profile dir. Reusing one profile avoids per-request
// profile creation; soffice itself still cold-starts per conversion (there is
// no warm-process reuse without the UNO socket protocol, which needs a
// Python sidecar), but the async execFile keeps the event loop unblocked.
const PROFILE_DIR = path.join(os.tmpdir(), "syllabus-soffice-profile");

async function convertDocxBufferToPdf(buffer) {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "syllabus-pdf-"));
  const docxPath = path.join(tempDir, "preview.docx");
  const pdfPath = path.join(tempDir, "preview.pdf");

  try {
    await fs.writeFile(docxPath, Buffer.from(buffer));
    await fs.mkdir(PROFILE_DIR, { recursive: true });

    // Call LibreOffice directly (no unoconv/docx2pdf-converter), async so the
    // event loop is not blocked during the multi-second conversion.
    await execFileAsync(
      "soffice",
      [
        "--headless",
        "--norestore",
        "--nologo",
        "--nodefault",
        "--nofirststartwizard",
        `-env:UserInstallation=file://${PROFILE_DIR}`,
        "--convert-to",
        "pdf",
        "--outdir",
        tempDir,
        docxPath,
      ],
      { maxBuffer: 10 * 1024 * 1024 },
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
}

module.exports = {
  convertDocxBufferToPdf,
};
