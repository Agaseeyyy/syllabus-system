const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const AdmZip = require("adm-zip");
const { XMLBuilder, XMLParser } = require("fast-xml-parser");

const GROUP_GRAPHIC_URI = "http://schemas.microsoft.com/office/word/2010/wordprocessingGroup";
const PICTURE_GRAPHIC_URI = "http://schemas.openxmlformats.org/drawingml/2006/picture";
const ALLOWED_GROUP_CHILDREN = new Set(["wpg:cNvGrpSpPr", "wpg:grpSpPr", "pic:pic"]);

async function createNativeExtractionCompatibilityCopy(filePath) {
  const zip = new AdmZip(filePath);
  const documentXml = zip.readAsText("word/document.xml");
  if (!documentXml) throw new Error("DOCX is missing word/document.xml.");

  const tree = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: "@_",
    preserveOrder: true,
  }).parse(documentXml);
  const warnings = [];

  function walk(nodes, drawingId = null) {
    for (const node of nodes) {
      const elementName = Object.keys(node).find((key) => key !== ":@" && key !== "#text");
      if (!elementName) continue;
      const currentDrawingId = elementName === "wp:anchor" || elementName === "wp:inline"
        ? getDrawingId(node[elementName])
        : drawingId;
      if (elementName === "a:graphicData") {
        const attributes = node[":@"] ?? {};
        if (attributes["@_uri"] === GROUP_GRAPHIC_URI) {
          const groups = (node[elementName] ?? []).filter((child) => Object.hasOwn(child, "wpg:wgp"));
          const groupChildren = groups[0]?.["wpg:wgp"] ?? [];
          const names = groupChildren
            .map((child) => Object.keys(child).find((key) => key !== ":@" && key !== "#text"))
            .filter(Boolean);
          const pictures = groups[0]?.["wpg:wgp"].filter((child) => Object.hasOwn(child, "pic:pic")) ?? [];
          const hasRequiredProperties = names.filter((name) => name === "wpg:cNvGrpSpPr").length === 1
            && names.filter((name) => name === "wpg:grpSpPr").length === 1;
          const hasOnlyPicturesAndGroupProperties = names.length === groupChildren.length
            && names.every((name) => ALLOWED_GROUP_CHILDREN.has(name));
          const picturesContainNoTextOrUnknownElements = pictures.every((picture) => isPictureOnly(picture["pic:pic"]));

          if (groups.length === 1 && hasRequiredProperties && hasOnlyPicturesAndGroupProperties
            && pictures.length > 0 && picturesContainNoTextOrUnknownElements) {
            const group = groups[0];
            const picture = group["wpg:wgp"].find((child) => Object.hasOwn(child, "pic:pic"));
            node[elementName] = node[elementName].map((child) => child === group ? picture : child);
            attributes["@_uri"] = PICTURE_GRAPHIC_URI;
            node[":@"] = attributes;
            warnings.push({
              drawingId: currentDrawingId,
              kind: "picture_group_reduced_for_analysis",
              message: `Picture-only group with ${pictures.length} pictures was reduced to its first picture in the temporary extraction copy. The source DOCX is unchanged.`,
            });
          }
        }
      }
      if (Array.isArray(node[elementName])) walk(node[elementName], currentDrawingId);
    }
  }

  walk(tree);
  if (warnings.length === 0) return null;

  const compatibleXml = new XMLBuilder({
    ignoreAttributes: false,
    attributeNamePrefix: "@_",
    preserveOrder: true,
    format: false,
    suppressEmptyNode: false,
  }).build(tree);
  const tempDirectory = await fs.mkdtemp(path.join(os.tmpdir(), "template-extraction-"));
  try {
    zip.updateFile("word/document.xml", Buffer.from(compatibleXml));
    const compatiblePath = path.join(tempDirectory, "extraction-copy.docx");
    zip.writeZip(compatiblePath);
    return {
      filePath: compatiblePath,
      warnings,
      cleanup: () => fs.rm(tempDirectory, { recursive: true, force: true }),
    };
  } catch (error) {
    await fs.rm(tempDirectory, { recursive: true, force: true });
    throw error;
  }
}

function getDrawingId(anchorChildren) {
  let drawingId;
  function findDocPr(nodes) {
    for (const node of nodes ?? []) {
      if (Object.hasOwn(node, "wp:docPr")) {
        drawingId = Number(node[":@"]?.["@_id"]);
        return;
      }
      const elementName = Object.keys(node).find((key) => key !== ":@" && key !== "#text");
      if (elementName && Array.isArray(node[elementName])) findDocPr(node[elementName]);
      if (drawingId !== undefined) return;
    }
  }
  findDocPr(anchorChildren);
  return Number.isInteger(drawingId) && drawingId > 0 ? drawingId : null;
}

function isPictureOnly(nodes) {
  return nodes.every((node) => {
    if (Object.hasOwn(node, "#text")) return !String(node["#text"]).trim();
    const elementName = Object.keys(node).find((key) => key !== ":@");
    if (!elementName) return true;
    if (!elementName.startsWith("pic:") && !elementName.startsWith("a:") && !elementName.startsWith("r:")) return false;
    if (elementName === "a:t") return false;
    return !Array.isArray(node[elementName]) || isPictureOnly(node[elementName]);
  });
}

module.exports = { createNativeExtractionCompatibilityCopy };
