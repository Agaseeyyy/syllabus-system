const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const AdmZip = require("adm-zip");
const { extractSemanticStructure } = require("../src/modules/templates/docx/semantic-extractor");
const { createNativeExtractionCompatibilityCopy } = require("../src/modules/templates/docx/native-extraction-compatibility");
const { compileTemplateDocument } = require("../src/modules/templates/builder/template-compiler");
const { buildDocumentWithDocbuilder } = require("../src/modules/templates/builder/docbuilder");

const groupUri = "http://schemas.microsoft.com/office/word/2010/wordprocessingGroup";
const pictureUri = "http://schemas.openxmlformats.org/drawingml/2006/picture";
const pictureOnlyDocxXml = `<w:document><w:body><w:p><w:r><w:drawing><wp:anchor><wp:docPr id="1" name="Picture Group"/><a:graphic><a:graphicData uri="${groupUri}"><wpg:wgp><wpg:cNvGrpSpPr/><wpg:grpSpPr/><pic:pic><pic:spPr><a:blip r:embed="rId1"/></pic:spPr></pic:pic><pic:pic><pic:spPr><a:blip r:embed="rId2"/></pic:spPr></pic:pic></wpg:wgp></a:graphicData></a:graphic></wp:anchor></w:drawing></w:r></w:p></w:body></w:document>`;

async function createDocx(documentXml) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "native-extraction-test-"));
  const filePath = path.join(directory, "source.docx");
  const zip = new AdmZip();
  zip.addFile("word/document.xml", Buffer.from(documentXml));
  zip.writeZip(filePath);
  return { filePath, cleanup: () => fs.rm(directory, { recursive: true, force: true }) };
}

async function sha256(filePath) {
  return crypto.createHash("sha256").update(await fs.readFile(filePath)).digest("hex");
}

test("picture-only groups are reduced only in a temporary extraction copy", async () => {
  const source = await createDocx(pictureOnlyDocxXml);
  try {
    const originalHash = await sha256(source.filePath);
    const compatibilityCopy = await createNativeExtractionCompatibilityCopy(source.filePath);
    try {
      assert.equal(compatibilityCopy.warnings[0].drawingId, 1);
      assert.equal(compatibilityCopy.warnings[0].kind, "picture_group_reduced_for_analysis");
      assert.equal(await sha256(source.filePath), originalHash);
      const sourceXml = new AdmZip(source.filePath).readAsText("word/document.xml");
      const copyXml = new AdmZip(compatibilityCopy.filePath).readAsText("word/document.xml");
      assert.equal((sourceXml.match(/<pic:pic>/g) ?? []).length, 2);
      assert.equal((copyXml.match(/<pic:pic>/g) ?? []).length, 1);
      assert.match(copyXml, new RegExp(`uri="${pictureUri}"`));
    } finally {
      await compatibilityCopy.cleanup();
    }
  } finally {
    await source.cleanup();
  }
});

test("text-bearing or unknown groups stay intact while safe groups are normalized", async () => {
  const textGroup = `<w:drawing><wp:anchor><wp:docPr id="2" name="Text Group"/><a:graphic><a:graphicData uri="${groupUri}"><wpg:wgp><wpg:cNvGrpSpPr/><wpg:grpSpPr/><wps:sp><wps:txbx><w:txbxContent><w:p><w:r><w:t>Keep this text</w:t></w:r></w:p></w:txbxContent></wps:txbx></wps:sp></wpg:wgp></a:graphicData></a:graphic></wp:anchor></w:drawing>`;
  const source = await createDocx(pictureOnlyDocxXml.replace("</w:p>", `${textGroup}</w:p>`));
  try {
    const originalHash = await sha256(source.filePath);
    const compatibilityCopy = await createNativeExtractionCompatibilityCopy(source.filePath);
    try {
      const copyXml = new AdmZip(compatibilityCopy.filePath).readAsText("word/document.xml");
      assert.equal(compatibilityCopy.warnings.length, 1);
      assert.match(copyXml, /Keep this text/);
      assert.match(copyXml, /<wps:sp>/);
      assert.match(copyXml, /uri="http:\/\/schemas\.microsoft\.com\/office\/word\/2010\/wordprocessingGroup"/);
    } finally {
      await compatibilityCopy.cleanup();
    }
    assert.equal(await sha256(source.filePath), originalHash);
  } finally {
    await source.cleanup();
  }
});

test("legacy syllabus extraction retains text-box content and original drawing indices", {
  skip: !process.env.IT316_SOURCE_FIXTURE,
}, async () => {
  const sourcePath = process.env.IT316_SOURCE_FIXTURE;
  const originalHash = await sha256(sourcePath);
  const semantic = await extractSemanticStructure(sourcePath, { includeFullText: true });
  const visionMission = semantic.sections.filter((section) => section.inShape && section.drawingIndex === 5);
  assert.ok(visionMission.some((section) => section.fullText === "VISION"));
  assert.ok(visionMission.some((section) => section.fullText === "MISSION"));
  assert.deepEqual(semantic.extractionWarnings.map(({ drawingId, kind }) => ({ drawingId, kind })), [
    { drawingId: 7, kind: "picture_group_reduced_for_analysis" },
  ]);
  assert.equal(await sha256(sourcePath), originalHash);
});

