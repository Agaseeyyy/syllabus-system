/**
 * Build compiled docx from saved structure JSON + extract text.
 * Usage: node tests/lib-build-extract.cjs <structureJsonPath> [templateId]
 */
const path = require("path");
(async () => {
  const { generateTemplateDocument } = require(path.resolve(__dirname, "../src/modules/templates/template-export.service"));
  const { buildPlaceholderContents } = require(path.resolve(__dirname, "../src/modules/templates/utils/build-placeholder-contents"));
  const structure = JSON.parse(require("fs").readFileSync(process.argv[2], "utf8"));
  const out = await generateTemplateDocument(process.argv[3] || "cmtfg5kq50005q8seoaf4qvwk", buildPlaceholderContents(structure), { structure });
  require("fs").writeFileSync("/tmp/audit-compiled.docx", out.buffer);
  console.error("built ok " + out.buffer.length + " bytes");
  process.exit(0);
})().catch(e => { console.error(e.message); process.exit(1); });
