// READ-ONLY: replicate the frontend display pipeline for plain-text cells.
function isHtml(value) { return typeof value === "string" && /<[a-z][\s\S]*>/i.test(value); }
function plainTextToHtml(text) {
  if (!text) return text;
  if (isHtml(text)) return text;
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .split(/\n/).map(line => `<p>${line}</p>`).join("")
    .replace(/^(<p><\/p>)+/, "").replace(/(<p><\/p>)+$/, "");
}
function normalizeContentTypography(html) { return html; } // no inline styles in our fixtures
function cleanHtmlForDisplay(value) {
  if (!value) return "";
  const html = normalizeContentTypography(plainTextToHtml(value));
  const withoutBlankParagraphs = html.replace(/<p\b[^>]*>(?:\s|<br\s*\/?>|&nbsp;|&#160;|\u00a0)*<\/p>/gi, "");
  return withoutBlankParagraphs.trim() ? html.trim() : "";
}
const A = "Benitez, Ian P. (unknown year). Workbook in network core competencies.", B = "Noor Suhana Sulaiman et al. 2024. FUNDAMENTAL OF NETWORKING.";
for (const [label, v] of [["single \\n", A + "\n" + B], ["double \\n\\n", A + "\n\n" + B]]) {
  console.log("### " + label);
  console.log("  plainTextToHtml:", JSON.stringify(plainTextToHtml(v)));
  console.log("  cleanHtmlForDisplay:", JSON.stringify(cleanHtmlForDisplay(v)));
}