test("nonsequential drawing IDs resolve shapes to their actual Builder ordinals", {
  skip: !process.env.IT316_SOURCE_FIXTURE,
}, async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "drawing-id-order-"));
  const sourcePath = process.env.IT316_SOURCE_FIXTURE;
  const fixturePath = path.join(directory, "nonsequential-drawing-ids.docx");
  try {
    const zip = new AdmZip(sourcePath);
    for (const entry of zip.getEntries()) {
      if (!/^word\/(?:document|header\d+|footer\d+)\.xml$/.test(entry.entryName)) continue;
      const xml = zip.readAsText(entry.entryName).replace(/(<wp:docPr\b[^>]*\bid=")([0-9]+)(")/g,
        (_match, before, id, after) => `${before}${1000 - Number(id) * 37}${after}`);
      zip.updateFile(entry.entryName, Buffer.from(xml));
    }
    zip.writeZip(fixturePath);

    const semantic = await extractSemanticStructure(fixturePath, { includeFullText: true });
    const visionMission = semantic.sections.filter((section) => section.inShape && section.drawingIndex === 5);
    assert.ok(visionMission.some((section) => section.fullText === "VISION"));
    assert.ok(visionMission.some((section) => section.fullText === "MISSION"));
    assert.equal(semantic.extractionWarnings[0].drawingId, 1000 - 7 * 37);
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
});

test("compile and fill use the original syllabus DOCX and retain Group 26 artwork", {
  skip: !process.env.IT316_SOURCE_FIXTURE,
  timeout: 90_000,
}, async () => {
  const sourcePath = process.env.IT316_SOURCE_FIXTURE;
  const originalHash = await sha256(sourcePath);
  const semantic = await extractSemanticStructure(sourcePath, { includeFullText: true });
  const requirements = semantic.sections.find((section) => section.blockId === "tbl_3");
  assert.ok(requirements, "requirements table was not extracted");
  const templateRows = requirements.fullRows.slice(1).map((row) => ({ period: row[0], task: row[1], timeframe: row[2] }));
  const mapping = {
    variables: [],
    loops: [{
      name: "requirements",
      binding: "course_requirements",
      valueSource: "calendar",
      source: { tableBlockId: requirements.blockId, templateRowIndex: 1, rowSpan: templateRows.length },
      templateRows,
      requirementPeriodContinuations: requirements.cellTopology.rows.slice(1).map((row) => row[0].continuation === true),
      fields: [
        { name: "period", binding: "requirement_period", valueSource: "calendar", cellIndex: 0 },
        { name: "task", binding: "requirement_tasks", valueSource: "user", cellIndex: 1 },
        { name: "timeframe", binding: "requirement_timeframe", valueSource: "calendar", cellIndex: 2 },
      ],
    }],
  };
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "legacy-template-compile-fill-"));
  try {
    const compiled = await compileTemplateDocument(sourcePath, path.join(directory, "compiled.docx"), mapping);
    const data = {
      requirements: templateRows.map((_, index) => ({
        period: index === 0 ? "Midterm" : index === 3 ? "Final" : "CONTINUATION MUST STAY MERGED",
        task: `UPDATED TASK ${index + 1}`,
        timeframe: `UPDATED FRAME ${index + 1}`,
      })),
    };
    const filled = await buildDocumentWithDocbuilder(compiled.compiledPath, {
      ...mapping,
      slots: compiled.manifest.slots,
      compiled: true,
    }, data);
    const filledPath = path.join(directory, "filled.docx");
    await fs.writeFile(filledPath, filled.buffer);

    const sourceXml = new AdmZip(sourcePath).readAsText("word/document.xml");
    for (const [label, filePath] of [["compiled", compiled.compiledPath], ["filled", filledPath]]) {
      const xml = new AdmZip(filePath).readAsText("word/document.xml");
      assert.match(xml, /Group 26/);
      assert.equal((xml.match(/<pic:pic/g) ?? []).length, 3, `${label} output must retain all Group 26 pictures`);
      assert.equal((xml.match(/<w:drawing>/g) ?? []).length, (sourceXml.match(/<w:drawing>/g) ?? []).length);
    }
    const filledXml = new AdmZip(filledPath).readAsText("word/document.xml");
    assert.doesNotMatch(filledXml, /CONTINUATION MUST STAY MERGED/);
    const filledSemantic = await extractSemanticStructure(filledPath, { includeFullText: true });
    const filledRequirements = filledSemantic.sections.find((section) => section.blockId === "tbl_3");
    assert.deepEqual(filledRequirements.fullRows.slice(1).map((row) => row[1]), Array.from({ length: 6 }, (_, index) => `UPDATED TASK ${index + 1}`));
    assert.deepEqual(filledRequirements.fullRows.slice(1).map((row) => row[2]), Array.from({ length: 6 }, (_, index) => `UPDATED FRAME ${index + 1}`));
    const periodCells = filledRequirements.cellTopology.rows.slice(1).map((row) => row[0]);
    assert.deepEqual(periodCells.map((cell) => cell.continuation === true), [false, true, true, false, true, true]);
    assert.deepEqual(periodCells.map((cell) => cell.rowspan ?? 1), [3, 1, 1, 3, 1, 1]);
    assert.equal(await sha256(sourcePath), originalHash);
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
});
