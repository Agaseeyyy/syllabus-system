const AdmZip = require("adm-zip");

/**
 * Normalizes OpenXML DOCX documents before conversion with LibreOffice / soffice.
 *
 * Fixes addressed:
 * 1. Floating tables (<w:tblpPr>): In LibreOffice, floating tables with text wrapping
 *    cause preceding/subsequent full-width tables to wrap horizontally and overflow
 *    off the right page margin. Stripping <w:tblpPr> restores normal sequential flow.
 * 2. Floating DrawingML text boxes (<mc:AlternateContent> / <wp:anchor>):
 *    When complex anchored textboxes (e.g. grading system formulas) appear near section
 *    boundaries, LibreOffice can fail to break them cleanly across pages, causing
 *    overlap with the page footer. Inserting a clean page break before the outer section
 *    paragraph keeps the section and formulas intact on a single page.
 */
function normalizeDocxForLibreOffice(buffer) {
  try {
    const zip = new AdmZip(buffer);
    const docEntry = zip.getEntry("word/document.xml");
    if (!docEntry) return buffer;
    let docXml = docEntry.getData().toString("utf8");

    // 1. Strip floating table properties (w:tblpPr) to ensure normal in-flow table layout in LibreOffice
    docXml = docXml.replace(/<w:tblpPr\b[^>]*\/>/g, "");

    // 2. Prevent floating drawing/textbox footer overlap by ensuring major anchored sections start on a clean page
    const headingPatterns = [
      /VIII\.\s*<\/w:t>/i,
      /GRADING SYSTEM<\/w:t>/i,
    ];

    for (const pat of headingPatterns) {
      const headingMatch = docXml.match(pat);
      if (headingMatch) {
        const idxHeading = docXml.indexOf(headingMatch[0]);
        const idxAlt = docXml.lastIndexOf("<mc:AlternateContent", idxHeading);
        if (idxAlt !== -1 && idxHeading - idxAlt < 30000) {
          const idxOuterP = docXml.lastIndexOf("<w:p ", idxAlt);
          if (idxOuterP !== -1) {
            const precedingSnippet = docXml.substring(Math.max(0, idxOuterP - 200), idxOuterP);
            if (!precedingSnippet.includes("w:type=\"page\"") && !precedingSnippet.includes("<w:pageBreakBefore")) {
              docXml = docXml.substring(0, idxOuterP) + "<w:p><w:r><w:br w:type=\"page\"/></w:r></w:p>" + docXml.substring(idxOuterP);
            }
          }
        }
        break;
      }
    }

    zip.deleteFile("word/document.xml");
    zip.addFile("word/document.xml", Buffer.from(docXml, "utf8"));
    return zip.toBuffer();
  } catch (err) {
    console.error("normalizeDocxForLibreOffice error:", err);
    return buffer;
  }
}

module.exports = {
  normalizeDocxForLibreOffice,
};
