const AdmZip = require("adm-zip");

/**
 * Normalize OpenXML DOCX documents before LibreOffice conversion.
 *
 * Resolved defects:
 * 1. Floating tables (<w:tblpPr>): Floating tables with text wrapping in LibreOffice
 *    cause adjacent full-width tables to overflow the right page margin.
 *    Removing <w:tblpPr> restores standard sequential flow.
 * 2. Floating DrawingML text boxes (<mc:AlternateContent> / <wp:anchor>):
 *    Complex anchored text boxes near page boundaries can overlap footers in LibreOffice.
 *    Adding a page break before the section paragraph keeps the section and formulas on one page.
 */
function normalizeDocxForLibreOffice(buffer) {
  try {
    const zip = new AdmZip(buffer);
    const docEntry = zip.getEntry("word/document.xml");
    if (!docEntry) return buffer;
    let docXml = docEntry.getData().toString("utf8");

    // 1. Remove floating table properties (w:tblpPr) to ensure standard table flow.
    docXml = docXml.replace(/<w:tblpPr\b[^>]*\/>/g, "");

    // 2. Insert page breaks before anchored sections to prevent footer overlap.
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
