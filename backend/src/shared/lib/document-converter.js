const { execFile } = require("child_process");
const { promisify } = require("util");
const fs = require("fs/promises");
const os = require("os");
const path = require("path");
const { AppError } = require("../utils/AppError");

const execFileAsync = promisify(execFile);

async function convertDocxBufferToPdf(buffer) {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "syllabus-pdf-"));
  const docxPath = path.join(tempDir, "preview.docx");
  const pdfPath = path.join(tempDir, "preview.pdf");

  try {
    await fs.writeFile(docxPath, Buffer.from(buffer));
    const profileDir = path.join(tempDir, "profile");
    await fs.mkdir(profileDir, { recursive: true });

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
        `-env:UserInstallation=file://${profileDir}`,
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
