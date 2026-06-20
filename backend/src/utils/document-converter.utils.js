const { convert } = require("docx2pdf-converter");
const fs = require("fs/promises");
const os = require("os");
const path = require("path");
const { AppError } = require("./app-error.utils");

async function convertDocxBufferToPdf(buffer) {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "syllabus-pdf-"));
  const docxPath = path.join(tempDir, "preview.docx");
  const pdfPath = path.join(tempDir, "preview.pdf");

  try {
    await fs.writeFile(docxPath, Buffer.from(buffer));
    convert(docxPath, pdfPath);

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
