const pdfParse = require("pdf-parse");

const FETCH_TIMEOUT_MS = 30000;
const MAX_PDF_SIZE_MB = 50;
const MAX_PAGES = 200;

async function downloadPdf(url) {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: { "User-Agent": "SyllabusSystem/1.0" },
    redirect: "follow",
  });

  if (!response.ok) {
    throw new Error(`PDF download failed: ${response.status} for ${url}`);
  }

  const contentType = response.headers.get("content-type") || "";
  if (!contentType.includes("application/pdf") && !contentType.includes("octet-stream")) {
    throw new Error(`Not a PDF: ${contentType} for ${url}`);
  }

  const buffer = Buffer.from(await response.arrayBuffer());
  return buffer;
}

async function extractTextFromPdf(pdfBuffer) {
  const result = await pdfParse(pdfBuffer, {
    max: MAX_PAGES,
  });

  return {
    text: result.text || "",
    numPages: result.numpages || 0,
    title: result.info?.Title || null,
    author: result.info?.Author || null,
  };
}

async function extractTextFromUrl(url) {
  if (!url || url.includes("doi.org") || url.includes("handle.net") || url.includes("doi:")) {
    return null;
  }

  try {
    const buffer = await downloadPdf(url);
    const result = await extractTextFromPdf(buffer);
    return result;
  } catch (err) {
    console.warn(`[pdfExtractor] Failed to extract from ${url}:`, err.message);
    return null;
  }
}

module.exports = {
  downloadPdf,
  extractTextFromPdf,
  extractTextFromUrl,
};
